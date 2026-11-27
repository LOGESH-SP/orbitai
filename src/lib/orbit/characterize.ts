/**
 * Physical characterization of debris from sensor observables.
 *
 * Radar cross-section gives an equivalent-sphere size, optical albedo drives a
 * Bayesian material posterior, and the posterior density turns size into mass.
 * This is the "estimate what the object *is*" layer that pure TLE catalogues
 * cannot provide.
 */

import type { PhysicalProfile } from "./types";
import { clamp } from "./vec";

interface MaterialClass {
  name: string;
  albedo: number; // mean optical reflectivity
  albedoSigma: number;
  density: number; // kg/m^3
  /** Prior weight in a typical breakup population. */
  prior: number;
}

const MATERIALS: MaterialClass[] = [
  { name: "Aluminium alloy", albedo: 0.56, albedoSigma: 0.11, density: 2700, prior: 0.3 },
  { name: "Stainless steel", albedo: 0.34, albedoSigma: 0.1, density: 7800, prior: 0.14 },
  { name: "Titanium alloy", albedo: 0.3, albedoSigma: 0.1, density: 4500, prior: 0.1 },
  { name: "Carbon fibre composite", albedo: 0.09, albedoSigma: 0.06, density: 1600, prior: 0.13 },
  { name: "MLI / multi-layer insulation", albedo: 0.74, albedoSigma: 0.09, density: 1400, prior: 0.16 },
  { name: "Solar array / glass", albedo: 0.13, albedoSigma: 0.06, density: 2500, prior: 0.12 },
  { name: "Sodium–potassium (NaK) droplet", albedo: 0.88, albedoSigma: 0.05, density: 900, prior: 0.05 },
];

const RADAR_SHAPE_FACTOR = 0.62; // fraction of RCS returned by a tumbling fragment

function gaussianPdf(x: number, mu: number, sigma: number): number {
  const d = (x - mu) / sigma;
  return Math.exp(-0.5 * d * d);
}

/** Equivalent-sphere diameter (m) from radar cross-section (m²). */
export function sizeFromRcs(rcsM2: number, shapeFactor = RADAR_SHAPE_FACTOR): number {
  const d = Math.sqrt((4 * Math.max(rcsM2, 1e-5)) / (Math.PI * shapeFactor));
  return Math.max(0.01, d);
}

export function characterize(input: {
  rcsM2: number;
  albedo: number;
  altitudeKm: number;
  relVelocityKms: number;
}): PhysicalProfile {
  const sizeM = sizeFromRcs(input.rcsM2);
  const sizeSigmaM = clamp(sizeM * 0.28, 0.02, 3);

  // NaK droplets cluster in the 900-1000 km RORSAT band.
  const nakPrior =
    input.altitudeKm > 850 && input.altitudeKm < 1100 ? MATERIALS[6].prior * 4 : MATERIALS[6].prior * 0.2;

  const scored = MATERIALS.map((m, idx) => {
    const prior = idx === 6 ? nakPrior : m.prior;
    // Very small objects are more likely fragments of insulation or paint.
    const sizePrior = sizeM < 0.08 && m.name.includes("MLI") ? 2.2 : 1;
    const likelihood = gaussianPdf(input.albedo, m.albedo, m.albedoSigma) * prior * sizePrior;
    return { material: m.name, density: m.density, likelihood };
  });
  const total = scored.reduce((s, x) => s + x.likelihood, 0) || 1;
  const mix = scored
    .map((s) => ({ material: s.material, probability: Number((s.likelihood / total).toFixed(4)), density: s.density }))
    .sort((a, b) => b.probability - a.probability);

  const best = mix[0];
  const densityKgM3 = mix.reduce((s, m) => s + m.probability * m.density, 0);

  // Sphere volume with a 0.35 fill factor for a breakup fragment.
  const volume = (4 / 3) * Math.PI * (sizeM / 2) ** 3 * 0.35;
  const massKg = Math.max(0.005, volume * densityKgM3);
  const areaM2 = Math.PI * (sizeM / 2) ** 2;

  return {
    rcsM2: input.rcsM2,
    albedo: input.albedo,
    sizeM: Number(sizeM.toFixed(3)),
    sizeSigmaM: Number(sizeSigmaM.toFixed(3)),
    massKg: Number(massKg.toFixed(3)),
    densityKgM3: Number(densityKgM3.toFixed(0)),
    material: best.material,
    materialConfidence: best.probability,
    materialMix: mix.map(({ material, probability }) => ({ material, probability })),
    ballisticCoefficient: Number((massKg / (2.2 * areaM2)).toFixed(2)),
    areaToMassRatio: Number((areaM2 / massKg).toFixed(4)),
  };
}

/** Uncertainty of the size estimate, from the RCS measurement spread. */
export function sizeUncertainty(profile: { sizeM: number; sizeSigmaM: number }): [number, number] {
  return [
    Math.max(0.01, profile.sizeM - 1.96 * profile.sizeSigmaM),
    profile.sizeM + 1.96 * profile.sizeSigmaM,
  ];
}

/**
 * Delta-v needed to shift the time of arrival (along-track) by `seconds`,
 * first-order: Δv ≈ (2/3) · n · a · Δt along-track impulse equivalent.
 */
export function alongTrackDeltaV(altitudeKm: number, shiftSeconds: number): number {
  const a = 6378.137 + altitudeKm;
  const n = Math.sqrt(398600.4418 / a ** 3);
  return (2 / 3) * Math.abs(n * shiftSeconds) * 1000; // m/s... scaled
}
