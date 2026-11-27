import { NextResponse } from "next/server";
import { getConjunction, getObject, listManeuvers, saveManeuvers } from "@/lib/db/repo";
import { planManeuvers } from "@/lib/orbit/maneuver";

export const dynamic = "force-dynamic";

/** Plan evasive maneuvers for a conjunction and persist the ranked options. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { conjunctionId?: string; maxDeltaVMps?: number };
  if (!body.conjunctionId) return NextResponse.json({ error: "conjunctionId required" }, { status: 400 });

  const event = getConjunction(body.conjunctionId);
  if (!event) return NextResponse.json({ error: "conjunction not found" }, { status: 404 });

  const primary = getObject(event.primaryId);
  const secondary = getObject(event.secondaryId);
  if (!primary || !secondary) return NextResponse.json({ error: "objects missing" }, { status: 404 });

  const maxDeltaVMps = Math.min(Math.max(body.maxDeltaVMps ?? 1.5, 0.1), 10);
  const plan = planManeuvers(primary, secondary, event.tcaMs, Date.now(), { maxDeltaVMps });

  const options = plan.options.map((o) => ({ ...o, conjunctionId: event.id }));
  saveManeuvers(event.id, options);

  return NextResponse.json({
    baseline: { missKm: plan.baselineMissKm, pc: plan.baselinePc },
    evaluated: plan.evaluated,
    options,
    persisted: listManeuvers(event.id),
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const id = url.searchParams.get("conjunctionId");
  if (!id) return NextResponse.json({ error: "conjunctionId required" }, { status: 400 });
  return NextResponse.json({ maneuvers: listManeuvers(id) });
}
