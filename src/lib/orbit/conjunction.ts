/**
 * Conjunction screening: closest approach, two-dimensional collision
 * probability, dynamic risk scoring and explanation generation.
 */

import { clamp, cross, distance, dot, length, normalize, sub } from "./vec";
import { propagateElements } from "./propagator";
import type { RiskFactor, RiskLevel, StateVector, TrackedObject } from "./types";

export interface Approach {
  tcaMs: number;
  missKm: number;
  relVelocityKms: number;
  primaryState: StateVector;
  secondaryState: StateVector;
}

const msPerMinute = 60000;

function minutesFromEpoch(obj: TrackedObject, atMs: number): number {
  return (atMs - Date.parse(obj.elements.epoch)) / msPerMinute;
}

export function stateAt(obj: TrackedObject, atMs: number): StateVector {
  return propagateElements(obj.elements, minutesFromEpoch(obj, atMs));
}

function rangeAt(a: TrackedObject, b: TrackedObject, atMs: number): number {
  return distance(stateAt(a, atMs).r, stateAt(b, atMs).r);
}

/** Golden-section minimisation of the range on [lo, hi]; assumes unimodal. */
function goldenMin(
  a: TrackedObject,
  b: TrackedObject,
  lo: number,
  hi: number,
): { t: number; range: number } {
  const phi = (Math.sqrt(5) - 1) / 2;
  let c = hi - phi * (hi - lo);
  let d = lo + phi * (hi - lo);
  let fc = rangeAt(a, b, c);
  let fd = rangeAt(a, b, d);
  for (let i = 0; i < 90 && hi - lo > 10; i += 1) {
    if (fc < fd) {
      hi = d;
      d = c;
      fd = fc;
      c = hi - phi * (hi - lo);
      fc = rangeAt(a, b, c);
    } else {
      lo = c;
      c = d;
      fc = fd;
      d = lo + phi * (hi - lo);
      fd = rangeAt(a, b, d);
    }
  }
  const t = (lo + hi) / 2;
  return { t, range: rangeAt(a, b, t) };
}

/**
 * Find the time of closest approach inside ±`halfWindowMin` of `centerMs`.
 *
 * A coarse sweep finds every local range minimum, then each of the strongest
 * candidates is refined with a golden-section search. Refining only the globally
 * lowest coarse sample is not safe: crossing orbits close at 10-15 km/s, so a
 * 60 s sweep can step clean over a sub-kilometre flyby and lock onto a wider
 * encounter half an orbit later.
 */
export function closestApproach(
  a: TrackedObject,
  b: TrackedObject,
  centerMs: number,
  halfWindowMin = 240,
  coarseStepSec = 20,
  refineCandidates = 4,
): Approach {
  const start = centerMs - halfWindowMin * msPerMinute;
  const end = centerMs + halfWindowMin * msPerMinute;
  const stepMs = coarseStepSec * 1000;

  const times: number[] = [];
  const ranges: number[] = [];
  for (let t = start; t <= end; t += stepMs) {
    times.push(t);
    ranges.push(rangeAt(a, b, t));
  }

  const basins: number[] = [];
  for (let i = 1; i < ranges.length - 1; i += 1) {
    if (ranges[i] <= ranges[i - 1] && ranges[i] <= ranges[i + 1]) basins.push(i);
  }
  if (basins.length === 0) {
    let best = 0;
    for (let i = 1; i < ranges.length; i += 1) if (ranges[i] < ranges[best]) best = i;
    basins.push(best);
  }
  basins.sort((x, y) => ranges[x] - ranges[y]);

  let tcaMs = times[basins[0]];
  let bestRange = Number.POSITIVE_INFINITY;
  for (const idx of basins.slice(0, Math.max(1, refineCandidates))) {
    const lo = times[Math.max(0, idx - 1)];
    const hi = times[Math.min(times.length - 1, idx + 1)];
    const refined = hi > lo ? goldenMin(a, b, lo, hi) : { t: times[idx], range: ranges[idx] };
    if (refined.range < bestRange) {
      bestRange = refined.range;
      tcaMs = Math.round(refined.t);
    }
  }
  const p = stateAt(a, tcaMs);
  const s = stateAt(b, tcaMs);
  return {
    tcaMs,
    missKm: bestRange < Number.POSITIVE_INFINITY ? bestRange : distance(p.r, s.r),
    relVelocityKms: length(sub(s.v, p.v)),
    primaryState: p,
    secondaryState: s,
  };
}

