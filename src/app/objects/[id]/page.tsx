import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader, HeaderStat } from "@/components/shell/page-header";
import { OrbitGlobe } from "@/components/globe/orbit-globe";
import { ObservationForm } from "@/components/objects/observation-form";
import {
  Bar,
  Field,
  Instrument,
  MetricStrip,
  RiskFlag,
  TONE,
  fmtMass,
  fmtSci,
  fmtUtc,
} from "@/components/ui/primitives";
import { IconArrowRight } from "@/components/ui/icons";
import { catalogEpoch } from "@/lib/db/client";
import { getObject, conjunctionsForObject, listObservations, riskByObject } from "@/lib/db/repo";
import { sizeUncertainty } from "@/lib/orbit/characterize";
import { regimeOf } from "@/lib/orbit/elements";

export const dynamic = "force-dynamic";

export default async function ObjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const object = getObject(id);
  if (!object) notFound();

  const events = conjunctionsForObject(object.id);
  const risk = riskByObject()[object.id] ?? "low";
  const observations = listObservations(object.id);
  const altitude = (object.perigeeKm + object.apogeeKm) / 2;
  const [sizeLow, sizeHigh] = sizeUncertainty(object.physical);

  return (
    <>
      <PageHeader
        code="02 / OBJECT"
        title={object.name}
        subtitle={`${object.kind.replace("_", " ")} · ${regimeOf(altitude, object.elements.eccentricity)} · NORAD ${object.noradId} · ${object.operator || "unattributed"}`}
        right={
          <>
            <RiskFlag level={risk} />
            <HeaderStat label="Epoch" value={fmtUtc(object.elements.epoch).slice(5)} />
            <Link href="/orbits" className="btn !h-7 !text-[11px]">
              Orbital map
            </Link>
          </>
        }
      />

      <div className="p-3 md:p-4">
        <MetricStrip
          min={124}
          items={[
            { label: "Altitude", value: altitude.toFixed(0), unit: "km", note: `${object.perigeeKm.toFixed(0)} × ${object.apogeeKm.toFixed(0)} km` },
            { label: "Period", value: object.periodMin.toFixed(1), unit: "min", note: `${object.elements.meanMotion.toFixed(2)} rev/day` },
            { label: "1σ position", value: object.covarianceM.toFixed(0), unit: "m", tone: object.covarianceM > 400 ? "amber" : "ink", note: `track age ${object.trackingAgeDays.toFixed(1)} d` },
            { label: "Linked events", value: String(events.length), note: "screened conjunctions", tone: events.length ? "amber" : "ink" },
            { label: "Physical size", value: object.physical.sizeM.toFixed(2), unit: "m", note: `${fmtMass(object.physical.massKg)} · ${object.physical.material}` },
          ]}
        />

        <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-3">
            <Instrument
              idx="01"
              title="Orbit solution"
              meta="live position · one-revolution track"
              flush
              ticks
            >
              <OrbitGlobe
                objects={[
                  {
                    id: object.id,
                    name: object.name,
                    kind: object.kind,
                    elements: object.elements,
                    risk,
                    altitudeKm: altitude,
                  },
                ]}
                selectedId={object.id}
                height={318}
                autoRotate
              />
            </Instrument>

            <Instrument idx="02" title="Mean orbital elements" meta="J2 secular" className="flex-1">
              <div className="grid grid-cols-2 gap-x-5 gap-y-0 sm:grid-cols-4">
                <Field label="Semi-major axis" value={`${object.semiMajorKm.toFixed(1)} km`} />
                <Field label="Eccentricity" value={object.elements.eccentricity.toFixed(5)} />
                <Field label="Inclination" value={`${object.elements.inclination.toFixed(3)}°`} />
                <Field label="RAAN" value={`${object.elements.raan.toFixed(3)}°`} />
                <Field label="Arg. perigee" value={`${object.elements.argPerigee.toFixed(3)}°`} />
                <Field label="Mean anomaly" value={`${object.elements.meanAnomaly.toFixed(3)}°`} />
                <Field label="Mean motion" value={`${object.elements.meanMotion.toFixed(5)} rev/d`} />
                <Field label="Perigee / apogee" value={`${object.perigeeKm.toFixed(0)} / ${object.apogeeKm.toFixed(0)}`} />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-2 text-[9.5px] text-faint">
                <span>Epoch {fmtUtc(object.elements.epoch)}</span>
                <span>Catalog epoch {fmtUtc(catalogEpoch())}</span>
                <span>{object.parentId ? `parent ${object.parentId}` : "no breakup parent"}</span>
              </div>
            </Instrument>
          </div>

          <div className="flex min-w-0 flex-col gap-3">
            <Instrument idx="03" title="Physical characterization" meta="sensor inference">
              <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-4">
                <Field label="Eq. size" value={`${object.physical.sizeM.toFixed(2)} m`} />
                <Field label="95% bounds" value={`${sizeLow.toFixed(2)}–${sizeHigh.toFixed(2)}`} />
                <Field label="Mass" value={fmtMass(object.physical.massKg)} />
                <Field label="Density" value={`${object.physical.densityKgM3.toFixed(0)} kg/m³`} />
                <Field label="RCS" value={`${object.physical.rcsM2.toFixed(2)} m²`} />
                <Field label="Albedo" value={object.physical.albedo.toFixed(2)} />
                <Field label="Ballistic coeff." value={`${object.physical.ballisticCoefficient.toFixed(1)} kg/m²`} />
                <Field label="Area / mass" value={`${object.physical.areaToMassRatio.toFixed(4)}`} />
              </div>

              <div className="mt-3 border-t border-line pt-2">
                <div className="mb-1.5 flex items-baseline justify-between">
                  <span className="micro !text-[9.5px]">Material posterior</span>
                  <span className="micro !text-[9.5px]">Bayesian</span>
                </div>
                <div className="space-y-1.5">
                  {object.physical.materialMix.slice(0, 4).map((m) => (
                    <div key={m.material} className="grid grid-cols-[92px_minmax(0,1fr)_44px] items-center gap-2">
                      <span className="truncate text-[10px] text-muted">{m.material}</span>
                      <Bar value={m.probability} tone="cyan" height={3} />
                      <span className="num text-right text-[9.5px] text-faint">{(m.probability * 100).toFixed(1)}%</span>
                    </div>
                  ))}
                </div>
              </div>
            </Instrument>

            <Instrument
              idx="04"
              title="Linked conjunctions"
              meta={`${events.length} events`}
              flush
              className="flex-1"
            >
              {events.length === 0 ? (
                <p className="px-3 py-6 text-center text-[10.5px] text-faint">
                  No close approaches in the current screening horizon.
                </p>
              ) : (
                <div>
                  {events.slice(0, 8).map((e) => (
                    <Link
                      key={e.id}
                      href={`/conjunctions/${e.id}`}
                      className="flex items-center gap-2.5 border-b border-line/60 px-3 py-2 last:border-0 hover:bg-white/[0.035]"
                    >
                      <span className="w-[84px] shrink-0">
                        <RiskFlag level={e.riskLevel} compact />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="num block text-[10.5px] text-ink-2">{fmtSci(e.pc)}</span>
                        <span className="block text-[9.5px] text-faint">
                          {e.tca.replace("T", " ").slice(5, 16)}Z · {(e.missKm * 1000).toFixed(0)} m miss
                        </span>
                      </span>
                      <IconArrowRight width={11} height={11} className="shrink-0 text-[#3a4753]" />
                    </Link>
                  ))}
                </div>
              )}
            </Instrument>
          </div>
        </div>

        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <ObservationForm objectId={object.id} currentSigmaM={object.covarianceM} />

          <Instrument idx="05" title="Observation history" meta={`${observations.length} fused`} flush>
            {observations.length === 0 ? (
              <p className="px-3 py-6 text-center text-[10.5px] leading-relaxed text-faint">
                No external observations fused yet. Submit one to tighten this orbit; the next screening pass uses the
                updated solution.
              </p>
            ) : (
              <div className="max-h-[228px] overflow-y-auto scroll-thin">
                {observations.map((o) => (
                  <div key={o.id} className="border-b border-line/60 px-3 py-1.5 last:border-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[10.5px] text-ink-2">{o.source}</span>
                      <span className="num shrink-0 text-[9.5px] text-faint">{o.observed_at.replace("T", " ").slice(5, 19)}</span>
                    </div>
                    <div className="num mt-0.5 text-[9.5px] text-faint">
                      σ {o.sigma_before.toFixed(0)} →{" "}
                      <span style={{ color: TONE.cyan }}>{o.sigma_after.toFixed(0)} m</span> · gain {o.gain.toFixed(2)} ·
                      innovation {o.innovation_km.toFixed(2)} km
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Instrument>
        </div>

        <p className="mt-2 px-1 text-[10px] leading-relaxed text-[#6b7783]">
          Physical estimates are inferences from radar cross-section and optical albedo, not catalogue metadata.
          Uncertainty bounds are 95% credible intervals.
        </p>
      </div>
    </>
  );
}
