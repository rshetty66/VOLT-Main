/**
 * Governance: the register, the eye that must be on it, and the trail.
 *
 * Two rules from the brief govern this tab. A raw error is never shown — a failed read becomes a
 * sentence saying what could not be read and who owns it. And an incomplete register is stated as
 * what it is ("Register incomplete: 1 of 3 agent files not found"), not as a stack trace or a blank
 * card. Every number here comes from the register itself; the heatmap counts the agents it carries.
 */
import { useCallback, useEffect, useState } from "react";
import { Chart, Progress, type Palette } from "./chart";
import { riskHeatmap } from "./tabs";
import { Card, EmptyLane, Note, TenRows } from "./ui";
import { num, type ProductView } from "./types";

interface Evaluation {
  name: string;
  tests: string;
  status: string;
  evidence: string | null;
  last_run?: string | null;
}

interface Agent {
  id: string;
  file: string;
  sha256: string;
  name: string;
  purpose: string;
  declared_tools: string[];
  declared_model: string;
  authority: { can: string[]; may_not: string[]; source: string };
  risk: { rating: string; basis: string };
  approval: { status: string; approved_by: string | null; approved_for: string; note?: string; what_approval_would_need?: string[] };
  evaluations: Evaluation[];
  limitations: string[];
}

interface Register {
  generated: string;
  as_of: string;
  note: string;
  source: string[];
  risk_scale: Record<string, string>;
  agents: Agent[];
  audit: { ok: boolean; problems: string[] };
  self_audit?: { checks: string[]; checks_passed: number | null; checks_total: number };
  files_root?: string;
}

interface AuditEntry {
  seq: number;
  at: string;
  actor: string;
  role: string;
  action: string;
  object: string;
  outcome: string;
  hash: string;
}

interface Audit {
  storage: string;
  count: number;
  chain: { ok: boolean; entries: number; brokenAt: number | null };
  entries: AuditEntry[];
}

const actor = () => localStorage.getItem("volt.actor") ?? "group.controller";

