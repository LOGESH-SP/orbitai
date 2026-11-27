import Link from "next/link";
import { PageHeader, HeaderStat } from "@/components/shell/page-header";
import { OrbitGlobe, type GlobeObject } from "@/components/globe/orbit-globe";
import { Countdown } from "@/components/ui/countdown";
import {
  Bar,
  Instrument,
  MetricStrip,
  RiskFlag,
  TONE,
  fmtSci,
  fmtUtc,
} from "@/components/ui/primitives";
import { IconArrowRight } from "@/components/ui/icons";
import { catalogEpoch } from "@/lib/db/client";
import { catalogStats, listConjunctions, listObjects, riskByObject, riskTimeline } from "@/lib/db/repo";

export const dynamic = "force-dynamic";

const CHAIN = [
  { code: "01", name: "Ingest", detail: "6 federated feeds · normalise" },
  { code: "02", name: "Propagate", detail: "J2 secular mean elements" },
  { code: "03", name: "Screen", detail: "96 h pair sweep · 20 s step" },
  { code: "04", name: "Score", detail: "Pc, closing velocity, energy" },
  { code: "05", name: "Explain", detail: "per-event factor attribution" },
  { code: "06", name: "Plan", detail: "impulsive burn trade study" },
];

export default function MissionOverview() {
  const stats = catalogStats();
  const events = listConjunctions({ limit: 40 });
  const objects = listObjects();
  const risk = riskByObject();
  const timeline = riskTimeline();
  const epoch = catalogEpoch();

  const globeObjects: GlobeObject[] = objects.map((o) => ({
    id: o.id,
    name: o.name,
    kind: o.kind,
    elements: o.elements,
    risk: risk[o.id] ?? "low",
    altitudeKm: (o.perigeeKm + o.apogeeKm) / 2,
  }));

  const objMap = new Map(objects.map((o) => [o.id, o]));
  const maxPc = events.reduce((m, e) => Math.max(m, e.pc), 0);
  const peak = events.find((e) => e.pc === maxPc);
  const avgConfidence = events.length ? events.reduce((s, e) => s + e.confidence, 0) / events.length : 0;
  const pairs = (stats.objects * (stats.objects - 1)) / 2;
  const timelineMax = Math.max(1, ...timeline.map((t) => t.high + t.medium + t.low));
  const watch = events.slice(0, 5);
  const now = Date.now();
  const catalogAgeMin = Math.max(0, Math.round((now - epoch) / 60000));

  return (
    <>
      <PageHeader
        code="01 / MISSION"
        title="Orbital conjunction overview"
        subtitle="Tracked catalogue, current close approaches and the screening chain behind each call"
        right={
          <>
            <HeaderStat label="Epoch" value={fmtUtc(epoch)} />
            <HeaderStat label="Horizon" value="96 h" />
            <HeaderStat label="Model" value="J2 secular" />
          </>
        }
      />

      <div className="p-3 md:p-4">
        <MetricStrip
          items={[
            {
              label: "Catalogued objects",
              value: stats.objects,
              note: `${stats.satellites} assets · ${stats.debris} debris`,
              tone: "ink",
            },
            {
              label: "Active threats",
              value: String(stats.alerts).padStart(2, "0"),
              note: `critical + high of ${stats.conjunctions}`,
              tone: stats.alerts > 0 ? "amber" : "green",
            },
            {
              label: "Peak collision probability",
              value: fmtSci(maxPc),
              note: peak ? `TCA ${fmtUtc(peak.tcaMs).slice(5)}` : "no events",
              tone: "red",
            },
            {
              label: "Mean confidence",
              value: `${(avgConfidence * 100).toFixed(0)}%`,
              note: "miss distance vs combined covariance",
              tone: "cyan",
            },
            {
              label: "Pair sweeps / pass",
              value: pairs.toLocaleString("en-US"),
              note: "altitude-band filtered",
              tone: "muted",
            },
          ]}
        />

        <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1fr)_352px]">
          <Instrument
            idx="01"
            title="Orbital situation"
            meta={`${globeObjects.length} objects · inertial frame`}
            flush
            ticks
            action={
              <Link href="/orbits" className="btn btn-xs">
                Full map <IconArrowRight width={11} height={11} />
              </Link>
            }
          >
            <OrbitGlobe objects={globeObjects} height={470} />
          </Instrument>

          <div className="flex min-w-0 flex-col gap-3">
            <Instrument
              idx="02"
              title="Watch list"
              meta={`${events.length} screened`}
              flush
              className="min-h-0"
              action={
                <Link href="/conjunctions" className="btn btn-xs">
                  All
                </Link>
              }
            >
              <div className="max-h-[286px] overflow-y-auto scroll-thin">
                {watch.map((e) => {
                  const p = objMap.get(e.primaryId);
                  const s = objMap.get(e.secondaryId);
                  return (
                    <Link
                      key={e.id}
                      href={`/conjunctions/${e.id}`}
                      className="group flex items-center gap-2.5 border-b border-line/60 px-3 py-2 last:border-0 hover:bg-white/[0.03]"
                    >
                      <span className="h-8 w-[2px] shrink-0" style={{ background: TONE[riskTone(e.riskLevel)] }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[11.5px] text-ink-2 group-hover:text-ink">
                          {p?.name ?? e.primaryId}
                        </span>
                        <span className="block truncate text-[10px] text-faint">vs {s?.name ?? e.secondaryId}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="num block text-[11px] text-ink">{fmtSci(e.pc)}</span>
                        <Countdown targetMs={e.tcaMs} signal className="text-[9.5px] text-faint" />
                      </span>
                    </Link>
                  );
                })}
              </div>
            </Instrument>

            <Instrument idx="03" title="Event load" meta="6 h buckets" className="shrink-0">
              <div className="flex h-[112px] items-end gap-[3px]">
                {timeline.map((b) => {
                  const total = b.high + b.medium + b.low;
                  return (
                    <div key={b.hour} className="group flex h-full flex-1 flex-col justify-end" title={`+${b.hour}h · ${total} events`}>
                      <div className="mb-1 hidden text-center text-[8.5px] text-muted group-hover:block">{total}</div>
                      <div className="flex w-full flex-col justify-end gap-[1px]">
                        {b.high > 0 && (
                          <div style={{ height: (b.high / timelineMax) * 84, background: TONE.amber }} />
                        )}
                        {b.medium > 0 && (
                          <div style={{ height: (b.medium / timelineMax) * 84, background: TONE.cyan, opacity: 0.8 }} />
                        )}
                        {b.low > 0 && (
                          <div style={{ height: (b.low / timelineMax) * 84, background: "#3a4753" }} />
                        )}
                        {total === 0 && <div style={{ height: 1, background: "#222b34" }} />}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-1.5 flex justify-between border-t border-line pt-1.5">
                <span className="micro !text-[9.5px]">+0 h</span>
                <span className="micro !text-[9.5px]">+48 h</span>
                <span className="micro !text-[9.5px]">+96 h</span>
              </div>
            </Instrument>
          </div>
        </div>

        <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1fr)_352px]">
          <Instrument
            idx="04"
            title="Conjunction queue"
            meta="ranked by dynamic risk score"
            flush
            action={<span className="micro !text-[9.5px]">{events.length} events</span>}
          >
            <div className="overflow-x-auto scroll-thin">
              <div className="min-w-[720px]">
                <div className="grid grid-cols-[86px_minmax(0,1.5fr)_minmax(0,1.2fr)_96px_78px_88px_64px_34px] items-center gap-2 border-b border-line bg-black/20 px-3 py-1.5">
                  {["Risk", "Asset", "Secondary", "TCA (UTC)", "Miss", "Pc", "v-rel", ""].map((h, i) => (
                    <span
                      key={h + i}
                      className={`micro !text-[9.5px] !tracking-[0.12em] ${i >= 3 && i <= 5 ? "text-right" : ""}`}
                    >
                      {h}
                    </span>
                  ))}
                </div>
                {events.slice(0, 9).map((e) => {
                  const p = objMap.get(e.primaryId);
                  const s = objMap.get(e.secondaryId);
                  return (
                    <Link
                      key={e.id}
                      href={`/conjunctions/${e.id}`}
                      className="grid grid-cols-[86px_minmax(0,1.5fr)_minmax(0,1.2fr)_96px_78px_88px_64px_34px] items-center gap-2 border-b border-line/60 px-3 py-[7px] hover:bg-white/[0.03]"
                    >
                      <RiskFlag level={e.riskLevel} compact />
                      <span className="truncate text-[11.5px] text-ink-2">{p?.name}</span>
                      <span className="truncate text-[11px] text-faint">{s?.name}</span>
                      <span className="num text-right text-[10.5px] text-muted">
                        {new Date(e.tcaMs).toISOString().slice(5, 16).replace("T", " ")}
                      </span>
                      <span className="num text-right text-[11px] text-ink-2">
                        {(e.missKm * 1000).toFixed(0)} m
                      </span>
                      <span className="num text-right text-[11px] text-ink">{fmtSci(e.pc)}</span>
                      <span className="num text-right text-[10.5px] text-muted">
                        {e.relVelocityKms.toFixed(1)}
                      </span>
                      <span className="num flex items-center justify-end gap-1 text-[11px] text-muted">
                        {(e.riskScore * 100).toFixed(0)}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4 border-t border-line px-3 py-1.5">
              <span className="micro !text-[9.5px]">Event load</span>
              <span className="flex items-center gap-1.5 text-[9.5px] text-faint">
                <span className="h-1.5 w-1.5" style={{ background: TONE.amber }} /> high
              </span>
              <span className="flex items-center gap-1.5 text-[9.5px] text-faint">
                <span className="h-1.5 w-1.5" style={{ background: TONE.cyan }} /> medium
              </span>
              <span className="flex items-center gap-1.5 text-[9.5px] text-faint">
                <span className="h-1.5 w-1.5" style={{ background: "#3a4753" }} /> low
              </span>
              <span className="ml-auto text-[9.5px] text-faint">time to closest approach</span>
            </div>
          </Instrument>

          <div className="flex min-w-0 flex-col gap-3">
            <Instrument idx="05" title="Assessment chain" meta="per request" flush>
              {CHAIN.map((step) => (
                <div key={step.code} className="flex items-center gap-2.5 border-b border-line/60 px-3 py-[7px] last:border-0">
                  <span className="num w-4 text-[9.5px] text-[#6b7783]">{step.code}</span>
                  <span className="num text-[9.5px] text-green">●</span>
                  <span className="w-[76px] shrink-0 text-[11px] font-medium text-ink-2">{step.name}</span>
                  <span className="truncate text-[10px] text-faint">{step.detail}</span>
                </div>
              ))}
            </Instrument>

            <Instrument idx="06" title="Model note" className="flex-1">
              <div className="space-y-2 text-[10.5px] leading-relaxed text-muted">
                <p>
                  Pc uses a two-dimensional isotropic covariance at TCA; intervals come from Monte Carlo sampling of the
                  position covariance, not a normal approximation.
                </p>
                <p>
                  Positions are integrated from J2 secular mean elements. Accuracy is sub-kilometre across the 96 h
                  screening arc — a cue for action, not a certified COLA.
                </p>
                <div className="flex items-center gap-2 border-t border-line pt-2">
                  <span className="micro !text-[9.5px]">Catalog age</span>
                  <Bar value={Math.min(1, catalogAgeMin / 720)} tone="green" className="flex-1" />
                  <span className="num text-[9.5px] text-faint">{catalogAgeMin} m</span>
                </div>
              </div>
            </Instrument>
          </div>
        </div>

        <p className="mt-3 text-[10px] leading-relaxed text-[#6b7783]">
          OrbitAI is a research screening platform operating on a synthesized catalogue with physically consistent
          orbits. Every propagation, probability and maneuver shown is computed from that state — no canned results.
        </p>
      </div>
    </>
  );
}

function riskTone(level: "low" | "medium" | "high" | "critical") {
  return level === "critical" ? "red" : level === "high" ? "amber" : level === "medium" ? "cyan" : "muted";
}
