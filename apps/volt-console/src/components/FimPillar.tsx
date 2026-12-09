import { useState } from "react";
import { DataDashboard } from "./DataDashboard";
import { FimLayerMap } from "./FimLayerMap";
import { FimTraceExplorer } from "./FimTraceExplorer";
import { FimWorkbench } from "./FimWorkbench";

export type FimTab = "workbench" | "layers" | "trace" | "dashboard";

/**
 * Tab [03] FIM architecture & process flows. Views over the same Databricks finance model (wireframes v3): the
 * Workbench, the 3D layer map, the lineage trace of one number, and the data dashboard.
 */
export function FimPillar({ initial = "workbench" }: { initial?: FimTab } = {}) {
  const [tab, setTab] = useState<FimTab>(initial);
  const tabs: [FimTab, string][] = [["workbench", "Workbench"], ["layers", "3D layer map"], ["trace", "Lineage trace"], ["dashboard", "Data dashboard"]];
  return (
    <div className="fim-pillar">
      <div className="wb-views" role="tablist" aria-label="FIM views">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === "workbench" ? <FimWorkbench /> : tab === "layers" ? <FimLayerMap onOpenTrace={() => setTab("trace")} /> : tab === "trace" ? <FimTraceExplorer /> : <DataDashboard />}
    </div>
  );
}
