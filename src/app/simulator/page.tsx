import { PageHeader, HeaderStat } from "@/components/shell/page-header";
import { ScenarioLab } from "@/components/simulator/scenario-lab";
import { catalogEpoch } from "@/lib/db/client";
import { listConjunctions, listObjects } from "@/lib/db/repo";

export const dynamic = "force-dynamic";

export default function SimulatorPage() {
  const objects = listObjects();
  const assets = objects.filter((o) => o.kind === "satellite").map((o) => ({ id: o.id, name: o.name, kind: o.kind }));
  const threats = objects.filter((o) => o.kind !== "satellite").map((o) => ({ id: o.id, name: o.name, kind: o.kind }));
  const top = listConjunctions({ limit: 1 })[0];

  return (
    <>
      <PageHeader
        code="05 / SIMULATOR"
        title="What-if scenario lab"
        subtitle="Pair any two catalog objects, apply a real impulse and propagate the encounter before and after"
        right={
          <>
            <HeaderStat label="Assets" value={assets.length} />
            <HeaderStat label="Threat objects" value={threats.length} />
            <HeaderStat label="Epoch" value={new Date(catalogEpoch()).toISOString().slice(11, 19) + "Z"} />
          </>
        }
      />
      <div className="p-3 md:p-4">
        <ScenarioLab
          assets={assets}
          threats={threats}
          defaultPrimaryId={top?.primaryId}
          defaultSecondaryId={top?.secondaryId}
        />
        <p className="mt-2 px-1 text-[10px] leading-relaxed text-[#6b7783]">
          Outreach and trade studies only. A real avoidance decision requires a certified CDM, operator constraints and
          a collision-avoidance review.
        </p>
      </div>
    </>
  );
}
