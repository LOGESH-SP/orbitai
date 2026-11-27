import { NextResponse } from "next/server";
import { refreshCatalog, ensureSeeded } from "@/lib/db/client";
import { catalogStats } from "@/lib/db/repo";
import { getDb } from "@/lib/db/client";

export const dynamic = "force-dynamic";

/**
 * Refresh the catalog: re-propagates every element set, re-runs the conjunction
 * screener and rewrites the event list around the current time.
 */
export async function POST() {
  ensureSeeded();
  const result = refreshCatalog();
  const db = getDb();
  db.prepare(
    `INSERT INTO sync_runs (id, source, status, records, duration_ms, message, started_at, finished_at)
     VALUES (?,?,?,?,?,?,?,?)`,
  ).run(
    `SY-${Date.now()}`,
    "OrbitAI screening engine",
    "success",
    result.objects,
    result.ms,
    `Re-screened ${result.objects} objects over 96 h · ${result.conjunctions} conjunctions found`,
    new Date(Date.now() - result.ms).toISOString(),
    new Date().toISOString(),
  );

  return NextResponse.json({ ok: true, ...result, stats: catalogStats() });
}
