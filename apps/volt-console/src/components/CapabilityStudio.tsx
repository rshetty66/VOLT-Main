import { useMemo, useState, type CSSProperties } from "react";
import { FINANCE_TAXONOMY, agentCandidate, activities, type ProcessArea } from "../../shared/financeTaxonomy";
import { distinct, handoffs, lines, topValues, type Row } from "../../shared/studio";
import { sourceLabel } from "./FimWorkbench";
import { ZoomPane } from "./ZoomPane";

/**
 * Flows > Capability map as the finance capability & agent studio (wireframe v15, Rakesh 2026-12-10: "remove
 * retained versus shared services", "combine ideas like this"). One list of activities per process area, no
 * sourced vs retained split. Bands: the data path for the selected area (Databricks lineage columns), the seven
 * area cards with agent readiness and data, a process-order variant explorer (agent, person, hand-off), readiness
 * bars, a node inspector and an agent log. Every number is read from the lineage rows or the taxonomy.
 */
export type StudioFlow = Row & { src: string; event: string; fpr: string; rule_dr: string; rule_cr: string; account: string; account_name: string; line: string; fs_line: string; domain: string };
type Overview = { gates: { passed: number; total: number }; journals: { outside_lineage: number } } | null;

const PAL = ["#38bdf8", "#2dd4bf", "#a78bfa", "#f5c542", "#fb923c", "#4ade80", "#7c90e8", "#94a3b8"];
const cvar = (c: string) => ({ ["--c" as string]: c }) as CSSProperties;
const n0 = (v: number) => v.toLocaleString("en-US");
const STAGES: [string, string][] = [["src", "Source systems"], ["event", "Business events"], ["fpr", "Posting rules"], ["account_name", "GL accounts"], ["line", "FIM lines"], ["fs_line", "Statement lines"]];

export function areaStats(a: ProcessArea, flows: StudioFlow[]) {
  const acts = activities(a);
  const rows = flows.filter((f) => a.domains.includes(f.domain));
  const agent = acts.filter(agentCandidate).length;
  return { acts, rows, agent, pct: acts.length ? Math.round((100 * agent) / acts.length) : 0, journals: lines(rows) };
}

/** An area counts as one agents can run today when this share of its activities is agent-ready (the card rule). */
export const READY = 70;

/** The studio headline (board-ready spec 2026-12-11, screen 5), from the readiness numbers, never typed in. */
export function studioHeadline(stats: { a: ProcessArea; pct: number }[]): string {
  const ready = stats.filter((s) => s.pct >= READY);
  const low = [...stats].sort((a, b) => a.pct - b.pct)[0];
  if (!stats.length) return "No finance areas to score yet.";
  if (ready.length === stats.length) return `Agents can run all ${stats.length} finance areas today.`;
  return `Agents can run ${ready.length} of ${stats.length} finance areas today; ${low.a.short} is the biggest gap at ${low.pct}% agent-ready.`;
}

/** At most three short signals for the inspector (replaces the old scrolling agent ticker). */
export function latestSignals(stats: { a: ProcessArea; journals: number; agent: number; acts: string[] }[], flows: StudioFlow[], overview: Overview): { who: string; text: string }[] {
  const totalActs = stats.reduce((t, s) => t + s.acts.length, 0);
  const totalAgent = stats.reduce((t, s) => t + s.agent, 0);
  const gaps = stats.filter((s) => !s.journals).map((s) => s.a.short);
  return [
    { who: "Lineage agent", text: `${n0(lines(flows))} journal lines across ${distinct(flows, "domain")} domains${overview ? `, ${overview.journals.outside_lineage} outside lineage` : ""}.` },
    { who: "Readiness agent", text: `${totalAgent} of ${totalActs} activities pass the agent rule.` },
    { who: "Gap agent", text: gaps.length ? `${gaps.join(", ")} ${gaps.length === 1 ? "has" : "have"} no data in Databricks yet.` : "Every area has data in Databricks." },
  ].slice(0, 3);
}

export type Pane = "areas" | "path" | "variants";

