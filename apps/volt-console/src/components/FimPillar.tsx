import { useState } from "react";
import { BankingEvents } from "./BankingEvents";
import { DataDashboard } from "./DataDashboard";
import { FimCatalog } from "./FimCatalog";
import { FimSchemaMap } from "./FimSchemaMap";
import { FimTraceExplorer } from "./FimTraceExplorer";

export type FimTab = "catalog" | "lineage" | "trace" | "schema" | "dashboard";

/**
 * Banking > FIM & lineage (wireframes v8, approved by Rakesh 2026-12-10). The lineage flow comes first: its stages are
 * the Databricks lineage columns, not fixed architecture boxes. Then the trace of one number, the Unity Catalog
 * schema map (2D: Rakesh 2026-12-10, "3D sucks, 2D is better") and the data dashboard over the same snapshot.
 */
export function FimPillar({ initial = "catalog" }: { initial?: FimTab } = {}) {
  const [tab, setTab] = useState<FimTab>(initial);
  const tabs: [FimTab, string][] = [["catalog", "Dataset grid"], ["schema", "Schema map"], ["trace", "Lineage trace"], ["lineage", "Lineage flow"], ["dashboard", "Data dashboard"]];
  return (
    <div className="fim-pillar">
      <div className="wb-views" role="tablist" aria-label="FIM views">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === "catalog" ? <FimCatalog /> : tab === "lineage" ? <BankingEvents page="lineage" /> : tab === "schema" ? <FimSchemaMap /> : tab === "trace" ? <FimTraceExplorer /> : <DataDashboard />}
    </div>
  );
}