/** Hard-body radius (km) of the primary + secondary pair. */
export function hardBodyRadiusKm(a: TrackedObject, b: TrackedObject): number {
  return (a.physical.sizeM / 2 + b.physical.sizeM / 2) / 1000;
}

/** 1-sigma combined position uncertainty (km) at the conjunction epoch. */
export function combinedSigmaKm(a: TrackedObject, b: TrackedObject, tcaMs: number, nowMs: number): number {
  const hours = Math.abs(tcaMs - nowMs) / 3_600_000;
  const growth = 1 + 0.004 * hours; // covariance inflation with propagation arc
  const sa = (a.covarianceM / 1000) * growth;
  const sb = (b.covarianceM / 1000) * growth;
  return Math.sqrt(sa * sa + sb * sb);
}

/**
 * Two-dimensional circular collision probability (Foster/Chan formulation
 * with an isotropic covariance). `pc = r^2/(2σ^2) · exp(-d^2/(2σ^2))`.
 */
export function collisionProbability(missKm: number, hardBodyKm: number, sigmaKm: number): number {
  const s = Math.max(sigmaKm, 1e-4);
  if (missKm > 50 * s) return 0;
  const k = (hardBodyKm * hardBodyKm) / (2 * s * s);
  const pc = k * Math.exp(-(missKm * missKm) / (2 * s * s));
  return clamp(pc, 0, 1);
}

export function kineticEnergyJ(massKg: number, relVelocityKms: number): number {
  const v = relVelocityKms * 1000;
  return 0.5 * massKg * v * v;
}

export function riskLevel(score: number): RiskLevel {
  if (score >= 0.78) return "critical";
  if (score >= 0.6) return "high";
  if (score >= 0.36) return "medium";
  return "low";
}

export interface RiskBreakdown {
  pc: number;
  riskScore: number;
  riskLevel: RiskLevel;
  factors: RiskFactor[];
  explanation: string;
  confidence: number;
}

/**
 * Dynamic risk score: probability of collision dominates, closing velocity and
 * impact energy modulate the consequence, and object size adds a final nudge.
 * Weights are exposed through `factors` so the UI can explain the number.
 */
export function assessRisk(input: {
  pc: number;
  missKm: number;
  sigmaKm: number;
  relVelocityKms: number;
  kineticEnergyJ: number;
  hardBodyKm: number;
  primary: TrackedObject;
  secondary: TrackedObject;
  hoursToTca: number;
}): RiskBreakdown {
  const { pc, relVelocityKms, kineticEnergyJ: ke, hardBodyKm } = input;

  const pcTerm = clamp((Math.log10(Math.max(pc, 1e-12)) + 8) / 6, 0, 1);
  const velTerm = clamp(relVelocityKms / 15, 0, 1);
  const keTerm = clamp((Math.log10(Math.max(ke, 1)) - 2) / 10, 0, 1);
  const sizeTerm = clamp(hardBodyKm / 5, 0, 1);

  const weights = { pc: 0.56, velocity: 0.2, energy: 0.19, size: 0.05 };
  const score = clamp(
    weights.pc * pcTerm + weights.velocity * velTerm + weights.energy * keTerm + weights.size * sizeTerm,
    0,
    1,
  );

  const contribution = (v: number, w: number) => (score > 0 ? (w * v) / score : 0);

  const factors: RiskFactor[] = [
    {
      key: "probability",
      label: "Collision probability",
      value: formatSci(pc),
      severity: pcTerm,
      contribution: contribution(pcTerm, weights.pc),
      detail: `Predicted 2D Pc from a ${input.missKm.toFixed(3)} km miss inside a ${input.sigmaKm.toFixed(3)} km 1σ combined covariance.`,
    },
    {
      key: "velocity",
      label: "Closing velocity",
      value: `${relVelocityKms.toFixed(2)} km/s`,
      severity: velTerm,
      contribution: contribution(velTerm, weights.velocity),
      detail: "Relative speed at TCA. Crossing-orbit geometries exceed 10 km/s.",
    },
    {
      key: "energy",
      label: "Kinetic energy",
      value: formatEnergy(ke),
      severity: keTerm,
      contribution: contribution(keTerm, weights.energy),
      detail: `Impact energy of the ${input.secondary.physical.massKg.toFixed(1)} kg secondary against a ${input.primary.physical.massKg.toFixed(0)} kg asset.`,
    },
    {
      key: "geometry",
      label: "Orbit geometry",
      value: `${input.primary.elements.inclination.toFixed(1)}° × ${input.secondary.elements.inclination.toFixed(1)}°`,
      severity: clamp(Math.abs(Math.cos(input.primary.elements.inclination * (Math.PI / 180)) -
        Math.cos(input.secondary.elements.inclination * (Math.PI / 180))) / 1.5, 0, 1),
      contribution: contribution(sizeTerm, weights.size),
      detail: "Plane intersection angle and hard-body size drive the physical encounter cross-section.",
    },
  ].sort((x, y) => y.contribution - x.contribution);

  const dominant = factors[0];
  const confidence = clamp(1 - input.sigmaKm / Math.max(input.missKm, 0.05) / 2.2, 0.05, 0.99);

  const explanation =
    `Closest approach in ${input.hoursToTca.toFixed(1)} h at ${input.missKm.toFixed(3)} km with ` +
    `${relVelocityKms.toFixed(2)} km/s closing velocity. ` +
    `Collision probability ${formatSci(pc)} over a ${(hardBodyKm * 1000).toFixed(1)} m hard-body radius, ` +
    `driven primarily by ${dominant.label.toLowerCase()}. ` +
    (pc > 1e-4
      ? "Maneuver planning is recommended before the final tracking update."
      : "Continue tracking; no maneuver required at this confidence level.");

  return { pc, riskScore: Number(score.toFixed(4)), riskLevel: riskLevel(score), factors, explanation, confidence };
}

