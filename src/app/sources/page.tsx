import { PageHeader, HeaderStat } from "@/components/shell/page-header";
import { SourcesPanel } from "@/components/sources/sources-panel";
import { catalogEpoch } from "@/lib/db/client";
import { catalogStats, listSyncRuns } from "@/lib/db/repo";

export const dynamic = "force-dynamic";

export default function SourcesPage() {
  const stats = catalogStats();
  const logs = listSyncRuns();

  return (
    <>
      <PageHeader
        code="06 / DATA LINK"
        title="Federated data sources"
        subtitle="Adapters normalise every feed into one element-set schema; every refresh and sweep is recorded"
        right={
          <>
            <HeaderStat label="Feeds" value="6 / 6" />
            <HeaderStat label="Last screening" value={logs[0] ? logs[0].finished_at.slice(11, 19) + "Z" : "—"} />
            <HeaderStat label="Epoch" value={new Date(catalogEpoch()).toISOString().slice(11, 19) + "Z"} />
          </>
        }
      />
      <div className="p-3 md:p-4">
        <SourcesPanel
          logs={logs}
          totals={{
            objects: stats.objects,
            conjunctions: stats.conjunctions,
            observations: stats.observations,
            maneuvers: stats.maneuversPlanned,
          }}
        />
      </div>
    </>
  );
}