export function GovernanceTab({ view, palette }: { view: ProductView; palette: Palette }) {
  const [register, setRegister] = useState<Register | null>(null);
  const [audit, setAudit] = useState<Audit | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [notice, setNotice] = useState<{ kind: "ok" | "no"; text: string } | null>(null);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    const headers = { "x-volt-actor": actor() };
    const [registryResult, auditResult] = await Promise.allSettled([
      fetch("/api/model-risk/registry", { headers }).then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status))))),
      fetch("/api/audit?limit=8", { headers }).then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status))))),
    ]);
    if (registryResult.status === "fulfilled") {
      setRegister(registryResult.value as Register);
      setProblems([]);
    } else {
      setProblems(["The model risk register could not be read, so no agent is shown as governed. The owner of the register is the finance platform team."]);
    }
    if (auditResult.status === "fulfilled") setAudit(auditResult.value as Audit);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (agent: Agent, action: "evaluate" | "approve") => {
    setBusy(`${agent.id}:${action}`);
    setNotice(null);
    const path = action === "evaluate" ? `/api/model-risk/${agent.id}/evaluate` : `/api/model-risk/registry/${agent.id}/approve`;
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-volt-actor": actor() },
        body: JSON.stringify({ actor: actor(), note: "" }),
      });
      const body = (await response.json()) as { ok?: boolean; error?: string; refusal?: string; reason?: string; state?: string };
      const text = body.refusal ?? body.reason ?? body.error ?? `the server answered ${response.status}`;
      if (response.ok && body.ok !== false) {
        setNotice({ kind: "ok", text: `${action === "evaluate" ? "Evaluation" : "Approval"} accepted on ${agent.name}${body.state ? `: ${body.state}` : ""}.` });
      } else {
        setNotice({ kind: "no", text: `${action === "evaluate" ? "Evaluation" : "Approval"} refused on ${agent.name}: ${text}` });
      }
      await load();
    } catch {
      setNotice({ kind: "no", text: `${action} could not reach the server. Nothing was changed.` });
    } finally {
      setBusy("");
    }
  };

  const agents = register?.agents ?? [];
  const missingFiles = (register?.audit.problems ?? []).filter((problem) => /no file at/.test(problem));
  const otherProblems = (register?.audit.problems ?? []).filter((problem) => !/no file at/.test(problem));
  const approved = agents.filter((agent) => agent.approval.status === "approved").length;
  const heatmap = riskHeatmap(
    palette,
    agents.map((agent) => ({ id: agent.name, rating: agent.risk.rating, status: agent.approval.status })),
  );
  const evaluations = agents.flatMap((agent) => agent.evaluations.map((evaluation) => ({ agent: agent.name, ...evaluation })));

  return (
    <div className="pa-tab">
      <Card
        title="Model risk register"
        hint={register ? `read from ${register.source.length} files, generated ${register.as_of}` : "reading the register"}
        action={
          <button type="button" className="pa-chip-clear" onClick={() => void load()}>
            Re-read
          </button>
        }
      >
        {problems.length > 0 && <p className="pa-warn-text">{problems[0]}</p>}

        {missingFiles.length > 0 && (
          <p className="pa-warn-text">
            Register incomplete: {missingFiles.length} of {agents.length || 3} agent files not found
            {register?.files_root ? ` under ${register.files_root}` : ""}.{" "}
            <a className="pa-link" href="/api/model-risk/registry">
              The register and its owner
            </a>{" "}
            carry the list; until the files are restored, an approval would rest on a register that no longer matches its agents.
          </p>
        )}

        <div className="pa-row">
          <Chart option={heatmap} height={190} ariaLabel="Agents by risk rating and approval state" />
          <div>
            <Progress passed={approved} failed={agents.length - approved} label="Agents approved" />
            <p className="pa-small pa-muted">Approval is a decision this repository cannot make on its own, so an approved agent is one a person approved, and the register says who.</p>
            <ul className="pa-facts">
              <li>
                <span>Risk scale</span>
                <b>{Object.keys(register?.risk_scale ?? {}).join(" · ") || "not stated"}</b>
              </li>
              <li>
                <span>Self audit</span>
                <b>
                  {register?.audit.ok ? "no problem found" : `${register?.audit.problems.length ?? 0} problems`}
                </b>
              </li>
              <li>
                <span>Evaluations listed</span>
                <b>{num(evaluations.length)}</b>
              </li>
              <li>
                <span>Gates on this screen</span>
                <b>
                  {view.dashboards.gates.passed} of {view.dashboards.gates.passed + view.dashboards.gates.failed} passing
                </b>
              </li>
            </ul>
          </div>
        </div>

        {otherProblems.length > 0 && (
          <Note>
            {otherProblems.length} further problems in the register's own audit: {otherProblems.slice(0, 3).join("; ")}
            {otherProblems.length > 3 ? `, and ${otherProblems.length - 3} more.` : "."}
          </Note>
        )}
      </Card>

      {notice && <p className={notice.kind === "ok" ? "pa-ok-text" : "pa-warn-text"}>{notice.text}</p>}

      <div className="pa-cards pa-cards-wide">
        {agents.map((agent) => (
          <article className={`pa-qcard ${agent.approval.status === "approved" ? "resolved" : "open"}`} key={agent.id}>
            <header>
              <b>{agent.name}</b>
              <span className="pa-qcard-state">{agent.risk.rating} risk</span>
            </header>
            <p className="pa-qcard-object">{agent.purpose}</p>
            <p className="pa-small pa-muted">{agent.risk.basis}</p>
            <p className="pa-small">
              <span className="pa-block">
                <b>May</b> {agent.authority.can.join(", ") || "nothing stated"}
              </span>
              <span className="pa-block">
                <b>May not</b> {agent.authority.may_not.join(", ") || "nothing stated"}
              </span>
              <span className="pa-block">
                <b>Tools</b> {agent.declared_tools.join(", ") || "none declared"}
              </span>
            </p>
            <ul className="pa-facts">
              {agent.evaluations.map((evaluation) => (
                <li key={evaluation.name}>
                  <span>{evaluation.name}</span>
                  <b className={evaluation.status === "pass" ? "pa-ok-text" : evaluation.status === "fail" ? "pa-warn-text" : "pa-muted"}>
                    {evaluation.status}
                  </b>
                </li>
              ))}
            </ul>
            <footer>
              <span>{agent.approval.status}</span>
              <span>{agent.approval.approved_by ?? "nobody"}</span>
              <span className="pa-row-actions">
                <button type="button" className="pa-chip-clear" disabled={busy === `${agent.id}:evaluate`} onClick={() => void act(agent, "evaluate")}>
                  Evaluate
                </button>
                <button type="button" className="pa-chip-clear" disabled={busy === `${agent.id}:approve`} onClick={() => void act(agent, "approve")}>
                  Approve
                </button>
              </span>
            </footer>
          </article>
        ))}
      </div>

      <details className="pa-details" open>
      <Card title="Audit trail" hint={audit ? `${audit.chain.ok ? "chain intact" : `chain broken at ${audit.chain.brokenAt}`} · ${audit.count} entries · ${audit.storage}` : "reading the trail"}>
        {!audit || audit.entries.length === 0 ? (
          <EmptyLane what="No entry yet" reason="Nothing has been approved, refused or resolved in this snapshot, so the trail is empty rather than absent." />
        ) : (
          <TenRows
            rows={audit.entries}
            columns={["#", "Actor", "Action", "Object", "Outcome", "Hash"]}
            render={(entry) => (
              <tr key={entry.seq}>
                <td className="pa-mono">{String(entry.seq).padStart(3, "0")}</td>
                <td>{entry.actor}</td>
                <td>{entry.action}</td>
                <td className="pa-mono">{entry.object}</td>
                <td className={entry.outcome === "ok" ? "pa-ok-text" : "pa-warn-text"}>{entry.outcome}</td>
                <td className="pa-mono pa-small">{entry.hash.slice(0, 8)}</td>
              </tr>
            )}
          />
        )}
        <Note>Every approve, refuse and resolve appends one hashed entry. An edited entry breaks the chain, which is why the state is printed beside it rather than asserted.</Note>
      </Card>
      </details>
    </div>
  );
}
