/**
 * Evasive maneuver planning.
 *
 * Each candidate is a real impulsive burn: the object is propagated to the burn
 * epoch, the Δv is added to the velocity vector, the resulting osculating state
 * is converted back to mean elements and re-propagated through the encounter.
 * The reported post-maneuver miss distance and Pc come from that propagation,
 * not from a linearised estimate.
 */

import { add, clamp, normalize, scale, sub, type Vec3 } from "./vec";
import { applyImpulse, propagateElements } from "./propagator";
import { G0 } from "./constants";
import type { ManeuverOption, TrackedObject } from "./types";
import { collisionProbability, combinedSigmaKm } from "./conjunction";
import { rng } from "./uncertainty";

const ISpS = 300; // monopropellant, seconds

function directionVector(obj: TrackedObject, atMs: number, kind: ManeuverOption["direction"]): Vec3 {
  const state = propagateElements(
    obj.elements,
    (atMs - Date.parse(obj.elements.epoch)) / 60000,
  );
  const radial = normalize(state.r);
  const along = normalize(sub(state.v, scale(radial, radial.x * state.v.x + radial.y * state.v.y + radial.z * state.v.z)));
  const crossTrack = normalize({
    x: radial.y * along.z - radial.z * along.y,
    y: radial.z * along.x - radial.x * along.z,
    z: radial.x * along.y - radial.y * along.x,
  });
  if (kind === "radial") return radial;
  if (kind === "cross-track") return crossTrack;
  return along;
}

function missAtTarget(
  secondary: TrackedObject,
  tcaMs: number,
  elements: OrbitalElementsLocal,
  epochMs: number,
): { missKm: number; relVelocityKms: number } {
  const rangeAt = (t: number) => {
    const p = propagateElements(elements, (t - epochMs) / 60000);
    const s = propagateElements(secondary.elements, (t - Date.parse(secondary.elements.epoch)) / 60000);
    return Math.sqrt((p.r.x - s.r.x) ** 2 + (p.r.y - s.r.y) ** 2 + (p.r.z - s.r.z) ** 2);
  };

  // Coarse 2 s sweep around the nominal TCA, then a golden-section refinement of
  // the best bracket: relative motion is ~11 km/s, so a sample minimum alone
  // would overstate the clearance by several kilometres.
  let bestT = tcaMs;
  let bestD = Number.POSITIVE_INFINITY;
  for (let dt = -180; dt <= 180; dt += 2) {
    const t = tcaMs + dt * 1000;
    const d = rangeAt(t);
    if (d < bestD) {
      bestD = d;
      bestT = t;
    }
  }

  let lo = bestT - 2000;
  let hi = bestT + 2000;
  const phi = (Math.sqrt(5) - 1) / 2;
  let c = hi - phi * (hi - lo);
  let d2 = lo + phi * (hi - lo);
  let fc = rangeAt(c);
  let fd = rangeAt(d2);
  for (let i = 0; i < 80 && hi - lo > 5; i += 1) {
    if (fc < fd) {
      hi = d2;
      d2 = c;
      fd = fc;
      c = hi - phi * (hi - lo);
      fc = rangeAt(c);
    } else {
      lo = c;
      c = d2;
      fc = fd;
      d2 = lo + phi * (hi - lo);
      fd = rangeAt(d2);
    }
  }
  const tBest = (lo + hi) / 2;
  const p = propagateElements(elements, (tBest - epochMs) / 60000);
  const s = propagateElements(secondary.elements, (tBest - Date.parse(secondary.elements.epoch)) / 60000);
  const relVelocityKms = Math.sqrt((p.v.x - s.v.x) ** 2 + (p.v.y - s.v.y) ** 2 + (p.v.z - s.v.z) ** 2);
  return { missKm: Math.min(bestD, rangeAt(tBest)), relVelocityKms };
}

type OrbitalElementsLocal = Parameters<typeof propagateElements>[0];

export interface ManeuverPlanOptions {
  maxDeltaVMps: number;
  minPostMissKm?: number;
}

export interface PlanResult {
  options: ManeuverOption[];
  baselineMissKm: number;
  baselinePc: number;
  evaluated: number;
}

