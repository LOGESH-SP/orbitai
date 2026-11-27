import { PageHeader, HeaderStat } from "@/components/shell/page-header";
import { ConjunctionExplorer, type EnrichedEvent } from "@/components/conjunctions/conjunction-explorer";
import { catalogEpoch } from "@/lib/db/client";
import { listConjunctions, objectMap } from "@/lib/db/repo";

export const dynamic = "force-dynamic";

export default function ConjunctionsPage() {
  const objects = objectMap();
  const events: EnrichedEvent[] = listConjunctions({ limit: 60 })
    .map((e) => {
      const primary = objects.get(e.primaryId);
      const secondary = objects.get(e.secondaryId);
      return primary && secondary ? { ...e, primary, secondary } : null;
    })
    .filter((e): e is EnrichedEvent => e !== null);

  const critical = events.filter((e) => e.riskLevel === "critical").length;
  const high = events.filter((e) => e.riskLevel === "high").length;

  return (
    <>
      <PageHeader
        code="03 / CONJUNCTIONS"
        title="Close-approach screening"
        subtitle="Every screened pair with probability, uncertainty interval and per-factor attribution"
        right={
          <>
            <HeaderStat label="Events" value={events.length} />
            <HeaderStat label="Critical / high" value={`${critical} / ${high}`} />
            <HeaderStat label="Epoch" value={new Date(catalogEpoch()).toISOString().slice(11, 19) + "Z"} />
          </>
        }
      />
      <div className="p-3 md:p-4">
        <ConjunctionExplorer events={events} />
      </div>
    </>
  );
}
