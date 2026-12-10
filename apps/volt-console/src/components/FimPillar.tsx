import { useState } from "react";
import { FimCatalog } from "./FimCatalog";
import { FimSchemaMap } from "./FimSchemaMap";
import { FimTraceExplorer } from "./FimTraceExplorer";

export type FimTab = "catalog" | "trace" | "schema";

/**
 * Banking > FIM & lineage, three tabs (Rakesh 2026-12-10 cut it from five; the data dashboard and lineage flow are
 * gone): the dataset grid, the Unity Catalog schema map (2D only) and the lineage trace, whose hops are the Databricks
 * lineage columns, not fixed architecture boxes.
 */
export function FimPillar({ initial = "catalog" }: { initial?: FimTab } = {}) {
  const [tab, setTab] = useState<FimTab>(initial);
  const tabs: [FimTab, string][] = [["catalog", "Dataset grid"], ["schema", "Schema map"], ["trace", "Lineage trace"]];
  return (
    <div className="fim-pillar">
      <div className="wb-views" role="tablist" aria-label="FIM views">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === "catalog" ? <FimCatalog /> : tab === "schema" ? <FimSchemaMap /> : <FimTraceExplorer />}
    </div>
  );
}
