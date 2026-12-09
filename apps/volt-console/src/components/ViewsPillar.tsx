import { useEffect, useState } from "react";
import { getJSON } from "../api";
import { FINANCE_TAXONOMY, HUMAN_RULE, agentCandidate, type ProcessArea } from "../../shared/financeTaxonomy";
import { SolutionArchitect } from "./SolutionArchitect";

/**
 * Views pillar: the pictures a consultant puts in front of a client, drawn from the taxonomy and the Databricks data.
 *
 *   Capability map   the seven finance process areas with every activity, overlaid with sourced vs retained,
 *                    agent candidates, or where Databricks already holds the journals
 *   Architecture     business layer (the areas) over the tech layers (sources, lakehouse, FIM, controls, agents,
 *                    consumption), walked through one layer at a time; counts come from /api/finance
 *   Ledger designer  the earlier solution designer, kept until its parts are folded in
 *
 * Export prints the current view (the browser's print dialog saves it as PDF); the rail and header are hidden in print.
 */
type Flow = { src: string; domain: string; journals: number; arc: string; fpr: string; account: string; fs_line: string };
type Overview = { journals: { count: number; outside_lineage: number }; gates: { passed: number; total: number } };
export type Overlay = "sourcing" | "agents" | "data";

/** Journals in Databricks per area, through the lineage domains each area owns. */
export function journalsByArea(flows: Flow[], areas: ProcessArea[] = FINANCE_TAXONOMY): Record<string, number> {
  const byDomain = new Map<string, number>();
  for (const f of flows) byDomain.set(f.domain, (byDomain.get(f.domain) ?? 0) + f.journals);
  return Object.fromEntries(areas.map((a) => [a.id, a.domains.reduce((s, d) => s + (byDomain.get(d) ?? 0), 0)]));
}

/** Share of an area's activities an agent could take, by the stated rule. */
export function agentShare(a: ProcessArea): { agent: number; total: number } {
  const all = [...a.sourced, ...a.retained];
  return { agent: all.filter(agentCandidate).length, total: all.length };
}

