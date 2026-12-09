import { useState } from "react";
import { DataDashboard } from "./DataDashboard";
import { FimTrace } from "./FimTrace";
import { FimWorkbench } from "./FimWorkbench";

export type FimTab = "workbench" | "trace" | "dashboard";

/**
 * Tab [03] FIM architecture & process flows. Views over the same Databricks finance model (wireframes v3): the
 * Workbench, the lineage trace of one number, and the data dashboard. The 3D layer map joins as its own view next.
 */
export function FimPillar({ initial = "workbench" }: { initial?: FimTab } = {}) {
  const [tab, setTab] = useState<FimTab>(initial);
  const tabs: [FimTab, string][] = [["workbench", "Workbench"], ["trace", "Lineage trace"], ["dashboard", "Data dashboard"]];
  return (
    <div className="fim-pillar">
      <div className="wb-views" role="tablist" aria-label="FIM views">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === "workbench" ? <FimWorkbench /> : tab === "trace" ? <FimTrace /> : <DataDashboard />}
    </div>
  );
}
