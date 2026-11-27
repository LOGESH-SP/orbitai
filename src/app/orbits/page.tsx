import { PageHeader, HeaderStat } from "@/components/shell/page-header";
import { OrbitExplorer } from "@/components/orbits/orbit-explorer";
import type { GlobeObject } from "@/components/globe/orbit-globe";
import { catalogEpoch } from "@/lib/db/client";
import { listObjects, riskByObject } from "@/lib/db/repo";

export const dynamic = "force-dynamic";

export default function OrbitsPage() {
  const objects = listObjects();
  const risk = riskByObject();
  const assets = objects.filter((o) => o.kind === "satellite").length;

  const globeObjects: GlobeObject[] = objects.map((o) => ({
    id: o.id,
    name: o.name,
    kind: o.kind,
    elements: o.elements,
    risk: risk[o.id] ?? "low",
    altitudeKm: (o.perigeeKm + o.apogeeKm) / 2,
  }));

  return (
    <>
      <PageHeader
        code="02 / ORBITAL MAP"
        title="Catalog and trajectory workspace"
        subtitle="Live inertial positions propagated from mean elements; select any marker to read its solution"
        right={
          <>
            <HeaderStat label="Objects" value={objects.length} />
            <HeaderStat label="Assets / debris" value={`${assets} / ${objects.length - assets}`} />
            <HeaderStat label="Epoch" value={new Date(catalogEpoch()).toISOString().slice(11, 19) + "Z"} />
          </>
        }
      />
      <div className="p-3 md:p-4">
        <OrbitExplorer objects={objects} globeObjects={globeObjects} risk={risk} />
        <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-1 px-1 text-[10px] leading-relaxed text-[#6b7783]">
          <span>Altitude exaggerated ×1.14 for shell separation; radii and periods are true.</span>
          <span>Ground tracks dashed amber, one revolution from the cursor time.</span>
          <span>{objects.length} solutions · covariance carried per object and inflated with propagation arc.</span>
        </div>
      </div>
    </>
  );
}
