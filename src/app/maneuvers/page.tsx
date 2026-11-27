import Link from "next/link";
import { PageHeader, HeaderStat } from "@/components/shell/page-header";
import { Countdown } from "@/components/ui/countdown";
import { Instrument, Metric, RiskFlag, TONE, fmtSci, fmtUtc } from "@/components/ui/primitives";
import { IconArrowRight } from "@/components/ui/icons";
import { ManeuverWorkbench } from "@/components/conjunctions/maneuver-workbench";
import { catalogEpoch } from "@/lib/db/client";
import { getConjunction, listConjunctions, listManeuvers, objectMap } from "@/lib/db/repo";

export const dynamic = "force-dynamic";

export default async function ManeuversPage({
  searchParams,
}: {
  searchParams: Promise<{ event?: string }>;
}) {
  const { event: requested } = await searchParams;
  const events = listConjunctions({ limit: 40 });
  const objects = objectMap();
  const selected = (requested ? getConjunction(requested) : null) ?? events[0] ?? null;
  const options = selected ? listManeuvers(selected.id) : [];
  const recommended = options.find((o) => o.recommended);
  const primary = selected ? objects.get(selected.primaryId) : null;
  const secondary = selected ? objects.get(selected.secondaryId) : null;
  const planned = events.filter((e) => listManeuvers(e.id).some((m) => m.recommended)).length;

  return (
    <>
      <PageHeader
        code="04 / MANEUVERS"
        title="Evasive maneuver planning"
        subtitle="Impulsive burn trade studies, re-propagated through the encounter — clearance per unit propellant"
        right={
          <>
            <HeaderStat label="Queue" value={events.length} />
            <HeaderStat label="Planned" value={`${planned} / ${events.length}`} />
            <HeaderStat label="Epoch" value={new Date(catalogEpoch()).toISOString().slice(11, 19) + "Z"} />
          </>
        }
      />

      <div className="p-3 md:p-4">
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_420px]">
          <Instrument idx="01" title="Threat queue" meta="select an event to plan against" flush>
            <div className="max-h-[318px] overflow-y-auto scroll-thin">
              {events.map((e) => {
                const p = objects.get(e.primaryId);
                const s = objects.get(e.secondaryId);
                const mv = listManeuvers(e.id).find((m) => m.recommended);
                const active = selected?.id === e.id;
                return (
                  <Link
                    key={e.id}
                    href={`/maneuvers?event=${e.id}`}
                    className="flex items-center gap-2.5 border-b border-line/60 px-2.5 py-[7px] last:border-0 hover:bg-white/[0.035]"
                    style={{
                      background: active ? "rgba(70,217,230,0.06)" : undefined,
                      boxShadow: active ? "inset 2px 0 0 var(--color-cyan)" : undefined,
                    }}
                  >
                    <span className="w-[84px] shrink-0">
                      <RiskFlag level={e.riskLevel} compact />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11.5px] text-ink-2">{p?.name}</span>
                      <span className="block truncate text-[9.5px] text-faint">vs {s?.name}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="num block text-[10.5px] text-muted">{fmtSci(e.pc)}</span>
                      <Countdown targetMs={e.tcaMs} className="text-[9.5px] text-faint" />
                    </span>
                    <span className="w-[118px] shrink-0 text-right text-[9.5px]">
                      {mv ? (
                        <span className="text-green">
                          {mv.label} · {(mv.postMissKm * 1000).toFixed(0)} m
                        </span>
                      ) : (
                        <span className="text-[#6b7783]">unplanned</span>
                      )}
                    </span>
                  </Link>
                );
              })}
            </div>
          </Instrument>

          <Instrument
            idx="02"
            title="Plan baseline"
            meta={selected ? `${selected.id} · ${selected.status}` : "no event"}
            action={selected ? <RiskFlag level={selected.riskLevel} compact /> : undefined}
            className="min-w-0"
          >
            {selected && primary && secondary ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-[12.5px] text-ink">{primary.name}</div>
                    <div className="truncate text-[10.5px] text-faint">× {secondary.name}</div>
                  </div>
                  <Countdown targetMs={selected.tcaMs} signal className="shrink-0 text-[12px] text-ink-2" />
                </div>

                <div className="mt-2 grid grid-cols-2 gap-px border border-line bg-line">
                  <Metric label="Baseline miss" value={(selected.missKm * 1000).toFixed(0)} unit="m" size="sm" tone="ink" />
                  <Metric label="Baseline Pc" value={fmtSci(selected.pc)} size="sm" tone="red" />
                  <Metric label="Closing velocity" value={selected.relVelocityKms.toFixed(2)} unit="km/s" size="sm" />
                  <Metric label="Hard-body radius" value={(selected.hardBodyKm * 1000).toFixed(1)} unit="m" size="sm" />
                </div>

                <div className="mt-2 divide-hair">
                  <SumRow label="TCA (UTC)" value={fmtUtc(selected.tcaMs)} />
                  <SumRow label="Recommended burn" value={recommended ? recommended.label : "not planned"} highlight={!!recommended} />
                  <SumRow
                    label="Post-maneuver miss"
                    value={recommended ? `${(recommended.postMissKm * 1000).toFixed(0)} m` : "—"}
                  />
                  <SumRow
                    label="Post-maneuver Pc"
                    value={recommended ? fmtSci(recommended.postPc) : "—"}
                  />
                  <SumRow label="Propellant" value={recommended ? `${recommended.fuelKg.toFixed(3)} kg` : "—"} />
                </div>

                <div className="mt-2 flex gap-2">
                  <Link href={`/conjunctions/${selected.id}`} className="btn flex-1 !h-7 !text-[11px]">
                    Full analysis <IconArrowRight width={11} height={11} />
                  </Link>
                  <Link href={`/objects/${secondary.id}`} className="btn !h-7 !text-[11px]">
                    Object
                  </Link>
                </div>
              </>
            ) : (
              <p className="py-6 text-center text-[11px] text-faint">No conjunction selected.</p>
            )}
          </Instrument>
        </div>

        {selected && (
          <div className="mt-3">
            <ManeuverWorkbench
              conjunctionId={selected.id}
              initialOptions={options}
              hardBodyKm={selected.hardBodyKm}
              idx="03"
            />
          </div>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-1 px-1 text-[10px] leading-relaxed text-[#6b7783]">
          <span>Burn applied to the asset&apos;s osculating state at the plan epoch, converted back to mean elements.</span>
          <span>Propellant uses the rocket equation at Isp 300 s.</span>
          <span style={{ color: TONE.amber }}>Candidates below 40× hard-body are flagged, not suppressed.</span>
        </div>
      </div>
    </>
  );
}

function SumRow({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-[5px]">
      <span className="shrink-0 text-[10.5px] text-faint">{label}</span>
      <span className="num truncate text-right text-[10.5px]" style={{ color: highlight ? TONE.cyan : TONE.ink }}>
        {value}
      </span>
    </div>
  );
}
