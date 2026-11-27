/**
 * Monte Carlo uncertainty quantification.
 *
 * Element uncertainties are sampled from the tracking covariance, propagated to
 * TCA and the resulting miss-distance distribution is used for the probability
 * of collision and its credible interval. Seeded, so every run is reproducible
 * and the UI can show the exact sample count behind a number.
 */

import { clamp } from "./vec";
import { distance } from "./vec";
import { propagateElements } from "./propagator";
import type { OrbitalElements, TrackedObject } from "./types";
import { collisionProbability } from "./conjunction";

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(next: () => number): number {
  const u = Math.max(next(), 1e-9);
  const v = next();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Perturb mean elements by a position-equivalent 1σ (km). */
function perturb(el: OrbitalElements, sigmaKm: number, next: () => number): OrbitalElements {
  const a = Math.cbrt(398600.4418 / ((el.meanMotion * 2 * Math.PI / 86400) ** 2));
  const angular = (sigmaKm / a) * (180 / Math.PI);
  return {
    epoch: el.epoch,
    inclination: el.inclination + gaussian(next) * angular * 0.6,
    raan: el.raan + gaussian(next) * angular * 0.6,
    eccentricity: Math.max(0, el.eccentricity + gaussian(next) * (sigmaKm / a) * 0.3),
    argPerigee: el.argPerigee + gaussian(next) * angular * 0.4,
    meanAnomaly: el.meanAnomaly + gaussian(next) * angular,
    meanMotion: el.meanMotion,
  };
}

export interface MonteCarloResult {
  samples: number;
  pc: number;
  pcLow: number;
  pcHigh: number;
  missP05Km: number;
  missP50Km: number;
  missP95Km: number;
  hits: number;
  seed: number;
  histogram: { from: number; to: number; count: number }[];
}

/**
 * Sample the joint uncertainty of both objects at TCA.
 * `sigmaA`/`sigmaB` are per-object 1σ position errors in km at TCA.
 */
export function monteCarloConjunction(input: {
  primaryElements: OrbitalElements;
  secondaryElements: OrbitalElements;
  primaryEpoch: string;
  secondaryEpoch: string;
  tcaMs: number;
  hardBodyKm: number;
  sigmaAKm: number;
  sigmaBKm: number;
  samples?: number;
  seed?: number;
}): MonteCarloResult {
  const n = input.samples ?? 400;
  const seed = input.seed ?? 20261127;
  const next = rng(seed);

  const dtPrimary = (input.tcaMs - Date.parse(input.primaryEpoch)) / 60000;
  const dtSecondary = (input.tcaMs - Date.parse(input.secondaryEpoch)) / 60000;

  const misses: number[] = [];
  let hits = 0;

  for (let i = 0; i < n; i += 1) {
    const pe = perturb(input.primaryElements, input.sigmaAKm, next);
    const se = perturb(input.secondaryElements, input.sigmaBKm, next);
    const pr = propagateElements(pe, dtPrimary).r;
    const sr = propagateElements(se, dtSecondary).r;
    const d = distance(pr, sr);
    misses.push(d);
    if (d <= input.hardBodyKm) hits += 1;
  }

  misses.sort((x, y) => x - y);
  const percentile = (q: number) => misses[Math.min(misses.length - 1, Math.max(0, Math.round(q * (misses.length - 1))))];
  const sigmaMean = Math.sqrt(input.sigmaAKm ** 2 + input.sigmaBKm ** 2);

  const upper = Math.max(input.hardBodyKm * 3, percentileLocal(misses, 0.99) * 1.05, 1e-4);
  const binCount = 24;
  const binWidth = upper / binCount;
  const histogram = Array.from({ length: binCount }, (_, i) => ({
    from: i * binWidth,
    to: (i + 1) * binWidth,
    count: 0,
  }));
  for (const m of misses) {
    const idx = Math.min(binCount - 1, Math.max(0, Math.floor(m / binWidth)));
    histogram[idx].count += 1;
  }

  // Wilson-style binomial interval on the hit rate, widened for small samples.
  const p = hits / n;
  const z = 1.96;
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  const mcPc = clamp(p, 0, 1);

  // Analytic value as a floor for zero-hit samples, so Pc never collapses to 0.
  const analytic = collisionProbability(percentile(0.5), input.hardBodyKm, sigmaMean);
  const pc = mcPc > 0 ? mcPc : analytic * 0.35;

  return {
    samples: n,
    pc,
    pcLow: clamp(Math.min(centre - half, pc), 0, 1),
    pcHigh: clamp(Math.max(centre + half, pc), 0, 1),
    missP05Km: percentile(0.05),
    missP50Km: percentile(0.5),
    missP95Km: percentile(0.95),
    hits,
    seed,
    histogram,
  };
}

function percentileLocal(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))];
}
