import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { Countdown } from "@/components/ui/countdown";
import {
  Bar,
  Field,
  Instrument,
  MetricStrip,
  RiskFlag,
  TONE,
  fmtEnergy,
  fmtMass,
  fmtSci,
  fmtUtc,
  riskColor,
} from "@/components/ui/primitives";
import { RelativeMotionPlot } from "@/components/charts/relative-motion";
import { ManeuverWorkbench } from "@/components/conjunctions/maneuver-workbench";
import { catalogEpoch } from "@/lib/db/client";
import { getConjunction, getObject, listManeuvers } from "@/lib/db/repo";
import { monteCarloConjunction } from "@/lib/orbit/uncertainty";
import type { TrackedObject } from "@/lib/orbit/types";

export const dynamic = "force-dynamic";

export default async function ConjunctionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = getConjunction(id);
  if (!event) notFound();

  const primary = getObject(event.primaryId);
  const secondary = getObject(event.secondaryId);
  if (!primary || !secondary) notFound();

  const growth = 1 + 0.004 * (Math.abs(event.tcaMs - Date.now()) / 3_600_000);
  const sigmaA = (primary.covarianceM / 1000) * growth;
  const sigmaB = (secondary.covarianceM / 1000) * growth;
  const sigmaCombined = Math.sqrt(sigmaA ** 2 + sigmaB ** 2);

  const mc = monteCarloConjunction({
    primaryElements: primary.elements,
    secondaryElements: secondary.elements,
    primaryEpoch: primary.elements.epoch,
    secondaryEpoch: secondary.elements.epoch,
    tcaMs: event.tcaMs,
    hardBodyKm: event.hardBodyKm,
    sigmaAKm: sigmaA,
    sigmaBKm: sigmaB,
    samples: 800,
    seed: 424242,
  });

  const maneuvers = listManeuvers(event.id);
  const maxCount = Math.max(1, ...mc.histogram.map((b) => b.count));
  const histogramUpper = mc.histogram[mc.histogram.length - 1]?.to ?? event.missKm;
  const gatePct = Math.min(100, (event.hardBodyKm / Math.max(histogramUpper, 1e-6)) * 100);
  const color = riskColor(event.riskLevel);

  return (
    <>
      <PageHeader
        code="03 / EVENT"
        title={`${primary.name} × ${secondary.name}`}
        subtitle={`${event.id} · ${primary.kind === "satellite" ? "operational asset" : "tracked object"} vs ${secondary.kind.replace("_", " ")} · ${event.status}`}
        right={
          <>
            <RiskFlag level={event.riskLevel} />
            <div className="flex flex-col leading-tight">
              <span className="micro !text-[9.5px]">Time to TCA</span>
              <Countdown targetMs={event.tcaMs} signal className="text-[13px] text-ink" />
            </div>
            <div className="hidden flex-col leading-tight sm:flex">
              <span className="micro !text-[9.5px]">TCA (UTC)</span>
              <span className="num mt-0.5 text-[11px] text-muted">{fmtUtc(event.tcaMs)}</span>
            </div>
            <a href="#maneuvers" className="btn btn-primary !h-7 !text-[11px]">
              Plan maneuver
            </a>
          </>
        }
      />

      <div className="p-3 md:p-4">
        <MetricStrip
          min={132}
          items={[
            {
              label: "Collision probability",
              value: fmtSci(event.pc),
              note: `CI ${fmtSci(event.pcLow)} – ${fmtSci(event.pcHigh)}`,
              tone: event.riskLevel === "critical" ? "red" : "ink",
            },
            {
              label: "Miss distance",
              value: `${(event.missKm * 1000).toFixed(0)}`,
              unit: "m",
              note: `1σ ± ${(event.missSigmaKm * 1000).toFixed(0)} m`,
            },
            {
              label: "Closing velocity",
              value: event.relVelocityKms.toFixed(2),
              unit: "km/s",
              note: "relative, at TCA",
            },
            {
              label: "Kinetic energy",
              value: fmtEnergy(event.kineticEnergyJ),
              note: `${fmtMass(secondary.physical.massKg)} secondary`,
              tone: "amber",
            },
            {
              label: "Hard-body radius",
              value: (event.hardBodyKm * 1000).toFixed(1),
              unit: "m",
              note: "combined cross-section",
            },
            {
              label: "Prediction confidence",
              value: `${(event.confidence * 100).toFixed(0)}`,
              unit: "%",
              note: `σ ${(sigmaCombined * 1000).toFixed(0)} m combined`,
              tone: "cyan",
            },
          ]}
        />

        <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Instrument
            idx="01"
            title="Encounter geometry"
            meta="local orbital frame · ±24 min"
            action={<span className="micro !text-[9.5px]">asset RIC</span>}
          >
            <div className="flex items-center justify-center border border-line bg-black/25 p-2">
              <RelativeMotionPlot
                primary={primary}
                secondary={secondary}
                tcaMs={event.tcaMs}
                hardBodyKm={event.hardBodyKm}
                width={520}
                height={300}
              />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-4">
              <Field label="Asset inclination" value={`${primary.elements.inclination.toFixed(2)}°`} />
              <Field label="Object inclination" value={`${secondary.elements.inclination.toFixed(2)}°`} />
              <Field label="Plane intersection" value={`${planeAngle(primary, secondary).toFixed(1)}°`} />
              <Field label="Object epoch" value={fmtUtc(secondary.elements.epoch).slice(5)} />
            </div>
            <p className="mt-2 border-t border-line pt-2 text-[10px] leading-relaxed text-faint">
              Solid trace: secondary relative to the asset through closest approach. Red circle: combined hard-body
              radius at TCA. Origin is the asset; axes are km in the asset&apos;s local frame.
            </p>
          </Instrument>

          <Instrument
            idx="02"
            title="Risk attribution"
            meta={`score ${(event.riskScore * 100).toFixed(0)}/100`}
            action={<RiskFlag level={event.riskLevel} compact />}
          >
            <div className="space-y-3">
              {event.factors.map((f) => (
                <div key={f.key}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[11px] text-ink-2">{f.label}</span>
                    <span className="num shrink-0 text-[10px] text-faint">
                      {f.value} · {(f.contribution * 100).toFixed(0)}%
                    </span>
                  </div>
                  <Bar value={f.contribution} tone={toneFor(event.riskLevel)} className="mt-1" height={4} />
                  <p className="mt-1 text-[9.5px] leading-relaxed text-[#6b7783]">{f.detail}</p>
                </div>
              ))}
            </div>

            <div className="mt-3 border-l-2 bg-black/25 px-3 py-2" style={{ borderColor: color }}>
              <div className="micro !text-[9.5px]">Narrative</div>
              <p className="mt-1 text-[10.5px] leading-relaxed text-ink-2">{event.explanation}</p>
            </div>

            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[9.5px] text-[#6b7783]">
              <span>weights</span>
              <span className="num">Pc .56</span>
              <span className="num">v .20</span>
              <span className="num">E .19</span>
              <span className="num">A .05</span>
            </div>
          </Instrument>
        </div>

        <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Instrument
            idx="03"
            title="Monte Carlo dispersion"
            meta={`${mc.samples} samples · seed ${mc.seed}`}
            action={<span className="micro !text-[9.5px]">deterministic</span>}
          >
            <div className="relative flex h-[148px] items-end gap-[2px] border-b border-line pb-px">
              {mc.histogram.map((bin, i) => (
                <div key={i} className="group relative flex-1" title={`${(bin.from * 1000).toFixed(0)}–${(bin.to * 1000).toFixed(0)} m · ${bin.count} samples`}>
                  <div
                    style={{
                      height: Math.max(2, (bin.count / maxCount) * 146),
                      background: bin.from <= event.hardBodyKm ? TONE.red : "rgba(70,217,230,0.55)",
                    }}
                  />
                </div>
              ))}
              <div
                className="pointer-events-none absolute inset-y-0 border-l border-dashed"
                style={{ left: `${gatePct}%`, borderColor: TONE.red }}
              >
                <span className="num absolute -top-0.5 left-1 whitespace-nowrap text-[8.5px]" style={{ color: TONE.red }}>
                  gate
                </span>
              </div>
            </div>
            <div className="mt-1 flex justify-between">
              <span className="num text-[9.5px] text-faint">0 m</span>
              <span className="text-[9.5px] text-faint">realised miss distance</span>
              <span className="num text-[9.5px] text-faint">{(histogramUpper * 1000).toFixed(0)} m</span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-4">
              {[
                ["P05 miss", `${(mc.missP05Km * 1000).toFixed(0)} m`],
                ["Median", `${(mc.missP50Km * 1000).toFixed(0)} m`],
                ["P95 miss", `${(mc.missP95Km * 1000).toFixed(0)} m`],
                ["Inside gate", `${mc.hits} / ${mc.samples}`],
              ].map(([label, value]) => (
                <div key={label} className="bg-surface px-2.5 py-2">
                  <div className="micro !text-[9.5px]">{label}</div>
                  <div className="num mt-1 text-[12px] text-ink-2">{value}</div>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-faint">
              Each sample perturbs both mean-element sets by their position covariance, propagates to TCA and measures
              the realised miss. The Pc interval is binomial on the in-collision fraction.
            </p>
          </Instrument>

          <Instrument idx="04" title="Physical characterization" meta="sensor inference" flush>
            <ObjectProfile object={primary} role="Primary · asset" />
            <ObjectProfile object={secondary} role="Secondary · tracked object" />
            <div className="border-t border-line p-2">
              <Link href={`/objects/${secondary.id}`} className="btn w-full !h-7 !text-[11px]">
                Open debris dossier
              </Link>
            </div>
          </Instrument>
        </div>

        <div id="maneuvers" className="mt-3 scroll-mt-16">
          <ManeuverWorkbench conjunctionId={event.id} initialOptions={maneuvers} hardBodyKm={event.hardBodyKm} idx="05" />
        </div>

        <Instrument idx="06" title="Analysis provenance" className="mt-3" flush>
          <div className="grid grid-cols-1 divide-y divide-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="px-3 py-2">
              <div className="micro !text-[9.5px]">Propagation</div>
              <p className="mt-1 text-[10px] leading-relaxed text-muted">
                J2 secular mean elements; sub-kilometre accuracy over the 96 h screening arc.
              </p>
            </div>
            <div className="px-3 py-2">
              <div className="micro !text-[9.5px]">Probability</div>
              <p className="mt-1 text-[10px] leading-relaxed text-muted">
                Two-dimensional isotropic covariance at TCA, combined σ {(sigmaCombined * 1000).toFixed(0)} m.
              </p>
            </div>
            <div className="px-3 py-2">
              <div className="micro !text-[9.5px]">Characterization</div>
              <p className="mt-1 text-[10px] leading-relaxed text-muted">
                RCS → equivalent sphere; albedo → Bayesian material posterior. Not catalogue metadata.
              </p>
            </div>
          </div>
        </Instrument>

        <div className="mt-2 flex flex-wrap items-center gap-4 px-1 text-[10px] text-[#6b7783]">
          <span>Catalog epoch {fmtUtc(catalogEpoch())}</span>
          <span className="num">{event.id}</span>
          <span>Research screening — verify against a certified CDM before acting.</span>
        </div>
      </div>
    </>
  );
}

function toneFor(level: "low" | "medium" | "high" | "critical"): keyof typeof TONE {
  return level === "critical" ? "red" : level === "high" ? "amber" : level === "medium" ? "cyan" : "muted";
}

function ObjectProfile({ object, role }: { object: TrackedObject; role: string }) {
  return (
    <div className="border-b border-line px-3 py-2.5 last:border-b-0">
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-[11.5px] text-ink-2">{object.name}</span>
        <span className="micro shrink-0 !text-[9.5px]">{role}</span>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-x-3">
        <Field label="Size" value={`${object.physical.sizeM.toFixed(2)} m`} />
        <Field label="Mass" value={fmtMass(object.physical.massKg)} />
        <Field label="Density" value={`${object.physical.densityKgM3.toFixed(0)}`} />
        <Field label="RCS" value={`${object.physical.rcsM2.toFixed(2)} m²`} />
      </div>
      <div className="mt-2 flex items-center gap-2">
        <Bar value={object.physical.materialConfidence} tone="cyan" className="flex-1" />
        <span className="shrink-0 text-[9.5px] text-muted">
          {object.physical.material} · {(object.physical.materialConfidence * 100).toFixed(0)}%
        </span>
      </div>
    </div>
  );
}

function planeAngle(a: TrackedObject, b: TrackedObject): number {
  const i1 = (a.elements.inclination * Math.PI) / 180;
  const i2 = (b.elements.inclination * Math.PI) / 180;
  const dO = ((a.elements.raan - b.elements.raan) * Math.PI) / 180;
  const cos = Math.cos(i1) * Math.cos(i2) + Math.sin(i1) * Math.sin(i2) * Math.cos(dO);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

