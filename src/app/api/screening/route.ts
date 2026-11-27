import { NextResponse } from "next/server";
import { listObjects, objectMap } from "@/lib/db/repo";
import { screenCatalog } from "@/lib/orbit/conjunction";
import { getDb } from "@/lib/db/client";

export const dynamic = "force-dynamic";

/**
 * Full-catalog screening run. Propagates the whole catalog over a 24 h horizon
 * with an altitude-band prefilter, then reports close approaches that are not
 * already in the conjunction table (i.e. newly discovered candidates).
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { horizonHours?: number; thresholdKm?: number };
  const started = Date.now();
  const objects = listObjects();
  const horizon = Math.min(Math.max(body.horizonHours ?? 12, 1), 24);
  const threshold = Math.min(Math.max(body.thresholdKm ?? 15, 1), 50);

  const candidates = screenCatalog(objects, Date.now(), horizon * 60, threshold);
  const map = objectMap();
  const known = new Set(
    (getDb().prepare("SELECT primary_id, secondary_id FROM conjunctions").all() as {
      primary_id: string;
      secondary_id: string;
    }[]).map((r) => `${r.primary_id}:${r.secondary_id}`),
  );

  const novel = candidates
    .filter((c) => !known.has(`${c.primaryId}:${c.secondaryId}`))
    .slice(0, 12)
    .map((c) => ({
      ...c,
      tca: new Date(c.tcaMs).toISOString(),
      primary: map.get(c.primaryId)?.name ?? c.primaryId,
      secondary: map.get(c.secondaryId)?.name ?? c.secondaryId,
    }));

  const durationMs = Date.now() - started;
  getDb()
    .prepare(
      `INSERT INTO sync_runs (id, source, status, records, duration_ms, message, started_at, finished_at)
       VALUES (?,?,?,?,?,?,?,?)`,
    )
    .run(
      `SY-${Date.now()}`,
      "Catalog screen (24 h sweep)",
      "success",
      objects.length,
      durationMs,
      `${candidates.length} close approaches under ${threshold} km in ${horizon} h · ${novel.length} not yet catalogued`,
      new Date(started).toISOString(),
      new Date().toISOString(),
    );

  return NextResponse.json({
    scanned: objects.length,
    pairsEvaluated: (objects.length * (objects.length - 1)) / 2,
    candidates: candidates.length,
    novel,
    durationMs,
  });
}
