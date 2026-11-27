"use client";

import { useState } from "react";
import { Bar, Instrument, TONE, fmtSci } from "@/components/ui/primitives";
import { TradeSpace } from "@/components/charts/trade-space";
import type { ManeuverOption } from "@/lib/orbit/types";

interface PlanResponse {
  baseline: { missKm: number; pc: number };
  evaluated: number;
  options: ManeuverOption[];
}

export function ManeuverWorkbench({
  conjunctionId,
  initialOptions = [],
  hardBodyKm = 0.01,
  idx,
}: {
  conjunctionId: string;
  initialOptions?: ManeuverOption[];
  hardBodyKm?: number;
  idx?: string;
}) {
  const [maxDV, setMaxDV] = useState(1.5);
  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState<PlanResponse | null>(null);
  const [options, setOptions] = useState<ManeuverOption[]>(initialOptions);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialOptions.find((o) => o.recommended)?.id ?? initialOptions[0]?.id ?? null,
  );
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/maneuvers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ conjunctionId, maxDeltaVMps: maxDV }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "planning failed");
      const data = (await res.json()) as PlanResponse;
      setPlan(data);
      setOptions(data.options);
      setSelectedId(data.options.find((o) => o.recommended)?.id ?? data.options[0]?.id ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "planning failed");
    } finally {
      setLoading(false);
    }
  };

  const recommended = options.find((o) => o.recommended);
  const safetyGate = hardBodyKm * 40;
  const selected = options.find((o) => o.id === selectedId) ?? recommended ?? options[0] ?? null;

  return (
    <Instrument
      idx={idx}
      title="Maneuver workbench"
      meta={options.length ? `${options.length} candidates` : "not computed"}
      action={
        <div className="flex items-center gap-2">
          <span className="micro hidden !text-[9.5px] sm:inline">Δv budget</span>
          <input
            type="range"
            min={0.2}
            max={5}
            step={0.1}
            value={maxDV}
            onChange={(e) => setMaxDV(Number(e.target.value))}
            className="w-[86px]"
            aria-label="Delta-v budget"
          />
          <span className="num w-[52px] text-[10.5px] text-ink-2">{maxDV.toFixed(1)} m/s</span>
          <button className="btn btn-primary !h-7 !text-[11px]" onClick={run} disabled={loading}>
            {loading ? "Propagating…" : options.length ? "Recompute" : "Compute plan"}
          </button>
        </div>
      }
    >
      {plan && (
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 border border-line bg-black/20 px-2.5 py-1.5 text-[10.5px] text-muted">
          <span>
            Baseline miss <span className="num text-ink">{(plan.baseline.missKm * 1000).toFixed(0)} m</span>
          </span>
          <span>
            Baseline Pc <span className="num" style={{ color: TONE.red }}>{fmtSci(plan.baseline.pc)}</span>
          </span>
          <span>
            Candidates evaluated <span className="num text-ink">{plan.evaluated}</span>
          </span>
          <span className="ml-auto text-[9.5px] text-faint">each burn re-propagates the encounter</span>
        </div>
      )}

      {error && (
        <div className="mb-2 border-l-2 px-2 py-1 text-[10.5px]" style={{ borderColor: TONE.red, color: "#f0a9a2" }}>
          {error}
        </div>
      )}

      {options.length === 0 ? (
        <div className="flex flex-col items-center gap-2 border border-dashed border-line px-6 py-10 text-center">
          <div className="micro">No plan on file</div>
          <p className="max-w-[62ch] text-[11px] leading-relaxed text-faint">
            The optimizer applies along-track, radial and cross-track impulses to the asset&apos;s osculating state at
            multiple lead times, re-propagates each encounter and ranks them by clearance per unit propellant. Set a Δv
            budget and compute the plan.
          </p>
          <button className="btn btn-primary mt-1 !h-7 !text-[11px]" onClick={run} disabled={loading}>
            {loading ? "Propagating…" : "Compute maneuver plan"}
          </button>
        </div>
      ) : (
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_390px]">
          <div className="min-w-0">
            <div className="flex items-center justify-between">
              <span className="micro !text-[9.5px]">Clearance vs Δv</span>
              <span className="flex items-center gap-3 text-[9.5px] text-faint">
                <span className="flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full border border-green" /> above gate
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full border border-amber" /> below gate
                </span>
              </span>
            </div>
            <div className="mt-1 border border-line bg-black/25 p-1">
              <TradeSpace options={options} gateKm={safetyGate} highlightId={selected?.id} width={520} height={224} />
            </div>

            {selected && (
              <div className="mt-2 border border-line">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-black/20 px-2.5 py-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium text-ink-2">{selected.label}</span>
                    {selected.recommended && (
                      <span className="mono border px-1 text-[8.5px] uppercase tracking-[0.1em]" style={{ color: TONE.cyan, borderColor: "rgba(70,217,230,0.4)" }}>
                        recommended
                      </span>
                    )}
                    {!selected.feasible && (
                      <span className="mono border px-1 text-[8.5px] uppercase tracking-[0.1em]" style={{ color: TONE.amber, borderColor: "rgba(229,163,63,0.4)" }}>
                        below gate
                      </span>
                    )}
                  </div>
                  <span className="num text-[9.5px] text-faint">
                    burn T−{selected.burnLeadMinutes >= 120 ? `${(selected.burnLeadMinutes / 60).toFixed(1)} h` : `${Math.round(selected.burnLeadMinutes)} min`}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-4">
                  {[
                    ["Δv", `${selected.deltaVMps.toFixed(2)} m/s`],
                    ["Post miss", `${(selected.postMissKm * 1000).toFixed(0)} m`],
                    ["Post Pc", fmtSci(selected.postPc)],
                    ["Propellant", `${selected.fuelKg.toFixed(3)} kg`],
                  ].map(([l, v]) => (
                    <div key={l} className="bg-surface px-2.5 py-1.5">
                      <div className="micro !text-[9.5px]">{l}</div>
                      <div className="num mt-0.5 text-[11px] text-ink-2">{v}</div>
                    </div>
                  ))}
                </div>
                <div className="px-2.5 py-2">
                  <div className="flex items-center justify-between text-[9.5px] text-faint">
                    <span>clearance vs 40× hard-body gate</span>
                    <span className="num">{((selected.postMissKm / Math.max(safetyGate, 1e-6)) * 100).toFixed(0)}%</span>
                  </div>
                  <Bar
                    value={selected.postMissKm / Math.max(safetyGate, 1e-6)}
                    tone={selected.postMissKm >= safetyGate ? "green" : "amber"}
                    className="mt-1"
                    height={3}
                  />
                  <p className="mt-1.5 text-[10px] leading-relaxed text-muted">{selected.rationale}</p>
                </div>
              </div>
            )}
          </div>

          <div className="min-w-0">
            <div className="flex items-center justify-between">
              <span className="micro !text-[9.5px]">Candidate set</span>
              <span className="micro !text-[9.5px]">Δv · miss · Pc</span>
            </div>
            <div className="mt-1 max-h-[262px] overflow-y-auto border border-line scroll-thin">
              {options.map((o) => {
                const active = selected?.id === o.id;
                return (
                  <button
                    key={o.id}
                    onClick={() => setSelectedId(o.id)}
                    className="grid w-full grid-cols-[minmax(0,1fr)_54px_62px_74px] items-center gap-1.5 border-b border-line/70 px-2 py-1.5 text-left last:border-0 hover:bg-white/[0.035]"
                    style={{
                      background: active ? "rgba(70,217,230,0.07)" : undefined,
                      boxShadow: active ? "inset 2px 0 0 var(--color-cyan)" : undefined,
                    }}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[10.5px] text-ink-2">{o.label}</span>
                      <span className="num block text-[8.5px] text-faint">
                        T−{o.burnLeadMinutes >= 120 ? `${(o.burnLeadMinutes / 60).toFixed(1)}h` : `${Math.round(o.burnLeadMinutes)}m`}
                        {o.recommended ? " · rec" : ""}
                      </span>
                    </span>
                    <span className="num text-right text-[10px] text-muted">{o.deltaVMps.toFixed(2)}</span>
                    <span className="num text-right text-[10px]" style={{ color: o.postMissKm >= safetyGate ? TONE.green : TONE.amber }}>
                      {(o.postMissKm * 1000).toFixed(0)}
                    </span>
                    <span className="num text-right text-[10px] text-muted">{fmtSci(o.postPc)}</span>
                  </button>
                );
              })}
            </div>

            {recommended && (
              <div className="mt-2 border-l-2 bg-black/25 px-2.5 py-2" style={{ borderColor: TONE.cyan }}>
                <div className="micro !text-[9.5px]">Operator recommendation</div>
                <p className="mt-1 text-[10px] leading-relaxed text-ink-2">{recommended.rationale}</p>
              </div>
            )}
            <p className="mt-2 text-[9.5px] leading-relaxed text-[#6b7783]">
              Feasibility against the 40× hard-body gate ({(safetyGate * 1000).toFixed(0)} m). Propellant from the rocket
              equation at Isp 300 s. Below-gate options are retained, not hidden.
            </p>
          </div>
        </div>
      )}
    </Instrument>
  );
}
