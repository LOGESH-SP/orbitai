"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Countdown } from "@/components/ui/countdown";
import { Bar, Instrument, RiskFlag, TONE, fmtEnergy, fmtSci, fmtUtc, riskColor } from "@/components/ui/primitives";
import { IconArrowRight, IconManeuver, IconSearch } from "@/components/ui/icons";
import type { ConjunctionEvent, RiskLevel, TrackedObject } from "@/lib/orbit/types";

export type EnrichedEvent = ConjunctionEvent & { primary: TrackedObject; secondary: TrackedObject };

const LEVELS = ["all", "critical", "high", "medium", "low"] as const;
const STATUSES = ["all", "open", "watch", "mitigated"] as const;

export function ConjunctionExplorer({ events }: { events: EnrichedEvent[] }) {
  const [level, setLevel] = useState<(typeof LEVELS)[number]>("all");
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("all");
  const [sort, setSort] = useState<"risk" | "time">("risk");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(events[0]?.id ?? null);

  const counts = useMemo(() => {
    const c: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0 };
    for (const e of events) c[e.riskLevel] += 1;
    return c;
  }, [events]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = events.filter(
      (e) =>
        (level === "all" || e.riskLevel === level) &&
        (status === "all" || e.status === status) &&
        (!q || `${e.primary.name} ${e.secondary.name} ${e.id}`.toLowerCase().includes(q)),
    );
    return sort === "risk" ? list : [...list].sort((a, b) => a.tcaMs - b.tcaMs);
  }, [events, level, status, sort, query]);

  const selected = filtered.find((e) => e.id === selectedId) ?? filtered[0] ?? null;
  const safetyGate = selected ? selected.hardBodyKm * 40 : 0;

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_376px]">
      <Instrument
        idx="01"
        title="Screened conjunctions"
        meta={`${filtered.length} / ${events.length}`}
        flush
        action={
          <div className="seg">
            {(["risk", "time"] as const).map((s) => (
              <button key={s} data-on={sort === s} onClick={() => setSort(s)}>
                {s}
              </button>
            ))}
          </div>
        }
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-line px-2.5 py-2">
          <div className="flex flex-wrap gap-1">
            {LEVELS.map((l) => (
              <button key={l} className="chip !h-[22px] !text-[10.5px]" data-active={level === l} onClick={() => setLevel(l)}>
                {l === "all" ? "All levels" : l}
                {l !== "all" && <span className="num text-[9.5px] opacity-60">{counts[l]}</span>}
              </button>
            ))}
          </div>
          <span className="mx-1 hidden h-3.5 w-px bg-line sm:block" />
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as (typeof STATUSES)[number])}
            className="!h-[22px] !w-[104px] !border-0 !bg-transparent !px-1 !text-[10.5px] !uppercase !tracking-[0.06em] !text-muted"
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s === "all" ? "Any status" : s}
              </option>
            ))}
          </select>
          <div className="relative ml-auto min-w-[170px] flex-1 sm:max-w-[220px]">
            <IconSearch width={12} height={12} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by object"
              className="!h-[22px] !pl-6 !text-[10.5px]"
            />
          </div>
        </div>

        <div className="max-h-[calc(100vh-268px)] min-h-[320px] overflow-auto scroll-thin">
          <table className="data-table min-w-[680px]">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="w-[84px]">Risk</th>
                <th>Encounter</th>
                <th className="text-right">TCA</th>
                <th className="text-right">Miss</th>
                <th className="text-right">Pc</th>
                <th className="text-right">v-rel</th>
                <th className="w-[52px] text-right">Score</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => (
                <tr
                  key={e.id}
                  data-selected={selected?.id === e.id}
                  onClick={() => setSelectedId(e.id)}
                  onKeyDown={(ev) => {
                    if (ev.key === "Enter" || ev.key === " ") {
                      ev.preventDefault();
                      setSelectedId(e.id);
                    }
                  }}
                  tabIndex={0}
                >
                  <td>
                    <RiskFlag level={e.riskLevel} compact />
                  </td>
                  <td>
                    <div className="truncate text-[11.5px] text-ink-2">{e.primary.name}</div>
                    <div className="truncate text-[10px] text-faint">vs {e.secondary.name}</div>
                  </td>
                  <td className="text-right">
                    <Countdown targetMs={e.tcaMs} className="text-[10.5px] text-muted" />
                  </td>
                  <td className="num text-right text-[11px]">{(e.missKm * 1000).toFixed(0)} m</td>
                  <td className="num text-right text-[11px] text-ink">{fmtSci(e.pc)}</td>
                  <td className="num text-right text-[10.5px] text-muted">{e.relVelocityKms.toFixed(1)}</td>
                  <td className="num text-right text-[11px] text-muted">{(e.riskScore * 100).toFixed(0)}</td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="!py-10 text-center text-[11px] text-faint">
                    No conjunction matches the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center gap-3 border-t border-line px-2.5 py-1.5">
          <span className="micro !text-[9.5px]">Risk distribution</span>
          <div className="flex h-[3px] flex-1 overflow-hidden">
            {(["critical", "high", "medium", "low"] as RiskLevel[]).map((l) =>
              counts[l] > 0 ? (
                <div key={l} style={{ width: `${(counts[l] / events.length) * 100}%`, background: riskColor(l) }} />
              ) : null,
            )}
          </div>
          <span className="num text-[9.5px] text-faint">{events.length}</span>
        </div>
      </Instrument>

      {selected ? (
        <div className="flex min-w-0 flex-col gap-3">
          <Instrument
            idx="02"
            title="Event assessment"
            meta={selected.id}
            action={<RiskFlag level={selected.riskLevel} compact />}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-[13px] font-medium text-ink">{selected.primary.name}</div>
                <div className="truncate text-[11px] text-faint">× {selected.secondary.name}</div>
              </div>
              <Countdown targetMs={selected.tcaMs} signal className="shrink-0 text-[12px] text-ink-2" />
            </div>

            <div className="mt-3 grid grid-cols-2 gap-px border border-line bg-line">
              <Cell label="Collision probability" value={fmtSci(selected.pc)} tone={selected.riskLevel === "critical" ? "red" : "ink"} />
              <Cell label="Miss distance" value={`${(selected.missKm * 1000).toFixed(0)} m`} />
              <Cell label="Closing velocity" value={`${selected.relVelocityKms.toFixed(2)} km/s`} />
              <Cell label="Confidence" value={`${(selected.confidence * 100).toFixed(0)}%`} tone="cyan" />
            </div>

            <div className="mt-3">
              <div className="mb-2 flex items-baseline justify-between">
                <span className="micro !text-[9.5px]">Score attribution</span>
                <span className="num text-[9.5px] text-faint">score {(selected.riskScore * 100).toFixed(0)}/100</span>
              </div>
              <div className="space-y-2">
                {selected.factors.map((f) => (
                  <div key={f.key}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[10.5px] text-muted">{f.label}</span>
                      <span className="num shrink-0 text-[9.5px] text-faint">
                        {f.value} · {(f.contribution * 100).toFixed(0)}%
                      </span>
                    </div>
                    <Bar
                      value={f.contribution}
                      tone={riskToTone(selected.riskLevel)}
                      className="mt-1"
                      height={3}
                    />
                  </div>
                ))}
              </div>
            </div>

            <p className="mt-3 border-t border-line pt-2 text-[10.5px] leading-relaxed text-muted">
              {selected.explanation}
            </p>

            <div className="mt-3 flex gap-2">
              <Link href={`/conjunctions/${selected.id}`} className="btn btn-primary flex-1 !h-7 !text-[11px]">
                Full analysis <IconArrowRight width={11} height={11} />
              </Link>
              <Link href={`/maneuvers?event=${selected.id}`} className="btn !h-7 !text-[11px]">
                <IconManeuver width={12} height={12} /> Plan
              </Link>
            </div>
          </Instrument>

          <Instrument idx="03" title="Encounter data" flush className="shrink-0">
            <div className="divide-hair">
              <DataRow label="Status" value={selected.status.toUpperCase()} />
              <DataRow label="TCA (UTC)" value={fmtUtc(selected.tcaMs)} />
              <DataRow label="Hard-body radius" value={`${(selected.hardBodyKm * 1000).toFixed(1)} m`} />
              <DataRow label="Safety gate (40×)" value={`${(safetyGate * 1000).toFixed(0)} m`} />
              <DataRow label="1σ combined" value={`${selected.missSigmaKm.toFixed(3)} km`} />
              <DataRow label="Kinetic energy" value={fmtEnergy(selected.kineticEnergyJ)} />
              <DataRow label="Pc interval" value={`${fmtSci(selected.pcLow)} – ${fmtSci(selected.pcHigh)}`} />
            </div>
          </Instrument>
        </div>
      ) : (
        <Instrument idx="02" title="Event assessment" className="h-fit">
          <p className="py-6 text-center text-[11px] text-faint">Select an event to inspect its assessment.</p>
        </Instrument>
      )}
    </div>
  );
}

function Cell({ label, value, tone = "ink" }: { label: string; value: string; tone?: keyof typeof TONE }) {
  return (
    <div className="bg-surface px-2.5 py-2">
      <div className="micro !text-[9.5px]">{label}</div>
      <div className="num mt-1 text-[14px]" style={{ color: TONE[tone] }}>
        {value}
      </div>
    </div>
  );
}

function DataRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-3 py-[6px]">
      <span className="shrink-0 text-[10.5px] text-faint">{label}</span>
      <span className="num truncate text-right text-[10.5px] text-ink-2">{value}</span>
    </div>
  );
}

function riskToTone(level: RiskLevel): keyof typeof TONE {
  return level === "critical" ? "red" : level === "high" ? "amber" : level === "medium" ? "cyan" : "muted";
}
