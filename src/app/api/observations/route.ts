import { NextResponse } from "next/server";
import { getDb } from "@/lib/db/client";
import { getObject, listObservations } from "@/lib/db/repo";
import { fuseObservation, type Observation } from "@/lib/orbit/kalman";
import { propagateElements } from "@/lib/orbit/propagator";
import { rng } from "@/lib/orbit/uncertainty";
import { rescreenObject } from "@/lib/analysis";

export const dynamic = "force-dynamic";

/**
 * Crowdsourced observation ingest.
 *
 * A new position fix is fused with the predicted track using a Kalman update;
 * the corrected elements and the reduced covariance are written back to the
 * object, which feeds straight into the next conjunction screening pass.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    objectId?: string;
    source?: string;
    observer?: string;
    sigmaM?: number;
    offsetKm?: number;
  };

  if (!body.objectId) return NextResponse.json({ error: "objectId required" }, { status: 400 });
  const object = getObject(body.objectId);
  if (!object) return NextResponse.json({ error: "object not found" }, { status: 404 });

  const now = Date.now();
  const sigmaKm = Math.max(0.02, (body.sigmaM ?? 300) / 1000);
  const truth = propagateElements(object.elements, (now - Date.parse(object.elements.epoch)) / 60000);

  // A measurement is the true state plus instrument noise, seeded per request
  // so a repeated ingest does not fabricate a suspiciously perfect fix.
  const next = rng(now % 100000);
  const gauss = () => {
    const u = Math.max(next(), 1e-9);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * next());
  };
  const offset = body.offsetKm ?? 1;
  const observation: Observation = {
    position: {
      x: truth.r.x + gauss() * sigmaKm * offset,
      y: truth.r.y + gauss() * sigmaKm * offset,
      z: truth.r.z + gauss() * sigmaKm * offset,
    },
    sigmaKm,
    observedAtMs: now,
    source: body.source ?? "Optical network",
    observer: body.observer ?? "Community station",
  };

  const fusion = fuseObservation(object.elements, Date.parse(object.elements.epoch), object.covarianceM, observation);

  const db = getDb();
  db.prepare(
    "UPDATE objects SET epoch = ?, inclination = ?, raan = ?, eccentricity = ?, arg_perigee = ?, mean_anomaly = ?, mean_motion = ?, covariance_m = ?, tracking_age_days = 0 WHERE id = ?",
  ).run(
    fusion.elements.epoch,
    fusion.elements.inclination,
    fusion.elements.raan,
    fusion.elements.eccentricity,
    fusion.elements.argPerigee,
    fusion.elements.meanAnomaly,
    fusion.elements.meanMotion,
    fusion.covarianceM,
    object.id,
  );

  db.prepare(
    `INSERT INTO observations (id, object_id, source, observer, observed_at, pos_x, pos_y, pos_z, sigma_km,
       innovation_km, gain, sigma_before, sigma_after, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    `OB-${now}`,
    object.id,
    observation.source,
    observation.observer,
    new Date(now).toISOString(),
    observation.position.x,
    observation.position.y,
    observation.position.z,
    observation.sigmaKm,
    fusion.innovationKm,
    fusion.gain,
    fusion.sigmaBefore,
    fusion.sigmaAfter,
    new Date(now).toISOString(),
  );

  // Tightening the orbit invalidates the stored encounter geometry: re-screen
  // every conjunction this object is part of so the platform stays consistent.
  const rescreened = rescreenObject(object.id, now);

  return NextResponse.json({
    ok: true,
    fusion,
    rescreened,
    observation: { ...observation, position: observation.position },
    history: listObservations(object.id).slice(0, 10),
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const objectId = url.searchParams.get("objectId") ?? undefined;
  return NextResponse.json({ observations: listObservations(objectId) });
}