export function ViewsPillar() {
  const [tab, setTab] = useState<"map" | "arch" | "designer">("map");
  const [flows, setFlows] = useState<Flow[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    Promise.all([getJSON<{ flows: Flow[] }>("/api/finance/lineage?limit=1000"), getJSON<Overview>("/api/finance/overview")])
      .then(([l, o]) => { setFlows(l.flows ?? []); setOverview(o); })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  return (
    <div className="vw">
      <div className="vw-bar">
        <div className="pf-toggle" role="tablist" aria-label="Views">
          {([["map", "Capability map"], ["arch", "Architecture"], ["designer", "Ledger designer"]] as const).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>
        {tab !== "designer" && <button className="btn ghost sm vw-export" onClick={() => window.print()} title="Print or save this view as PDF">Export</button>}
      </div>
      {error && tab !== "designer" && <div className="muted">Databricks data not loaded ({error}). The taxonomy still shows; data overlays are empty.</div>}
      {tab === "map" && <CapabilityMap flows={flows} />}
      {tab === "arch" && <ArchitectureView flows={flows} overview={overview} />}
      {tab === "designer" && <SolutionArchitect />}
    </div>
  );
}

export function CapabilityMap({ flows, initial = "sourcing" }: { flows: Flow[]; initial?: Overlay }) {
  const [overlay, setOverlay] = useState<Overlay>(initial);
  const journals = journalsByArea(flows);
  const max = Math.max(1, ...Object.values(journals));
  const legend: Record<Overlay, string> = {
    sourcing: "Top of each column: shared service (sourced). Below the line: retained by the finance function.",
    agents: `Starred: an agent can take it. Judgement, policy, approval and anything said to a person stays human (rule: ${HUMAN_RULE.source.split("|").slice(0, 6).join(", ")}…).`,
    data: "Shaded (log scale) by journal lines, debit and credit legs, already in Databricks for the area through its FIM lineage domains. Unshaded: no data yet.",
  };
  return (
    <section className="vw-map" aria-label="Capability map">
      <div className="vw-head">
        <h2>Finance process taxonomy</h2>
        <div className="pf-toggle" role="group" aria-label="Overlay">
          {([["sourcing", "Sourced vs retained"], ["agents", "Agent candidates"], ["data", "Data in Databricks"]] as const).map(([id, label]) => (
            <button key={id} aria-pressed={overlay === id} className={overlay === id ? "on" : ""} onClick={() => setOverlay(id)}>{label}</button>
          ))}
        </div>
        <span className="muted vw-legend">{legend[overlay]}</span>
      </div>
      <div className={`vw-cols ov-${overlay}`}>
        {FINANCE_TAXONOMY.map((a) => {
          const share = agentShare(a);
          const j = journals[a.id] ?? 0;
          return (
            <div key={a.id} className="vw-col" style={overlay === "data" ? { ["--heat" as string]: String(Math.log1p(j) / Math.log1p(max)) } : undefined}>
              <header>
                <b>{a.name}</b>
                <span className="vw-apqc">{a.apqc.map((p) => `APQC ${p.id}`).join(" · ")}</span>
                <span className="vw-meta">
                  {overlay === "agents" ? `${share.agent}/${share.total} agent` : overlay === "data" ? (j ? `${j.toLocaleString()} journal lines` : "no data yet") : `${a.sourced.length} sourced · ${a.retained.length} retained`}
                </span>
              </header>
              <ul>
                {a.sourced.map((s) => <Tile key={s} text={s} overlay={overlay} />)}
              </ul>
              <div className="vw-split">Retained</div>
              <ul className="retained">
                {a.retained.map((s) => <Tile key={s} text={s} overlay={overlay} />)}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Tile({ text, overlay }: { text: string; overlay: Overlay }) {
  const agent = agentCandidate(text);
  return (
    <li className={overlay === "agents" ? (agent ? "agent" : "human") : ""} title={overlay === "agents" ? (agent ? "Agent candidate" : "Stays human") : undefined}>
      {overlay === "agents" && agent && <span aria-hidden="true">★ </span>}{text}
    </li>
  );
}

/** The layers, top to bottom, with what each says in the walkthrough. Counts are filled from the data. */
export function archLayers(flows: Flow[], overview: Overview | null) {
  const sources = [...new Set(flows.map((f) => f.src))].sort();
  const count = (k: keyof Flow) => new Set(flows.map((f) => String(f[k]))).size;
  const journals = flows.reduce((s, f) => s + f.journals, 0);
  return [
    { id: "biz", name: "Business processes", items: FINANCE_TAXONOMY.map((a) => a.short), say: "Seven end-to-end finance processes, each split between the shared service and the retained finance team." },
    { id: "src", name: "Source systems", items: sources.length ? sources : ["not loaded"], say: `${sources.length} source feeds raise the business events that drive the ledger.` },
    { id: "lake", name: "Databricks lakehouse", items: ["Bronze: raw events", "Silver: conformed instruments", "Gold: journals and balances", "Unity Catalog lineage"], say: "Every event lands once in Databricks; balances are derived, never keyed." },
    { id: "fim", name: "Finance information model", items: [`${count("arc")} events`, `${count("fpr")} posting rules`, `${count("account")} GL accounts`, `${count("fs_line")} FS lines`, overview ? `${overview.journals.count.toLocaleString()} journals` : `${journals.toLocaleString()} journal lines`], say: "Event to posting rule to account to statement line: any number traces back to its source." },
    { id: "ctl", name: "Controls", items: overview ? [`${overview.gates.passed}/${overview.gates.total} gates passing`, `${overview.journals.outside_lineage} outside lineage`, "Four-eyes adjustments"] : ["not loaded"], say: "Automated gates run on every load; exceptions surface before anyone signs." },
    { id: "agents", name: "Agents", items: ["Lead orchestrator", "Finance specialists", "Verifier", "Approvals by risk"], say: "Agents do the repeatable work on Databricks; people approve by risk." },
    { id: "use", name: "Consumption", items: ["Process flows", "FIM dashboard and trace", "Views", "Board and client decks"], say: "The same governed data feeds the screens and the exported deliverables." },
  ];
}

export function ArchitectureView({ flows, overview }: { flows: Flow[]; overview: Overview | null }) {
  const layers = archLayers(flows, overview);
  const [at, setAt] = useState(-1);
  const step = (n: number) => setAt(Math.max(-1, Math.min(layers.length - 1, n)));
  return (
    <section className="vw-arch" aria-label="Reference architecture">
      <div className="vw-head">
        <h2>Business and technology reference architecture</h2>
        <div className="vw-walk">
          <button className="btn ghost sm" onClick={() => step(at - 1)} disabled={at < 0}>Back</button>
          <button className="btn sm" onClick={() => step(at >= layers.length - 1 ? -1 : at + 1)}>{at < 0 ? "Walk through" : at >= layers.length - 1 ? "Show all" : "Next"}</button>
          <span className="micro">{at < 0 ? `${layers.length} layers` : `${at + 1} of ${layers.length}`}</span>
        </div>
      </div>
      <div className="vw-say" role="status">{at < 0 ? "Business processes on top, technology underneath. Walk through to present one layer at a time." : layers[at].say}</div>
      <div className="vw-layers">
        {layers.map((l, i) => (
          <div key={l.id} className={`vw-layer ${l.id === "biz" ? "biz" : ""}${at >= 0 && i !== at ? " dim" : ""}${i === at ? " on" : ""}`} onClick={() => setAt(i)}>
            <b>{l.name}</b>
            <div className="vw-items">{l.items.map((x) => <span key={x}>{x}</span>)}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
