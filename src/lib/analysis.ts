/**
 * Post-update re-analysis.
 *
 * When a new observation tightens an object's orbit, every conjunction that
 * object participates in must be recomputed — otherwise the stored geometry
 * silently disagrees with the catalogue. This module does that re-screen and
 * rewrites the affected event rows, which is the "continuous learning" loop:
 * tracking → orbit determination → screening → risk.
 */

import { getDb } from "./db/client";
import { getConjunction, getObject } from "./db/repo";
import {
  assessRisk,
  closestApproach,
  collisionProbability,
  combinedSigmaKm,
  hardBodyRadiusKm,
  kineticEnergyJ,
} from "./orbit/conjunction";
import { monteCarloConjunction } from "./orbit/uncertainty";

export function recomputeConjunction(id: string, nowMs = Date.now()): boolean {
  const event = getConjunction(id);
  if (!event) return false;
  const primary = getObject(event.primaryId);
  const secondary = getObject(event.secondaryId);
  if (!primary || !secondary) return false;

  const approach = closestApproach(primary, secondary, event.tcaMs, 240, 20);
  const hardBody = hardBodyRadiusKm(primary, secondary);
  const sigmaKm = combinedSigmaKm(primary, secondary, approach.tcaMs, nowMs);
  const pc = collisionProbability(approach.missKm, hardBody, sigmaKm);
  const kinetic = kineticEnergyJ(secondary.physical.massKg, approach.relVelocityKms);
  const hours = (approach.tcaMs - nowMs) / 3_600_000;

  const risk = assessRisk({
    pc,
    missKm: approach.missKm,
    sigmaKm,
    relVelocityKms: approach.relVelocityKms,
    kineticEnergyJ: kinetic,
    hardBodyKm: hardBody,
    primary,
    secondary,
    hoursToTca: hours,
  });

  const mc = monteCarloConjunction({
    primaryElements: primary.elements,
    secondaryElements: secondary.elements,
    primaryEpoch: primary.elements.epoch,
    secondaryEpoch: secondary.elements.epoch,
    tcaMs: approach.tcaMs,
    hardBodyKm: hardBody,
    sigmaAKm: (primary.covarianceM / 1000) * (1 + 0.004 * Math.abs(hours)),
    sigmaBKm: (secondary.covarianceM / 1000) * (1 + 0.004 * Math.abs(hours)),
    samples: 300,
    seed: 5150,
  });

  getDb()
    .prepare(
      `UPDATE conjunctions SET tca = ?, tca_ms = ?, miss_km = ?, miss_sigma_km = ?, rel_velocity_kms = ?,
        pc = ?, pc_low = ?, pc_high = ?, hard_body_km = ?, risk_score = ?, risk_level = ?, confidence = ?,
        kinetic_energy_j = ?, explanation = ?, factors = ? WHERE id = ?`,
    )
    .run(
      new Date(approach.tcaMs).toISOString(),
      approach.tcaMs,
      approach.missKm,
      sigmaKm,
      approach.relVelocityKms,
      pc,
      mc.pcLow,
      mc.pcHigh,
      hardBody,
      risk.riskScore,
      risk.riskLevel,
      risk.confidence,
      kinetic,
      risk.explanation,
      JSON.stringify(risk.factors),
      id,
    );

  return true;
}

/** Re-screen every event an object is involved in; returns the count updated. */
export function rescreenObject(objectId: string, nowMs = Date.now()): number {
  const rows = getDb()
    .prepare("SELECT id FROM conjunctions WHERE primary_id = ? OR secondary_id = ?")
    .all(objectId, objectId) as { id: string }[];
  let updated = 0;
  for (const row of rows) {
    if (recomputeConjunction(row.id, nowMs)) updated += 1;
  }
  return updated;
}