export function CapabilityStudio({ flows, overview, initialPane = "areas" }: { flows: StudioFlow[]; overview: Overview; initialPane?: Pane }) {
  const [areaId, setAreaId] = useState(FINANCE_TAXONOMY[0].id);
  const [stage, setStage] = useState("fpr");
  const [act, setAct] = useState<string | null>(null);
  const [pane, setPane] = useState<Pane>(initialPane);
  const stats = useMemo(() => FINANCE_TAXONOMY.map((a) => ({ a, ...areaStats(a, flows) })), [flows]);
  const i = stats.findIndex((s) => s.a.id === areaId);
  const sel = stats[i];
  const color = PAL[i % PAL.length];
  const totalActs = stats.reduce((t, s) => t + s.acts.length, 0);
  const totalAgent = stats.reduce((t, s) => t + s.agent, 0);
  const label = (k: string, v: string) => (k === "src" ? sourceLabel(v) : v);
  const kinds = sel.acts.map(agentCandidate);
  const PER = 7;
  const top = [...sel.rows].sort((a, b) => b.journals - a.journals)[0];
  const stageLabel = STAGES.find(([k]) => k === stage)?.[1] ?? "";
  const activity = act && sel.acts.includes(act) ? act : null;
  const ranked = [...stats].sort((a, b) => b.pct - a.pct || a.a.short.localeCompare(b.a.short));
  const signals = latestSignals(stats, flows, overview);
  return (
    <div className="st bd">
      <header className="bd-head">
        <p className="bd-eyebrow">Banking · Agent studio · capability map</p>
        <h1 className="bd-headline">{studioHeadline(stats)}</h1>
      </header>
      <div className="st-body">
        <div className="st-col">
          <section className="st-sec st-ready" aria-label="Agent readiness by area">
            <h2>Agent readiness by area <span>share of activities an agent can run · line = {READY}% ready · select an area</span></h2>
            {ranked.map((s) => {
              const j = stats.indexOf(s);
              const on = s.a.id === areaId;
              return (
                <button key={s.a.id} className={`st-rbar${on ? " on" : ""}`} style={cvar(PAL[j % PAL.length])} onClick={() => { setAreaId(s.a.id); setAct(null); }} aria-pressed={on} title={`${s.a.name}: ${s.agent} of ${s.acts.length} activities`}>
                  <span className="st-rname"><b>{s.a.short}</b> {s.a.name}</span>
                  <i><b style={{ width: `${s.pct}%` }} /><u style={{ left: `${READY}%` }} aria-hidden="true" /></i>
                  <em className="bd-num">{s.pct}%</em>
                  <small>{s.agent} of {s.acts.length} · {s.pct >= READY ? "ready" : "gap"}</small>
                </button>
              );
            })}
            <p className="st-mut">Agent-ready = no approve, review, policy or sign-off step. A stated rule, not a benchmark. {totalAgent} of {totalActs} activities pass it.</p>
          </section>
          <section className="st-sec st-pane" aria-label="Studio detail">
            <div className="bd-tabs st-tabs" role="tablist" aria-label="Studio detail">
              {([["areas", `${stats.length} finance process areas`], ["path", `${STAGES.length}-stage data path · ${sel.a.short}`], ["variants", `Variant paths · ${sel.a.short}`]] as const).map(([id, l]) => (
                <button key={id} role="tab" aria-selected={pane === id} className={pane === id ? "on" : ""} onClick={() => setPane(id)}>{l}</button>
              ))}
            </div>
            {pane === "areas" && (
              <>
                    <p className="st-cap">Select an area to see its data path and activities.</p>
                    <div className="st-cards">
                      {stats.map((s, j) => (
                        <button key={s.a.id} className={`st-node st-card${s.a.id === areaId ? " on" : ""}`} style={cvar(PAL[j % PAL.length])} onClick={() => { setAreaId(s.a.id); setAct(null); }} aria-pressed={s.a.id === areaId} title={`${s.a.name} · APQC ${s.a.apqc.map((p) => `${p.id} ${p.name}`).join("; ")}`}>
                          <b style={{ color: PAL[j % PAL.length] }}>{s.a.short}</b>
                          <small>{s.a.name} · APQC {s.a.apqc.map((p) => p.id).join(", ")}</small>
                          <span className="st-chips">
                            <em className={s.pct >= READY ? "g" : "a"}><i aria-hidden="true">{s.pct >= READY ? "✓" : "○"}</i> {s.pct}% ready</em>
                            <em className={s.journals ? "b" : ""}>{s.journals ? "Data in Databricks" : "No data yet"}</em>
                          </span>
                          <small>{s.acts.length} activities · {s.agent} agent · {s.acts.length - s.agent} people</small>
                        </button>
                      ))}
                    </div>
              </>
            )}
            {pane === "path" && (
              <>
                  <p className="st-cap">{sel.a.name}: stages are Databricks lineage columns. Select a stage to see its values in the inspector.</p>
                  <ZoomPane label={`${sel.a.name} data path`} className="st-zoom">
                  <div className="st-pipe" style={{ gridTemplateColumns: `repeat(${STAGES.length}, minmax(0, 1fr))` }}>
                    {STAGES.map(([k, l], j) => (
                      <button key={k} className={`st-node${stage === k ? " on" : ""}`} style={cvar(PAL[j])} onClick={() => { setStage(k); setAct(null); }} aria-pressed={stage === k}>
                        <b>{l}</b>
                        <ul>{topValues(sel.rows, k, 3).map((v) => <li key={v.value}>{label(k, v.value)}</li>)}</ul>
                        <small>{distinct(sel.rows, k)} in {sel.a.short}</small>
                        {j < STAGES.length - 1 && <i className="st-link" style={cvar(PAL[j])} aria-hidden="true" />}
                      </button>
                    ))}
                  </div>
                  </ZoomPane>
                  {!sel.rows.length && <div className="bd-empty"><b>No journals for {sel.a.name} in Databricks yet.</b><p>The data path fills in once this area's lineage domain has journal lines.</p></div>}
              </>
            )}
            {pane === "variants" && (
              <>
                  <p className="st-cap">{sel.a.name} in process order: green = agent, grey = person, amber dashed = hand-off. {sel.acts.length} activities, {handoffs(kinds)} hand-offs.</p>
                  <ZoomPane label={`${sel.a.name} activities`} className="st-zoom">
                  <ol className="st-flowgrid" style={{ gridTemplateColumns: `repeat(${PER}, minmax(0, 1fr))` }} aria-label={`${sel.a.name} activities in process order`}>
                    {sel.acts.map((x, j) => {
                      const r = Math.floor(j / PER), c = j % PER;
                      const back = r % 2 === 1;
                      const last = j === sel.acts.length - 1;
                      const rowEnd = c === PER - 1;
                      const ho = !last && kinds[j + 1] !== kinds[j];
                      const dir = last ? "" : rowEnd ? "down" : back ? "left" : "right";
                      return (
                        <li key={x} style={{ gridRow: r + 1, gridColumn: back ? PER - c : c + 1 }} className={`st-act${kinds[j] ? " ai" : ""}${activity === x ? " on" : ""} ${dir}${ho ? " ho" : ""}`}>
                          <button onClick={() => setAct(x)} aria-pressed={activity === x}>
                            <small>{j + 1} · {kinds[j] ? "Agent" : "Person"}{ho ? " · hand-off next" : ""}</small>
                            <span>{x}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                  </ZoomPane>
              </>
            )}
          </section>
        </div>
        <aside className="st-sec st-insp" aria-label="Node inspector">
          <h2>Node inspector · {sel.a.short} · {activity ? "activity" : stageLabel}</h2>
          {activity ? (
            <>
              <h4>{activity}</h4>
              <p>{agentCandidate(activity) ? "Agent candidate: an agent prepares it and the owner reviews the evidence." : "Stays with a person: it needs judgement (approve, review, policy or sign-off)."}</p>
            </>
          ) : (
            <>
              <h4>{stageLabel} feeding {sel.a.short}</h4>
              {topValues(sel.rows, stage, 6).map((v) => <p key={v.value} className="st-kv"><span>{label(stage, v.value)}</span><b>{sel.journals ? `${Math.round((100 * v.journals) / sel.journals)}%` : ""}</b></p>)}
              {!sel.rows.length && <p className="st-mut">No data in Databricks yet.</p>}
            </>
          )}
          <h4>Data in Databricks</h4>
          {overview && <p className="st-kv"><span>Lineage gates passing</span><b style={{ color: overview.gates.passed === overview.gates.total ? "#4ade80" : "#f5c542" }}>{overview.gates.passed} of {overview.gates.total}</b></p>}
          {sel.a.domains.length ? sel.a.domains.map((d, j) => <p key={d} className="st-kv"><span>{d}</span><b style={{ color: lines(flows.filter((f) => f.domain === d)) ? "#4ade80" : "#a3a3a3" }}>{lines(flows.filter((f) => f.domain === d)) ? "has data" : "no data"}</b></p>) : <p className="st-mut">No lineage domain yet.</p>}
          <h4>Agent readiness</h4>
          <p><b style={{ color: "#4ade80" }}>{sel.agent} of {sel.acts.length}</b> activities can run as agents · {sel.acts.length - sel.agent} stay with people</p>
          {top && (
            <>
              <h4>Trace one number</h4>
              <p className="st-mut">{sourceLabel(top.src)} → {top.event} → {top.fpr} (Dr {top.rule_dr} / Cr {top.rule_cr}) → {top.account} {top.account_name} → {top.fs_line}</p>
            </>
          )}
          <h4>Latest agent signals</h4>
          <ul className="st-signals">
            {signals.map((s) => <li key={s.who} style={cvar(color)}><b>{s.who}:</b> {s.text}</li>)}
          </ul>
        </aside>
      </div>
    </div>
  );
}
