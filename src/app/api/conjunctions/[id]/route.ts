import { NextResponse } from "next/server";
import { getConjunction, getObject, listManeuvers } from "@/lib/db/repo";
import { monteCarloConjunction } from "@/lib/orbit/uncertainty";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = getConjunction(id);
  if (!event) return NextResponse.json({ error: "not found" }, { status: 404 });

  const primary = getObject(event.primaryId);
  const secondary = getObject(event.secondaryId);
  if (!primary || !secondary) return NextResponse.json({ error: "objects missing" }, { status: 404 });

  const growth = event.missSigmaKm / Math.max(1e-6, Math.hypot(primary.covarianceM, secondary.covarianceM) / 1000);
  const mc = monteCarloConjunction({
    primaryElements: primary.elements,
    secondaryElements: secondary.elements,
    primaryEpoch: primary.elements.epoch,
    secondaryEpoch: secondary.elements.epoch,
    tcaMs: event.tcaMs,
    hardBodyKm: event.hardBodyKm,
    sigmaAKm: (primary.covarianceM / 1000) * growth,
    sigmaBKm: (secondary.covarianceM / 1000) * growth,
    samples: 1000,
    seed: 424242,
  });

  return NextResponse.json({ event, primary, secondary, monteCarlo: mc, maneuvers: listManeuvers(id) });
}
