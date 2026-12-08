import { useCallback, useEffect, useState } from "react";
import { errText } from "../netGuard";

/**
 * The model risk register, and the runs behind it.
 *
 * The Intelligence layer claimed two gaps: agent runs were not traced, and no model risk register
 * was wired to the agent catalogue. This panel is the wire. It reads the register the generator
 * built from the agent files, shows each agent's stated authority, rating and unrun evaluations, and
 * runs one for real: the run comes back with the steps it took, the rows it read, the files it cites
 * and whether it completed or refused.
 *
 * Nothing here is decorative. A refused run is shown with the field it says is missing, because that
 * refusal is the behaviour a register wants proved, and a plausible number would have been the
 * failure this screen exists to catch.
 */

interface Evaluation {
  name: string;
  tests: string;
  status: string;
  evidence: string | null;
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
  exposure: Record<string, number>;
  risk: { rating: string; basis: string };
  approval: { status: string; approved_for: string; approved_by: string | null; what_approval_would_need: string[] };
  evaluations: Evaluation[];
  monitoring: Record<string, string | boolean>;
  limitations: string[];
}

interface Register {
  generated: string;
  counts: Record<string, number>;
  agents: Agent[];
  note: string;
  audit: { ok: boolean; problems: string[] };
}

interface Step {
  n: number;
  step: string;
  tool: string;
  input: string;
  output: string;
  ms: number;
}

interface Run {
  id: string;
  agent: string;
  agent_label: string;
  requested_by: string;
  requested_by_source: string;
  started_at: string;
  status: "completed" | "refused";
  verdict: string;
  steps: Step[];
  cites: { label: string; from: string }[];
  proposal: { work_item: string; outcome: string; state: string } | null;
  approvals: { attempted: boolean; note: string };
  human_review: { required: boolean; state: string };
  findings: Record<string, unknown>;
}

interface Runs {
  storage: string;
  total: number;
  keep: number;
  runs: Run[];
}

const RUNNABLE = new Set(["agent:recon", "agent:variance", "agent:journal-entry"]);

const when = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toISOString().slice(11, 19);
};

