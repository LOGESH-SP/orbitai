"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Instrument, TONE } from "@/components/ui/primitives";
import { IconRadar, IconRefresh } from "@/components/ui/icons";

interface LogRow {
  id: string;
  source: string;
  status: string;
  records: number;
  duration_ms: number;
  message: string;
  finished_at: string;
}

interface NovelCandidate {
  primaryId: string;
  secondaryId: string;
  primary: string;
  secondary: string;
  tca: string;
  missKm: number;
  relVelocityKms: number;
}

interface SweepResult {
  candidates: number;
  novel: NovelCandidate[];
  durationMs: number;
  scanned: number;
}

export function SourcesPanel({
  logs,
  totals,
}: {
  logs: LogRow[];
  totals: { objects: number; conjunctions: number; observations: number; maneuvers: number };
}) {
  const [screening, setScreening] = useState<SweepResult | null>(null);
  const [loading, setLoading] = useState<"sync" | "screen" | null>(null);
  const [, startTransition] = useTransition();
  const router = useRouter();

  const sync = async () => {
    setLoading("sync");
    try {
      await fetch("/api/sync", { method: "POST" });
      startTransition(() => router.refresh());
    } finally {
      setLoading(null);
    }
  };

  const screen = async () => {
    setLoading("screen");
    try {
      const res = await fetch("/api/screening", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ horizonHours: 12, thresholdKm: 15 }),
      });
      setScreening(await res.json());
      startTransition(() => router.refresh());
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_372px]">
      <div className="flex min-w-0 flex-col gap-3">
        <Instrument
          idx="01"
          title="Link control"
          meta="re-propagate · re-screen"
          action={
            <span className="flex items-center gap-1.5 text-[9.5px] text-green">
              <span className="blink h-1 w-1 rounded-full bg-green" /> nominal
            </span>
          }
        >
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn btn-primary !h-7 !text-[11px]" onClick={sync} disabled={loading !== null}>
              <IconRefresh width={12} height={12} className={loading === "sync" ? "animate-spin" : ""} />
              {loading === "sync" ? "Re-screening…" : "Re-screen catalogue (96 h)"}
            </button>
            <button className="btn !h-7 !text-[11px]" onClick={screen} disabled={loading !== null}>
              <IconRadar width={12} height={12} className={loading === "screen" ? "animate-pulse" : ""} />
              {loading === "screen" ? "Sweeping pairs…" : "Full-catalogue sweep (12 h)"}
            </button>
            <span className="text-[10px] text-faint">
              Sweep tests every altitude-overlapping pair under a 15 km threshold.
            </span>
          </div>

          {screening && (
            <div className="fade-in mt-2.5">
              <div className="grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-4">
                {[
                  ["Objects scanned", String(screening.scanned)],
                  ["Candidates", String(screening.candidates)],
                  ["Novel", String(screening.novel.length)],
                  ["Runtime", `${screening.durationMs} ms`],
                ].map(([l, v], i) => (
                  <div key={l} className="bg-surface px-2.5 py-2">
                    <div className="micro !text-[9.5px]">{l}</div>
                    <div className="num mt-1 text-[13px]" style={{ color: i === 2 ? TONE.cyan : TONE.ink }}>
                      {v}
                    </div>
                  </div>
                ))}
              </div>

              {screening.novel.length === 0 ? (
                <p className="mt-2 border border-line bg-black/20 px-2.5 py-2 text-[10.5px] text-muted">
                  No uncatalogued close approaches in the next 12 hours at this threshold.
                </p>
              ) : (
                <div className="mt-2 max-h-[190px] overflow-y-auto border border-line scroll-thin">
                  {screening.novel.map((c, i) => (
                    <div
                      key={`${c.primaryId}-${c.secondaryId}-${i}`}
                      className="flex items-center justify-between gap-3 border-b border-line/70 px-2.5 py-1.5 last:border-0"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[10.5px] text-ink-2">
                          {c.primary} × {c.secondary}
                        </div>
                        <div className="num truncate text-[9.5px] text-faint">
                          {c.tca.replace("T", " ").slice(0, 19)}Z · {c.relVelocityKms.toFixed(1)} km/s
                        </div>
                      </div>
                      <span className="num shrink-0 text-[10.5px]" style={{ color: TONE.amber }}>
                        {(c.missKm * 1000).toFixed(0)} m
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1 border-t border-line pt-2 sm:grid-cols-4">
            <Stat label="Objects" value={totals.objects} />
            <Stat label="Conjunctions" value={totals.conjunctions} />
            <Stat label="Observations" value={totals.observations} />
            <Stat label="Maneuvers" value={totals.maneuvers} />
          </div>
        </Instrument>

        <Instrument idx="02" title="Ingestion log" meta={`${logs.length} entries`} flush>
          <div className="max-h-[372px] overflow-auto scroll-thin">
            <table className="data-table min-w-[560px]">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th className="w-[92px]">Finished</th>
                  <th>Source</th>
                  <th>Message</th>
                  <th className="w-[64px] text-right">Records</th>
                  <th className="w-[70px] text-right">Latency</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id} className="!cursor-default hover:!bg-transparent">
                    <td className="num !text-[10px] !text-faint">{l.finished_at.slice(11, 19)}Z</td>
                    <td>
                      <div className="flex items-center gap-1.5">
                        <span className="h-1 w-1 shrink-0" style={{ background: l.status === "ok" ? TONE.green : TONE.amber }} />
                        <span className="truncate text-[10.5px] text-ink-2">{l.source}</span>
                      </div>
                    </td>
                    <td className="!text-[10.5px] !text-muted">{l.message}</td>
                    <td className="num !text-right !text-[10.5px]">{l.records}</td>
                    <td className="num !text-right !text-[10px] !text-faint">{l.duration_ms} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Instrument>
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        <Instrument idx="03" title="Federated feeds" meta="6 adapters" flush>
          {FEEDS.map((f) => (
            <div key={f.name} className="border-b border-line/70 px-3 py-2 last:border-0">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[11px] text-ink-2">{f.name}</span>
                <span className="flex shrink-0 items-center gap-1.5 text-[9.5px] uppercase tracking-[0.08em]">
                  <span className="h-1 w-1 rounded-full" style={{ background: f.state === "listening" ? TONE.cyan : TONE.green }} />
                  <span style={{ color: f.state === "listening" ? TONE.cyan : TONE.green }}>{f.state}</span>
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[9.5px] text-faint">
                <span>{f.kind}</span>
                <span className="text-[#33404c]">/</span>
                <span className="num">{f.cadence}</span>
                <span className="text-[#33404c]">/</span>
                <span>{f.fields}</span>
              </div>
            </div>
          ))}
        </Instrument>

        <Instrument idx="04" title="This deployment" className="flex-1">
          <p className="text-[10.5px] leading-relaxed text-muted">
            The catalogue is a synthesized snapshot with physically consistent orbits, so every propagation, screening
            and maneuver is computed end to end. Live adapters replace{" "}
            <span className="num text-[9.5px] text-ink-2">src/lib/db/seed.ts</span>; schema, screener and interface stay
            unchanged.
          </p>
          <div className="mt-2 border-l-2 px-2 py-1.5" style={{ borderColor: TONE.amber, background: "rgba(229,163,63,0.05)" }}>
            <div className="micro !text-[9.5px]">Data fidelity</div>
            <p className="mt-1 text-[10px] leading-relaxed text-[#c6b393]">
              Conjunction geometry is derived, not fetched. Do not use this deployment for operational decisions.
            </p>
          </div>
          <Link href="/orbits" className="btn mt-2.5 w-full !h-7 !text-[11px]">
            Inspect catalogue
          </Link>
        </Instrument>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-[10px] text-faint">{label}</span>
      <span className="num text-[10.5px] text-ink-2">{value}</span>
    </div>
  );
}

const FEEDS = [
  { name: "CelesTrak GP", kind: "TLE", cadence: "2 h", fields: "state vectors", state: "connected" },
  { name: "Space-Track 18 SDS", kind: "TLE + CDM", cadence: "8 h", fields: "conjunction data", state: "connected" },
  { name: "ESA DISCOS", kind: "characteristics", cadence: "daily", fields: "mass · size · material", state: "connected" },
  { name: "NASA ODPO", kind: "assessment", cadence: "daily", fields: "Pc screening", state: "connected" },
  { name: "LeoLabs radar", kind: "RCS + tracking", cadence: "6 h", fields: "cross-section · covariance", state: "connected" },
  { name: "Community optical", kind: "astrometry", cadence: "on demand", fields: "RA/Dec fixes", state: "listening" },
];
