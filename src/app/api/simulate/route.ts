import { NextResponse } from "next/server";
import { getObject, listObjects } from "@/lib/db/repo";
import { closestApproach, collisionProbability, hardBodyRadiusKm, kineticEnergyJ } from "@/lib/orbit/conjunction";
import { applyImpulse, propagateElements } from "@/lib/orbit/propagator";
import { planManeuvers } from "@/lib/orbit/maneuver";
import { monteCarloConjunction } from "@/lib/orbit/uncertainty";
import type { TrackedObject } from "@/lib/orbit/types";

export const dynamic = "force-dynamic";

interface SimBody {
  primaryId: string;
  secondaryId: string;
}

/**
 * What-if scenario: propagate the pair, optionally apply a user-defined burn on
 * the primary, and return the resulting geometry, Pc and Monte Carlo interval.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as SimBody & {
    deltaVMps?: number;
    direction?: "along-track" | "radial" | "cross-track";
    sign?: 1 | -1;
    burnLeadMinutes?: number;
  };

  const primary = getObject(body.primaryId);
  const secondary = getObject(body.secondaryId);
  if (!primary || !secondary) return NextResponse.json({ error: "objects not found" }, { status: 404 });

  const now = Date.now();
  const baseline = closestApproach(primary, secondary, now + 12 * 3_600_000, 2880, 60);
  const hardBody = hardBodyRadiusKm(primary, secondary);
  const sigmaKm = Math.sqrt(primary.covarianceM ** 2 + secondary.covarianceM ** 2) / 1000;

  let simulated: TrackedObject = primary;
  let burnApplied = null as null | {
    deltaVMps: number;
    direction: string;
    burnLeadMinutes: number;
    burnAt: string;
  };

  if (body.deltaVMps && body.deltaVMps > 0 && body.direction) {
    // Never schedule a burn in the past: clamp the requested lead to the time
    // actually available before TCA.
    const availableMinutes = (baseline.tcaMs - now) / 60000 - 2;
    const lead = Math.min(Math.max(5, body.burnLeadMinutes ?? 120), Math.max(1, availableMinutes));
    const burnAtMs = baseline.tcaMs - lead * 60000;
    if (burnAtMs > now) {
      const sign = body.sign ?? 1;
      const { elements } = applyBurn(primary, burnAtMs, body.direction, (sign * body.deltaVMps) / 1000);
      simulated = { ...primary, elements };
      burnApplied = {
        deltaVMps: body.deltaVMps,
        direction: body.direction,
        burnLeadMinutes: lead,
        burnAt: new Date(burnAtMs).toISOString(),
      };
    }
  }

  const after = burnApplied
    ? closestApproach(simulated, secondary, baseline.tcaMs, 180, 10)
    : baseline;

  const mc = monteCarloConjunction({
    primaryElements: simulated.elements,
    secondaryElements: secondary.elements,
    primaryEpoch: simulated.elements.epoch,
    secondaryEpoch: secondary.elements.epoch,
    tcaMs: after.tcaMs,
    hardBodyKm: hardBody,
    sigmaAKm: primary.covarianceM / 1000,
    sigmaBKm: secondary.covarianceM / 1000,
    samples: 800,
    seed: 8123,
  });

  return NextResponse.json({
    baseline: {
      missKm: baseline.missKm,
      relVelocityKms: baseline.relVelocityKms,
      pc: collisionProbability(baseline.missKm, hardBody, sigmaKm),
      tca: new Date(baseline.tcaMs).toISOString(),
      kineticEnergyJ: kineticEnergyJ(secondary.physical.massKg, baseline.relVelocityKms),
    },
    after: {
      missKm: after.missKm,
      relVelocityKms: after.relVelocityKms,
      pc: collisionProbability(after.missKm, hardBody, sigmaKm),
      tca: new Date(after.tcaMs).toISOString(),
    },
    monteCarlo: mc,
    burnApplied,
    hardBodyKm: hardBody,
    sigmaKm,
    alternatives: planManeuvers(primary, secondary, baseline.tcaMs, now, { maxDeltaVMps: 2 }).options
      .slice(0, 4)
      .map((o) => ({ label: o.label, postMissKm: o.postMissKm, postPc: o.postPc, fuelKg: o.fuelKg })),
  });
}

function applyBurn(
  obj: TrackedObject,
  burnAtMs: number,
  direction: "along-track" | "radial" | "cross-track",
  dvKms: number,
) {
  const minutes = (burnAtMs - Date.parse(obj.elements.epoch)) / 60000;
  const state = propagateElements(obj.elements, minutes);
  const radial = normalizeVec(state.r);
  const vRadial = dotVec(state.v, radial);
  const along = normalizeVec({
    x: state.v.x - radial.x * vRadial,
    y: state.v.y - radial.y * vRadial,
    z: state.v.z - radial.z * vRadial,
  });
  const crossVec = normalizeVec({
    x: radial.y * along.z - radial.z * along.y,
    y: radial.z * along.x - radial.x * along.z,
    z: radial.x * along.y - radial.y * along.x,
  });
  const dir = direction === "radial" ? radial : direction === "cross-track" ? crossVec : along;
  return applyImpulse(
    obj.elements,
    Date.parse(obj.elements.epoch),
    burnAtMs,
    { x: dir.x * dvKms, y: dir.y * dvKms, z: dir.z * dvKms },
  );
}

function normalizeVec(v: { x: number; y: number; z: number }) {
  const n = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / n, y: v.y / n, z: v.z / n };
}

function dotVec(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export async function GET() {
  const objects = listObjects();
  return NextResponse.json({
    assets: objects.filter((o) => o.kind === "satellite").slice(0, 40).map((o) => ({ id: o.id, name: o.name, kind: o.kind })),
    threats: objects.filter((o) => o.kind !== "satellite").slice(0, 60).map((o) => ({ id: o.id, name: o.name, kind: o.kind })),
  });
}
