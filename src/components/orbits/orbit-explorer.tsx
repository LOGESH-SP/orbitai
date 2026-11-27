"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { OrbitGlobe, type GlobeObject } from "@/components/globe/orbit-globe";
import { Field, Instrument, RiskFlag, TONE, fmtMass } from "@/components/ui/primitives";
import { IconArrowRight, IconSearch } from "@/components/ui/icons";
import { regimeOf } from "@/lib/orbit/elements";
import type { RiskLevel, TrackedObject } from "@/lib/orbit/types";

type Filter = "all" | "satellite" | "debris" | "risk";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "satellite", label: "Assets" },
  { key: "debris", label: "Debris" },
  { key: "risk", label: "At risk" },
];

export function OrbitExplorer({
  objects,
  globeObjects,
  risk,
}: {
  objects: TrackedObject[];
  globeObjects: GlobeObject[];
  risk: Record<string, RiskLevel>;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(
    globeObjects.find((o) => o.risk === "critical")?.id ?? globeObjects[0]?.id ?? null,
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return globeObjects.filter((o) => {
      if (q && !`${o.name} ${o.id}`.toLowerCase().includes(q)) return false;
      if (filter === "all") return true;
      if (filter === "satellite") return o.kind === "satellite";
      if (filter === "debris") return o.kind !== "satellite";
      return o.risk === "critical" || o.risk === "high";
    });
  }, [globeObjects, filter, query]);

  const selected = objects.find((o) => o.id === selectedId) ?? null;
  const selectedRisk = selected ? risk[selected.id] ?? "low" : "low";
  const altitude = selected ? (selected.perigeeKm + selected.apogeeKm) / 2 : 0;

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_364px]">
      <Instrument
        idx="01"
        title="Orbital map"
        meta={`${filtered.length} plotted`}
        flush
        ticks
        action={
          <span className="micro !text-[9.5px] !tracking-[0.1em]">
            drag · zoom · click marker
          </span>
        }
      >
        <OrbitGlobe
          objects={filtered}
          selectedId={selectedId}
          onSelect={(o) => setSelectedId(o.id)}
          height="clamp(430px, calc(100vh - 214px), 780px)"
        />
      </Instrument>

      <div className="flex min-h-0 flex-col gap-3">
        <Instrument idx="02" title="Catalogue" meta={`${filtered.length}/${globeObjects.length}`} flush className="flex min-h-0 flex-[1.1] flex-col">
          <div className="border-b border-line p-2">
            <div className="relative">
              <IconSearch
                width={13}
                height={13}
                className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-faint"
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search designation or catalog id"
                className="!h-7 !pl-7 !text-[11.5px]"
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {FILTERS.map((f) => (
                <button key={f.key} className="chip !h-[22px] !text-[10.5px]" data-active={filter === f.key} onClick={() => setFilter(f.key)}>
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-[180px] flex-1 overflow-y-auto scroll-thin">
            {filtered.map((o) => {
              const active = selectedId === o.id;
              const norad = objects.find((x) => x.id === o.id)?.noradId ?? "";
              return (
                <button
                  key={o.id}
                  onClick={() => setSelectedId(o.id)}
                  className="flex w-full items-center gap-2.5 border-b border-line/60 px-3 py-[7px] text-left transition-colors hover:bg-white/[0.035]"
                  style={{
                    background: active ? "rgba(70,217,230,0.07)" : undefined,
                    boxShadow: active ? "inset 2px 0 0 var(--color-cyan)" : undefined,
                  }}
                >
                  <span className="h-1.5 w-1.5 shrink-0" style={{ background: TONE[riskToTone(o.risk)] }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11.5px] text-ink-2">{o.name}</span>
                    <span className="block truncate text-[9.5px] uppercase tracking-[0.06em] text-faint">
                      {o.kind.replace("_", " ")} · {o.altitudeKm.toFixed(0)} km
                    </span>
                  </span>
                  <span className="num shrink-0 text-[9.5px] text-faint">{norad}</span>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <div className="px-3 py-8 text-center text-[11px] text-faint">No catalog object matches this filter.</div>
            )}
          </div>
        </Instrument>

        {selected ? (
          <Instrument
            idx="03"
            title="Inspector"
            meta={selected.name}
            className="shrink-0"
            action={<RiskFlag level={selectedRisk} compact />}
          >
            <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
              <Field label="Catalog id" value={selected.noradId} />
              <Field label="Regime" value={regimeOf(altitude, selected.elements.eccentricity)} />
              <Field label="Operator" value={selected.operator || "—"} mono={false} />
              <Field label="Country" value={selected.country || "—"} mono={false} />
            </div>

            <div className="my-2.5 h-px bg-line" />
            <div className="micro mb-2 !text-[9.5px]">Mean elements</div>
            <div className="grid grid-cols-3 gap-x-3 gap-y-2">
              <Field label="Incl" value={`${selected.elements.inclination.toFixed(2)}°`} />
              <Field label="Ecc" value={selected.elements.eccentricity.toFixed(4)} />
              <Field label="RAAN" value={`${selected.elements.raan.toFixed(1)}°`} />
              <Field label="Perigee" value={`${selected.perigeeKm.toFixed(0)} km`} />
              <Field label="Apogee" value={`${selected.apogeeKm.toFixed(0)} km`} />
              <Field label="Period" value={`${selected.periodMin.toFixed(1)} min`} />
            </div>

            <div className="my-2.5 h-px bg-line" />
            <div className="grid grid-cols-3 gap-x-3 gap-y-2">
              <Field label="Size" value={`${selected.physical.sizeM.toFixed(2)} m`} />
              <Field label="Mass" value={fmtMass(selected.physical.massKg)} />
              <Field label="RCS" value={`${selected.physical.rcsM2.toFixed(2)} m²`} />
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-2 border border-line bg-black/25 px-2 py-1.5">
              <span className="truncate text-[10.5px] text-muted">{selected.physical.material}</span>
              <span className="num text-[10.5px] text-cyan">
                {(selected.physical.materialConfidence * 100).toFixed(0)}%
              </span>
            </div>

            <Link href={`/objects/${selected.id}`} className="btn mt-2.5 w-full !h-7 !text-[11px]">
              Open object dossier <IconArrowRight width={11} height={11} />
            </Link>
          </Instrument>
        ) : (
          <Instrument idx="03" title="Inspector" className="shrink-0">
            <p className="py-4 text-center text-[11px] text-faint">Select a catalog object to inspect its solution.</p>
          </Instrument>
        )}
      </div>
    </div>
  );
}

function riskToTone(level: RiskLevel): keyof typeof TONE {
  return level === "critical" ? "red" : level === "high" ? "amber" : level === "medium" ? "cyan" : "muted";
}
