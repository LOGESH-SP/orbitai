"use client";

import { useState } from "react";
import { Bar, Instrument, TONE, fmtSci } from "@/components/ui/primitives";
import { IconFlask } from "@/components/ui/icons";

interface Option {
  id: string;
  name: string;
  kind: string;
}

interface SimResponse {
  baseline: { missKm: number; relVelocityKms: number; pc: number; tca: string; kineticEnergyJ: number };
  after: { missKm: number; relVelocityKms: number; pc: number; tca: string };
  monteCarlo: {
    samples: number;
    pc: number;
    pcLow: number;
    pcHigh: number;
    missP05Km: number;
    missP50Km: number;
    missP95Km: number;
    hits: number;
  };
  burnApplied: { deltaVMps: number; direction: string; burnLeadMinutes: number; burnAt: string } | null;
  hardBodyKm: number;
  sigmaKm: number;
  alternatives: { label: string; postMissKm: number; postPc: number; fuelKg: number }[];
}

const DIRECTIONS = ["along-track", "radial", "cross-track"] as const;

export function ScenarioLab({
  assets,
  threats,
  defaultPrimaryId,
  defaultSecondaryId,
}: {
  assets: Option[];
  threats: Option[];
  defaultPrimaryId?: string;
  defaultSecondaryId?: string;
}) {
  const [primaryId, setPrimaryId] = useState(defaultPrimaryId ?? assets[0]?.id ?? "");
  const [secondaryId, setSecondaryId] = useState(defaultSecondaryId ?? threats[0]?.id ?? "");
  const [deltaV, setDeltaV] = useState(0.2);
  const [direction, setDirection] = useState<(typeof DIRECTIONS)[number]>("along-track");
  const [leadHours, setLeadHours] = useState(6);
  const [result, setResult] = useState<SimResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/simulate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          primaryId,
          secondaryId,
          deltaVMps: deltaV,
          direction,
          sign: 1,
          burnLeadMinutes: leadHours * 60,
        }),
      });
      if (!res.ok) throw new Error("Simulation failed");
      setResult((await res.json()) as SimResponse);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Simulation failed");
    } finally {
      setLoading(false);
    }
  };

  const reduction = result && result.baseline.pc > 0 ? Math.max(0, 1 - result.after.pc / result.baseline.pc) : 0;
  const gateKm = result ? result.hardBodyKm * 40 : 0;
  const cleared = result ? result.after.missKm >= gateKm : false;

  return (
    <div className="grid gap-3 xl:grid-cols-[316px_minmax(0,1fr)]">
      <Instrument idx="01" title="Scenario definition" meta="pair + impulse" className="h-fit">
        <div className="space-y-2.5">
          <div>
            <div className="micro mb-1 !text-[9.5px]">Asset under test</div>
            <select value={primaryId} onChange={(e) => setPrimaryId(e.target.value)} className="!h-7 !text-[11px]">
              {assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="micro mb-1 !text-[9.5px]">Threat object</div>
            <select value={secondaryId} onChange={(e) => setSecondaryId(e.target.value)} className="!h-7 !text-[11px]">
              {threats.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="micro mb-1 !text-[9.5px]">Burn direction</div>
            <div className="seg grid w-full grid-cols-3">
              {DIRECTIONS.map((d) => (
                <button key={d} data-on={direction === d} onClick={() => setDirection(d)} className="!px-1 !text-[9.5px]">
                  {d === "along-track" ? "Along" : d === "cross-track" ? "Cross" : "Radial"}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[9.5px] leading-relaxed text-[#6b7783]">
              {direction === "along-track"
                ? "Changes orbital period — the standard phasing maneuver."
                : direction === "cross-track"
                  ? "Rotates the orbit plane; expensive but geometry-independent."
                  : "Changes eccentricity and argument of perigee."}
            </p>
          </div>

          <div>
            <div className="flex items-baseline justify-between">
              <span className="micro !text-[9.5px]">Δv magnitude</span>
              <span className="num text-[11px] text-cyan">{deltaV.toFixed(2)} m/s</span>
            </div>
            <input
              type="range"
              min={0}
              max={3}
              step={0.01}
              value={deltaV}
              onChange={(e) => setDeltaV(Number(e.target.value))}
              className="mt-1 w-full"
            />
          </div>

          <div>
            <div className="flex items-baseline justify-between">
              <span className="micro !text-[9.5px]">Burn lead time</span>
              <span className="num text-[11px] text-cyan">{leadHours.toFixed(0)} h before TCA</span>
            </div>
            <input
              type="range"
              min={1}
              max={48}
              step={1}
              value={leadHours}
              onChange={(e) => setLeadHours(Number(e.target.value))}
              className="mt-1 w-full"
            />
          </div>

          <button
            className="btn btn-primary w-full !h-8 !text-[11.5px]"
            onClick={run}
            disabled={loading || !primaryId || !secondaryId}
          >
            {loading ? "Propagating…" : "Run simulation"}
          </button>

          {error && (
            <p className="border-l-2 pl-2 text-[10.5px]" style={{ borderColor: TONE.red, color: "#f0a9a2" }}>
              {error}
            </p>
          )}

          <p className="border-t border-line pt-2 text-[9.5px] leading-relaxed text-[#6b7783]">
            Engine finds the natural closest approach over 48 h, applies the impulse to the asset&apos;s osculating state,
            re-screens the encounter and resamples the covariance — 800 Monte Carlo draws.
          </p>
        </div>
      </Instrument>

      <Instrument
        idx="02"
        title="Outcome"
        meta={result ? `TCA ${result.after.tca.slice(11, 19)}Z` : "no run"}
        action={
          result?.burnApplied ? (
            <span className="mono border px-1.5 text-[8.5px] uppercase tracking-[0.1em]" style={{ color: TONE.cyan, borderColor: "rgba(70,217,230,0.4)", height: 18, lineHeight: "16px" }}>
              burn applied
            </span>
          ) : undefined
        }
      >
        {!result ? (
          <div className="flex min-h-[388px] flex-col items-center justify-center gap-2 border border-dashed border-line px-6 text-center">
            <IconFlask width={22} height={22} className="text-[#3a4753]" />
            <div className="text-[12.5px] text-ink-2">No simulation yet</div>
            <p className="max-w-[52ch] text-[11px] leading-relaxed text-faint">
              Select an asset and a threat object, set a burn, and the engine will propagate the encounter before and
              after the impulse. You get the realised miss, collision probability, Monte Carlo interval and the
              clearance gate verdict.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-px border border-line bg-line lg:grid-cols-4">
              <Compare
                label="Miss distance"
                before={`${(result.baseline.missKm * 1000).toFixed(0)} m`}
                after={`${(result.after.missKm * 1000).toFixed(0)} m`}
                good={result.after.missKm > result.baseline.missKm}
              />
              <Compare
                label="Collision probability"
                before={fmtSci(result.baseline.pc)}
                after={fmtSci(result.after.pc)}
                good={result.after.pc < result.baseline.pc}
              />
              <Compare
                label="Closing velocity"
                before={`${result.baseline.relVelocityKms.toFixed(2)} km/s`}
                after={`${result.after.relVelocityKms.toFixed(2)} km/s`}
              />
              <Compare
                label="Combined σ"
                before={`${(result.hardBodyKm * 1000).toFixed(1)} m hb`}
                after={`${(result.sigmaKm * 1000).toFixed(0)} m`}
              />
            </div>

            <div className="border border-line">
              <div
                className="flex flex-wrap items-baseline justify-between gap-2 border-b px-3 py-2"
                style={{
                  borderColor: cleared ? "rgba(88,192,141,0.28)" : "rgba(229,163,63,0.28)",
                  background: cleared ? "rgba(88,192,141,0.05)" : "rgba(229,163,63,0.05)",
                }}
              >
                <span className="text-[12px]" style={{ color: cleared ? "#a5e0c2" : "#f0c98d" }}>
                  {cleared ? "Encounter cleared" : "Still inside the safety gate"}
                  <span className="ml-2 text-[10.5px] text-muted">
                    {reduction > 0 ? `Pc reduced ${(reduction * 100).toFixed(1)}%` : "no probability reduction"}
                  </span>
                </span>
                <span className="num text-[10px] text-faint">
                  clearance {(result.after.missKm * 1000).toFixed(0)} m · gate {(gateKm * 1000).toFixed(0)} m
                </span>
              </div>
              <div className="px-3 py-2">
                <Bar
                  value={result.after.missKm / Math.max(gateKm, 1e-6)}
                  tone={cleared ? "green" : "amber"}
                  height={4}
                />
                <div className="mt-1.5 flex justify-between text-[9.5px] text-faint">
                  <span>0</span>
                  <span>{((result.after.missKm / Math.max(gateKm, 1e-6)) * 100).toFixed(0)}% of gate</span>
                  <span>40× hard-body</span>
                </div>
              </div>
            </div>

            {result.burnApplied && (
              <div>
                <div className="mb-1 flex items-baseline justify-between">
                  <span className="micro !text-[9.5px]">Burn profile</span>
                  <span className="num text-[9.5px] text-faint">
                    {result.burnApplied.deltaVMps.toFixed(2)} m/s {result.burnApplied.direction} ·{" "}
                    {new Date(result.burnApplied.burnAt).toISOString().slice(11, 19)}Z
                  </span>
                </div>
                <BurnTimeline
                  burnLeadMinutes={result.burnApplied.burnLeadMinutes}
                  burnAt={result.burnApplied.burnAt}
                  tca={result.after.tca}
                />
              </div>
            )}

            <div>
              <div className="mb-1 flex items-baseline justify-between">
                <span className="micro !text-[9.5px]">Dispersion after burn</span>
                <span className="micro !text-[9.5px]">800 samples</span>
              </div>
              <div className="grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-4">
                {[
                  ["P05 miss", `${(result.monteCarlo.missP05Km * 1000).toFixed(0)} m`],
                  ["Median", `${(result.monteCarlo.missP50Km * 1000).toFixed(0)} m`],
                  ["P95 miss", `${(result.monteCarlo.missP95Km * 1000).toFixed(0)} m`],
                  ["Pc interval", `${fmtSci(result.monteCarlo.pcLow)}–${fmtSci(result.monteCarlo.pcHigh)}`],
                ].map(([l, v]) => (
                  <div key={l} className="bg-surface px-2.5 py-1.5">
                    <div className="micro !text-[9.5px]">{l}</div>
                    <div className="num mt-0.5 text-[11px] text-ink-2">{v}</div>
                  </div>
                ))}
              </div>
              <p className="mt-1 text-[9.5px] text-faint">
                {result.monteCarlo.samples} propagated samples · {result.monteCarlo.hits} inside the hard body
              </p>
            </div>

            {result.alternatives.length > 0 && (
              <div>
                <div className="mb-1 flex items-baseline justify-between">
                  <span className="micro !text-[9.5px]">Alternative strategies</span>
                  <span className="micro !text-[9.5px]">clearance · Pc · fuel</span>
                </div>
                <div className="border border-line">
                  {result.alternatives.map((a) => (
                    <div
                      key={a.label}
                      className="grid grid-cols-[minmax(0,1fr)_78px_86px_64px] items-center gap-2 border-b border-line/70 px-2.5 py-1.5 last:border-0"
                    >
                      <span className="truncate text-[10.5px] text-ink-2">{a.label}</span>
                      <span className="num text-right text-[10px] text-ink-2">{(a.postMissKm * 1000).toFixed(0)} m</span>
                      <span className="num text-right text-[10px] text-muted">{fmtSci(a.postPc)}</span>
                      <span className="num text-right text-[10px] text-faint">{a.fuelKg.toFixed(3)} kg</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Instrument>
    </div>
  );
}

function Compare({ label, before, after, good }: { label: string; before: string; after: string; good?: boolean }) {
  return (
    <div className="bg-surface px-2.5 py-2">
      <div className="micro !text-[9.5px]">{label}</div>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span className="num text-[10px] text-[#6b7783] line-through">{before}</span>
        <span className="text-[9.5px] text-[#3a4753]">→</span>
        <span className="num text-[12.5px]" style={{ color: good === undefined ? TONE.ink : good ? TONE.green : TONE.amber }}>
          {after}
        </span>
      </div>
    </div>
  );
}

function BurnTimeline({ burnLeadMinutes, burnAt, tca }: { burnLeadMinutes: number; burnAt: string; tca: string }) {
  const w = 520;
  const h = 66;
  const pad = 22;
  const lead = Math.max(1, burnLeadMinutes);
  const burnX = pad;
  const tcaX = w - pad;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ display: "block" }} role="img" aria-label="Burn timeline">
      <line x1={pad} y1={44} x2={w - pad} y2={44} stroke="var(--color-line-2)" strokeWidth={1} />
      <line x1={tcaX} y1={30} x2={tcaX} y2={58} stroke={TONE.red} strokeWidth={1} />
      <text x={tcaX} y={24} fontSize={7.5} fill={TONE.red} textAnchor="middle" fontFamily="var(--font-mono)">
        TCA
      </text>
      <text x={tcaX} y={h - 4} fontSize={7} fill="#77838f" textAnchor="middle" fontFamily="var(--font-mono)">
        {new Date(tca).toISOString().slice(11, 19)}Z
      </text>

      <line x1={burnX} y1={30} x2={burnX} y2={58} stroke={TONE.cyan} strokeWidth={1} />
      <circle cx={burnX} cy={44} r={3} fill={TONE.cyan} />
      <text x={burnX} y={24} fontSize={7.5} fill={TONE.cyan} textAnchor="start" fontFamily="var(--font-mono)">
        BURN
      </text>
      <text x={burnX} y={h - 4} fontSize={7} fill="#77838f" textAnchor="start" fontFamily="var(--font-mono)">
        {new Date(burnAt).toISOString().slice(11, 19)}Z
      </text>

      {[0.33, 0.66].map((f) => (
        <line key={f} x1={pad + (w - pad * 2) * f} y1={41} x2={pad + (w - pad * 2) * f} y2={47} stroke="#2b3742" />
      ))}
      <text x={(burnX + tcaX) / 2} y={38} fontSize={7} fill="#77838f" textAnchor="middle" fontFamily="var(--font-mono)">
        {lead >= 120 ? `${(lead / 60).toFixed(1)} h lead` : `${Math.round(lead)} min lead`}
      </text>
    </svg>
  );
}