export function ModelRisk({ actingAs, onAfterRun }: { actingAs: string; onAfterRun?: () => void }) {
  const [register, setRegister] = useState<Register | null>(null);
  const [runs, setRuns] = useState<Runs | null>(null);
  const [open, setOpen] = useState("agent:recon");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState<{ kind: "ok" | "no"; text: string } | null>(null);
  const [expanded, setExpanded] = useState("");

  const headers = actingAs ? { "x-volt-actor": actingAs } : undefined;

  const load = useCallback(async () => {
    const [registryResult, runsResult] = await Promise.allSettled([
      fetch("/api/model-risk/registry", { headers }).then((r) =>
        r.ok ? r.json() : Promise.reject(new Error(`register: HTTP ${r.status}`)),
      ),
      fetch("/api/model-risk/runs", { headers }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`runs: HTTP ${r.status}`)))),
    ]);
    if (registryResult.status === "fulfilled") setRegister(registryResult.value as Register);
    if (runsResult.status === "fulfilled") {
      const body = runsResult.value as Runs;
      setRuns(body);
      if (body.runs.length > 0 && !expanded) setExpanded(body.runs[0].id);
    }
  }, [actingAs, expanded]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (agent: Agent) => {
    setBusy(agent.id);
    setNotice(null);
    try {
      const response = await fetch(`/api/model-risk/${agent.id}/run`, {
        method: "POST",
        // The same claimed identity the rest of the panel sends, so the run is attributed to the
        // actor the server will report rather than to nobody.
        headers: { "Content-Type": "application/json", ...(actingAs ? { "x-volt-actor": actingAs } : {}) },
        body: JSON.stringify({ actor: actingAs }),
      });
      const body = (await response.json()) as { ok?: boolean; run?: Run; error?: string };
      if (response.ok && body.run) {
        setExpanded(body.run.id);
        setNotice({
          kind: body.run.status === "completed" ? "ok" : "no",
          text: `${body.run.id} ${body.run.status}: ${body.run.verdict}`,
        });
        await load();
        onAfterRun?.();
      } else {
        setNotice({ kind: "no", text: body.error ?? `HTTP ${response.status}` });
      }
    } catch (failure) {
      setNotice({ kind: "no", text: errText(failure) });
    } finally {
      setBusy("");
    }
  };

  if (!register) return <p className="pv-skeleton">Reading the model risk register…</p>;

  const selected = register.agents.find((agent) => agent.id === open) ?? register.agents[0];
  const unrun = register.agents.reduce((sum, agent) => sum + agent.evaluations.length, 0);

  return (
    <div className="mr">
      <div className="mr-head">
        <h3 className="gv-head">Model risk register</h3>
        <span className={register.audit.ok ? "gv-chain ok" : "gv-chain no"}>
          {register.audit.ok ? "hash-checked against every agent file" : `register problem: ${register.audit.problems[0]}`}
        </span>
        <span className="mr-counts">
          {register.counts.agents} agents · {register.counts.not_approved} not approved · {register.counts.high} high risk ·{" "}
          {register.counts.evaluations_run} of {unrun} evaluations run
        </span>
      </div>

      <ul className="mr-agents">
        {register.agents.map((agent) => (
          <li key={agent.id} className={open === agent.id ? "on" : ""}>
            <button type="button" className="mr-pick" onClick={() => setOpen(agent.id)} aria-pressed={open === agent.id}>
              <span className="mr-name">{agent.name}</span>
              <span className={`mr-chip ${agent.risk.rating}`}>{agent.risk.rating} risk</span>
              <span className="mr-chip no">{agent.approval.status}</span>
            </button>
            <span className="mr-may">may {agent.authority.can.join(" · ")}, may not {agent.authority.may_not.join(" · ")}</span>
            <button
              type="button"
              className="mr-run"
              onClick={() => void run(agent)}
              disabled={busy !== "" || !RUNNABLE.has(agent.id)}
              title={RUNNABLE.has(agent.id) ? `Run ${agent.name} as ${actingAs}` : `${agent.name} has no runner in this build`}
            >
              {busy === agent.id ? "Running…" : RUNNABLE.has(agent.id) ? "Run" : "No runner"}
            </button>
          </li>
        ))}
      </ul>

      {notice && <p className={`gv-notice ${notice.kind}`}>{notice.text}</p>}

      <div className="mr-detail">
        <div>
          <span className="mr-label">Why it is rated {selected.risk.rating}</span>
          <p>{selected.risk.basis}</p>
          <span className="mr-label">What it would need before approval</span>
          <ul className="mr-needs">
            {selected.approval.what_approval_would_need.map((need) => (
              <li key={need}>{need}</li>
            ))}
          </ul>
          <span className="mr-label">Evaluations</span>
          <ul className="mr-evals">
            {selected.evaluations.map((test) => (
              <li key={test.name} title={test.tests}>
                <span className={`mr-chip ${test.status === "not run" ? "no" : "ok"}`}>{test.status}</span>
                {test.name}
              </li>
            ))}
          </ul>
          <p className="mr-foot">
            {selected.file} · sha256 {selected.sha256.slice(0, 12)}… · {selected.declared_model} ·{" "}
            {selected.exposure.reconciliations.toLocaleString()} reconciliations, {selected.exposure.variances} variances in reach
          </p>
        </div>
      </div>

      <div className="mr-runs">
        <h3 className="gv-head">
          Runs <span className="mr-counts">{runs ? `${runs.total} kept, ${runs.storage}` : "reading"}</span>
        </h3>
        {runs && runs.total === 0 && <p className="gv-empty">No run yet. Run an agent above and every step it takes appears here.</p>}
        {runs && runs.total > 0 && (
          <ul className="mr-runlist">
            {runs.runs.map((row) => (
              <li key={row.id} className={expanded === row.id ? "on" : ""}>
                <button type="button" className="mr-runhead" onClick={() => setExpanded(expanded === row.id ? "" : row.id)} aria-expanded={expanded === row.id}>
                  <span className="mr-seq">{row.id}</span>
                  <span className={`mr-chip ${row.status === "completed" ? "ok" : "no"}`}>{row.status}</span>
                  <span className="mr-agent">{row.agent_label}</span>
                  <span className="mr-verdict" title={row.verdict}>
                    {row.verdict}
                  </span>
                  <span className="mr-when">
                    {when(row.started_at)} · {row.steps.length} steps
                  </span>
                </button>
                {expanded === row.id && (
                  <div className="mr-trace">
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">#</th>
                          <th scope="col">Step</th>
                          <th scope="col">Read</th>
                          <th scope="col">What it concluded</th>
                        </tr>
                      </thead>
                      <tbody>
                        {row.steps.map((step) => (
                          <tr key={step.n}>
                            <td className="mr-step-n">{step.n}</td>
                            <td>
                              {step.step}
                              <span className="mr-tool">{step.tool}</span>
                            </td>
                            <td className="mr-in">{step.input}</td>
                            <td>{step.output}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="mr-tracefoot">
                      <span>
                        Requested by {row.requested_by} ({row.requested_by_source})
                      </span>
                      <span>{row.approvals.note}</span>
                      <span>
                        Human review: {row.human_review.required ? "required" : "not required"}, {row.human_review.state}
                      </span>
                      {row.proposal && (
                        <span>
                          Proposal: {row.proposal.work_item} {row.proposal.outcome}
                        </span>
                      )}
                    </div>
                    <ul className="mr-cites">
                      {row.cites.map((cite) => (
                        <li key={cite.label}>
                          <code>{cite.from}</code>
                          <span>{cite.label}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
