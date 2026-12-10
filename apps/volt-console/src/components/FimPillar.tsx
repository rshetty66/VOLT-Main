import { useState } from "react";
import { BankingEvents } from "./BankingEvents";
import { DataDashboard } from "./DataDashboard";
import { FimLayerMap } from "./FimLayerMap";
import { FimTraceExplorer } from "./FimTraceExplorer";

export type FimTab = "lineage" | "trace" | "layers" | "dashboard";

/**
 * Banking > FIM & lineage (wireframes v8, approved by Rakesh 2026-12-10). The lineage flow comes first: its stages are
 * the Databricks lineage columns, not fixed architecture boxes. Then the trace of one number, the 3D layer map and
 * the data dashboard over the same snapshot.
 */
export function FimPillar({ initial = "lineage" }: { initial?: FimTab } = {}) {
  const [tab, setTab] = useState<FimTab>(initial);
  const tabs: [FimTab, string][] = [["lineage", "Lineage"], ["trace", "Lineage trace"], ["layers", "3D layer map"], ["dashboard", "Data dashboard"]];
  return (
    <div className="fim-pillar">
      <div className="wb-views" role="tablist" aria-label="FIM views">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === "lineage" ? <BankingEvents page="lineage" /> : tab === "layers" ? <FimLayerMap onOpenTrace={() => setTab("trace")} /> : tab === "trace" ? <FimTraceExplorer /> : <DataDashboard />}
    </div>
  );
}