export function formatSci(v: number): string {
  if (v === 0) return "0";
  if (v < 1e-12) return "<10⁻¹²";
  if (v >= 0.001 && v < 1) return v.toFixed(4);
  const exp = Math.floor(Math.log10(v));
  const mant = v / 10 ** exp;
  return `${mant.toFixed(2)}×10^${exp}`;
}

export function formatEnergy(j: number): string {
  if (j >= 1e12) return `${(j / 1e12).toFixed(2)} TJ`;
  if (j >= 1e9) return `${(j / 1e9).toFixed(2)} GJ`;
  if (j >= 1e6) return `${(j / 1e6).toFixed(2)} MJ`;
  if (j >= 1e3) return `${(j / 1e3).toFixed(1)} kJ`;
  return `${j.toFixed(0)} J`;
}

export interface ScreenCandidate {
  primaryId: string;
  secondaryId: string;
  tcaMs: number;
  missKm: number;
  relVelocityKms: number;
}

/**
 * Full-catalog screening over a horizon. Pairs whose altitude bands do not
 * overlap are discarded first, then a 60 s scan with refinement finds close
 * approaches below `thresholdKm`.
 */
export function screenCatalog(
  objects: TrackedObject[],
  startMs: number,
  horizonMinutes = 1440,
  thresholdKm = 25,
): ScreenCandidate[] {
  const results: ScreenCandidate[] = [];
  const centerMs = startMs + (horizonMinutes * msPerMinute) / 2;

  for (let i = 0; i < objects.length; i += 1) {
    for (let j = i + 1; j < objects.length; j += 1) {
      const a = objects[i];
      const b = objects[j];
      if (!altitudeBandsOverlap(a, b)) continue;

      const approach = closestApproach(a, b, centerMs, horizonMinutes / 2, 60, 3);
      if (approach.missKm <= thresholdKm) {
        results.push({
          primaryId: a.id,
          secondaryId: b.id,
          tcaMs: approach.tcaMs,
          missKm: approach.missKm,
          relVelocityKms: approach.relVelocityKms,
        });
      }
    }
  }
  return results.sort((x, y) => x.missKm - y.missKm);
}

function altitudeBandsOverlap(a: TrackedObject, b: TrackedObject): boolean {
  const aLo = a.perigeeKm - 60;
  const aHi = a.apogeeKm + 60;
  const bLo = b.perigeeKm - 60;
  const bHi = b.apogeeKm + 60;
  return aLo <= bHi && bLo <= aHi;
}

/** Miss-distance vector expressed in the primary's local orbital frame. */
export function missVectorLocal(a: TrackedObject, b: TrackedObject, tcaMs: number) {
  const p = stateAt(a, tcaMs);
  const s = stateAt(b, tcaMs);
  const d = sub(s.r, p.r);
  const radial = normalize(p.r);
  const along = normalize(sub(p.v, {
    x: radial.x * dot(p.v, radial),
    y: radial.y * dot(p.v, radial),
    z: radial.z * dot(p.v, radial),
  }));
  const crossTrack = normalize(cross(radial, along));
  return {
    radialKm: dot(d, radial),
    alongTrackKm: dot(d, along),
    crossTrackKm: dot(d, crossTrack),
    magnitudeKm: length(d),
  };
}

export function altitudeOf(obj: TrackedObject): number {
  return (obj.perigeeKm + obj.apogeeKm) / 2;
}
