import { useState } from "react";
import { DataDashboard } from "./DataDashboard";
import { FimTrace } from "./FimTrace";

/** FIM pillar: the whole Databricks finance model on one page, and the trace of one number through it. */
export function FimPillar({ initial = "dashboard" }: { initial?: "dashboard" | "trace" } = {}) {
  const [tab, setTab] = useState<"dashboard" | "trace">(initial);
  return (
    <div className="fim-pillar">
      <div className="pf-toggle fim-tabs" role="tablist" aria-label="FIM views">
        <button role="tab" aria-selected={tab === "dashboard"} className={tab === "dashboard" ? "on" : ""} onClick={() => setTab("dashboard")}>Dashboard</button>
        <button role="tab" aria-selected={tab === "trace"} className={tab === "trace" ? "on" : ""} onClick={() => setTab("trace")}>Trace a number</button>
      </div>
      {tab === "dashboard" ? <DataDashboard /> : <FimTrace />}
    </div>
  );
}
