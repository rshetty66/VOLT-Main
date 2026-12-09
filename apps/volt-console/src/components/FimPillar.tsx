import { useState } from "react";
import { DataDashboard } from "./DataDashboard";
import { FimLayerMap } from "./FimLayerMap";
import { FimTraceExplorer } from "./FimTraceExplorer";
import { FimWorkbench } from "./FimWorkbench";
import { OperatingModel } from "./OperatingModel";

export type FimTab = "workbench" | "layers" | "trace" | "operating" | "dashboard";

/**
 * Tab [03] FIM architecture & process flows. Views over the same Databricks finance model (wireframes v3): the
 * Workbench, the 3D layer map, the lineage trace of one number, the operating model, and the data dashboard.
 */
export function FimPillar({ initial = "workbench" }: { initial?: FimTab } = {}) {
  const [tab, setTab] = useState<FimTab>(initial);
  const tabs: [FimTab, string][] = [["workbench", "Workbench"], ["layers", "3D layer map"], ["trace", "Lineage trace"], ["operating", "Operating model"], ["dashboard", "Data dashboard"]];
  return (
    <div className="fim-pillar">
      <div className="wb-views" role="tablist" aria-label="FIM views">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === "workbench" ? <FimWorkbench /> : tab === "layers" ? <FimLayerMap onOpenTrace={() => setTab("trace")} /> : tab === "trace" ? <FimTraceExplorer /> : tab === "operating" ? <OperatingModel /> : <DataDashboard />}
    </div>
  );
}