export function planManeuvers(
  primary: TrackedObject,
  secondary: TrackedObject,
  tcaMs: number,
  nowMs: number,
  options: ManeuverPlanOptions = { maxDeltaVMps: 1.5 },
): PlanResult {
  const computeTimeMs = nowMs;
  const leadMinutesToTca = Math.max(1, (tcaMs - computeTimeMs) / 60000);
  const orbitPeriod = 1440 / primary.elements.meanMotion;
  const hardBody = (primary.physical.sizeM / 2 + secondary.physical.sizeM / 2) / 1000;
  const sigma = combinedSigmaKm(primary, secondary, tcaMs, nowMs);
  const minPostMiss = options.minPostMissKm ?? Math.max(0.5, hardBody * 40);

  const leads = [
    Math.min(leadMinutesToTca * 0.25, 240),
    Math.min(leadMinutesToTca * 0.5, 720),
    orbitPeriod,
    orbitPeriod * 2,
  ]
    .map((m) => Math.max(5, m))
    .filter((m) => m < leadMinutesToTca)
    .sort((a, b) => a - b);

  const uniqueLeads = Array.from(new Set(leads.map((m) => Math.round(m))));
  const directions: ManeuverOption["direction"][] = ["along-track", "radial", "cross-track"];
  const magnitudes = [0.05, 0.1, 0.2, 0.35, 0.6, 1.0].filter((dv) => dv <= options.maxDeltaVMps);

  const baseline = propagateElements(primary.elements, (tcaMs - Date.parse(primary.elements.epoch)) / 60000);
  const baselineSecondary = propagateElements(
    secondary.elements,
    (tcaMs - Date.parse(secondary.elements.epoch)) / 60000,
  );
  const baselineMissKm = Math.sqrt(
    (baseline.r.x - baselineSecondary.r.x) ** 2 +
      (baseline.r.y - baselineSecondary.r.y) ** 2 +
      (baseline.r.z - baselineSecondary.r.z) ** 2,
  );
  const baselinePc = collisionProbability(baselineMissKm, hardBody, sigma);

  const candidates: ManeuverOption[] = [];
  let evaluated = 0;
  const next = rng(7717);

  for (const direction of directions) {
    for (const sign of [1, -1] as const) {
      for (const dv of magnitudes) {
        for (const lead of uniqueLeads) {
          const burnMs = tcaMs - lead * 60000;
          if (burnMs <= computeTimeMs) continue;
          const dir = directionVector(primary, burnMs, direction);
          const impulse = scale(dir, (sign * dv) / 1000); // m/s -> km/s
          const { elements } = applyImpulse(primary.elements, Date.parse(primary.elements.epoch), burnMs, impulse);
          // Burn changes both the elements and their epoch.
          const result = missAtTarget(secondary, tcaMs, elements, burnMs);
          evaluated += 1;
          const postPc = collisionProbability(result.missKm, hardBody, sigma);
          const fuelKg = primary.physical.massKg * (1 - Math.exp(-dv / (ISpS * G0)));
          const clearance = clamp(result.missKm / (hardBody * 60), 0, 1);
          const economy = 1 - clamp(dv / options.maxDeltaVMps, 0, 1);
          const leadBonus = clamp(lead / Math.max(leadMinutesToTca, 1), 0, 1) * 0.15;
          const score = clamp(0.55 * clearance + 0.3 * economy + leadBonus, 0, 1);
          const feasible = result.missKm >= minPostMiss && dv <= options.maxDeltaVMps;

          candidates.push({
            id: `mv-${direction}-${sign > 0 ? "p" : "m"}-${dv.toFixed(2)}-${Math.round(lead)}`,
            conjunctionId: "",
            label: `${sign > 0 ? "+" : "−"}${dv.toFixed(2)} m/s ${direction}`,
            direction,
            sign,
            deltaVMps: dv,
            burnLeadMinutes: Math.round(lead),
            postMissKm: result.missKm,
            postPc,
            postRelVelocityKms: result.relVelocityKms,
            fuelKg,
            score,
            recommended: false,
            rationale: "",
            feasible,
          });
        }
      }
    }
  }
  void next;

  // Keep the best option per (direction, sign) so the UI shows distinct strategies.
  const byStrategy = new Map<string, ManeuverOption>();
  for (const c of candidates) {
    const key = `${c.direction}:${c.sign}`;
    const existing = byStrategy.get(key);
    if (!existing || c.score > existing.score) byStrategy.set(key, c);
  }
  const chosen = Array.from(byStrategy.values()).sort((a, b) => b.score - a.score);

  const recommended = chosen.find((c) => c.feasible) ?? chosen[0];
  if (recommended) {
    recommended.recommended = true;
    recommended.rationale =
      `Execute ${recommended.label} at T−${formatLead(recommended.burnLeadMinutes)}, ` +
      `raising the miss distance from ${baselineMissKm.toFixed(3)} km to ` +
      `${recommended.postMissKm.toFixed(3)} km and reducing Pc from ` +
      `${baselinePc.toExponential(2)} to ${recommended.postPc.toExponential(2)}. ` +
      `Propellant cost ≈ ${recommended.fuelKg.toFixed(3)} kg (Isp ${ISpS} s).`;
  }

  for (const c of chosen) {
    if (c.recommended) continue;
    c.rationale = c.feasible
      ? `${c.direction} burn at T−${formatLead(c.burnLeadMinutes)} clears the ${ (hardBody * 1000).toFixed(0)} m hard body by ${(c.postMissKm * 1000).toFixed(0)} m.`
      : `${c.direction} burn at T−${formatLead(c.burnLeadMinutes)} leaves only ${(c.postMissKm * 1000).toFixed(0)} m clearance — below the 40× hard-body safety gate.`;
  }

  return { options: chosen, baselineMissKm, baselinePc, evaluated };
}

function formatLead(minutes: number): string {
  if (minutes >= 120) return `${(minutes / 60).toFixed(1)} h`;
  return `${minutes.toFixed(0)} min`;
}

/** Convenience for the simulator: state after a single user-defined burn. */
export function simulateBurn(input: {
  elements: Parameters<typeof propagateElements>[0];
  epochMs: number;
  burnAtMs: number;
  direction: ManeuverOption["direction"];
  deltaVMps: number;
  sign: 1 | -1;
}): { elements: Parameters<typeof propagateElements>[0]; burnState: { r: Vec3; v: Vec3 } } {
  const dirObj = directionVector(
    { elements: input.elements } as TrackedObject,
    input.burnAtMs,
    input.direction,
  );
  return applyImpulse(
    input.elements,
    input.epochMs,
    input.burnAtMs,
    scale(dirObj, (input.sign * input.deltaVMps) / 1000),
  );
}

export { add };
