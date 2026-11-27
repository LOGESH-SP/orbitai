/**
 * Orbit determination update from an external observation.
 *
 * A three-axis scalar Kalman filter fuses the propagated prediction with a new
 * position fix (radar range/angle or optical astrometry). The corrected state is
 * converted back to mean elements, so a crowdsourced telescope observation
 * genuinely tightens the object's covariance and shifts its predicted track.
 */

import { add, distance, scale, sub } from "./vec";
import { propagateElements, stateToElements } from "./propagator";
import type { OrbitalElements } from "./types";

export interface Observation {
  position: { x: number; y: number; z: number }; // km, inertial
  sigmaKm: number;
  observedAtMs: number;
  source: string;
  observer: string;
}

export interface FusionResult {
  elements: OrbitalElements;
  covarianceM: number;
  innovationKm: number;
  gain: number;
  sigmaBefore: number;
  sigmaAfter: number;
}

export function fuseObservation(
  elements: OrbitalElements,
  epochMs: number,
  priorCovarianceM: number,
  observation: Observation,
): FusionResult {
  const minutes = (observation.observedAtMs - epochMs) / 60000;
  const predicted = propagateElements(elements, minutes);

  const priorVar = (priorCovarianceM / 1000) ** 2;
  const measVar = observation.sigmaKm ** 2;
  const gain = priorVar / (priorVar + measVar);

  const innovation = sub(observation.position, predicted.r);
  const correctedPosition = add(predicted.r, scale(innovation, gain));

  const updated = stateToElements(
    { r: correctedPosition, v: predicted.v },
    observation.observedAtMs,
  );

  const posteriorSigmaKm = Math.sqrt(Math.max(1e-8, (1 - gain) * priorVar));

  return {
    elements: updated,
    covarianceM: Number((posteriorSigmaKm * 1000).toFixed(1)),
    innovationKm: Number(distance(predicted.r, observation.position).toFixed(3)),
    gain: Number(gain.toFixed(3)),
    sigmaBefore: priorCovarianceM,
    sigmaAfter: Number((posteriorSigmaKm * 1000).toFixed(1)),
  };
}

/** Sequential fusion of several observations (batch update). */
export function fuseBatch(
  elements: OrbitalElements,
  epochMs: number,
  covarianceM: number,
  observations: Observation[],
): { elements: OrbitalElements; covarianceM: number; epochMs: number; updates: FusionResult[] } {
  let current = elements;
  let epoch = epochMs;
  let cov = covarianceM;
  const updates: FusionResult[] = [];
  for (const obs of [...observations].sort((a, b) => a.observedAtMs - b.observedAtMs)) {
    const res = fuseObservation(current, epoch, cov, obs);
    updates.push(res);
    current = res.elements;
    epoch = obs.observedAtMs;
    cov = res.covarianceM;
  }
  return { elements: current, covarianceM: cov, epochMs: epoch, updates };
}
