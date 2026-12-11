import { useState } from "react";
import { FimCatalog } from "./FimCatalog";
import { FimSchemaMap } from "./FimSchemaMap";
import { FimTraceExplorer } from "./FimTraceExplorer";

export type FimTab = "catalog" | "trace" | "schema";

/**
 * Banking > Data lineage (renamed from FIM & lineage, wireframe v19, Rakesh 2026-12-10: "lineage should drill to
 * data"). The lineage trace comes first: hops are the Databricks lineage columns, any hop opens the rows behind it, and
 * the VOLT assistant sits beside it. Schema map and dataset grid stay as the other two tabs.
 */
export function FimPillar({ initial = "trace", event }: { initial?: FimTab; event?: string } = {}) {
  const [tab, setTab] = useState<FimTab>(initial);
  const tabs: [FimTab, string][] = [["trace", "Lineage trace"], ["schema", "Schema map"], ["catalog", "Dataset grid"]];
  const tabBar = (
    <div className="bd-tabs dlp-tabs" role="tablist" aria-label="Data lineage views">
      {tabs.map(([id, label]) => (
        <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{label}</button>
      ))}
    </div>
  );
  return (
    <div className="fim-pillar bd dlp">
      {tab === "trace" ? (
        tabBar
      ) : (
        <div className="dl-head">
          <div>
            <h1>Data lineage</h1>
            <p>Follow one business event from the source system to the segment, then open the rows behind any hop.</p>
          </div>
          {tabBar}
        </div>
      )}
      {tab === "catalog" ? <FimCatalog /> : tab === "schema" ? <FimSchemaMap /> : <FimTraceExplorer event={event} />}
    </div>
  );
}
