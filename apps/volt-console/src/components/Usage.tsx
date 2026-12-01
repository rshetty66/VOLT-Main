import { useEffect, useState } from "react";
import type { Run } from "../runState";
import { fxNote } from "../../shared/fx";
import { cad, usdCadRate, chatUsage, compact, costByDay, modelName, modelsLine, modelsOf, usageTotals, type ChatUsage } from "../usage";
import { useSort } from "../useSort";

interface Props {
  history: Run[];
  onOpenChat: (runs: Run[]) => void;
  /** Deep link: the account popover opens this screen straight on Billing. */
  tab?: "usage" | "billing";
}

const n = (v: number) => v.toLocaleString();
const when = (t: number) => new Date(t).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const COLUMNS = {
  chat: (c: ChatUsage) => c.title.toLowerCase(),
  runs: (c: ChatUsage) => c.runs.length,
  input: (c: ChatUsage) => c.input,
  output: (c: ChatUsage) => c.output,
  cached: (c: ChatUsage) => c.cacheRead,
  total: (c: ChatUsage) => c.total,
  last: (c: ChatUsage) => c.lastAt,
};

/** A small donut: one total, its slices labelled beside it, not a card grid. */
function Donut({ parts, size = 132, thickness = 15, total, label }: { parts: { name: string; value: number; color: string }[]; size?: number; thickness?: number; total: number; label: string }) {
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} style={{ flex: "none" }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={thickness} />
      {total > 0 &&
        parts.map((p) => {
          const frac = Math.max(0, p.value) / total;
          const el = <circle key={p.name} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth={thickness} strokeDasharray={`${frac * c} ${c}`} strokeDashoffset={-acc * c} transform={`rotate(-90 ${size / 2} ${size / 2})`} />;
          acc += frac;
          return el;
        })}
      <text x={size / 2} y={size / 2 + 5} textAnchor="middle" className="donut-total">
        {compact(total)}
      </text>
    </svg>
  );
}

const SLICE_COLORS = ["var(--accent)", "var(--gold)", "var(--orange)", "#8c95ae", "#4f8cc9", "#9d7bd8"];
const legend = (parts: { name: string; value: number; color: string; sub?: string }[]) => (
  <ul className="donut-legend">
    {parts.map((p) => (
      <li key={p.name}>
        <i style={{ background: p.color }} aria-hidden="true" />
        <span>
          {p.name}
          {p.sub && <small className="muted"> {p.sub}</small>}
        </span>
        <b>{compact(p.value)}</b>
      </li>
    ))}
  </ul>
);

/** Where the tokens went: input, output and cached, one donut with its legend beside it. */
function TokenMix({ totals }: { totals: ReturnType<typeof usageTotals> }) {
  if (totals.total <= 0) return null;
  const parts = [
    { name: "Input", value: totals.input, color: SLICE_COLORS[0] },
    { name: "Output", value: totals.output, color: SLICE_COLORS[1] },
    { name: "Cached input", value: totals.cacheRead, color: SLICE_COLORS[3] },
  ];
  return (
    <figure className="card usage-chart donut-card">
      <figcaption className="micro">Where the tokens go</figcaption>
      <div className="donut-row">
        <Donut parts={parts} total={totals.total} label={`Token mix: ${compact(totals.input)} input, ${compact(totals.output)} output, ${compact(totals.cacheRead)} cached`} />
        {legend(parts)}
      </div>
      <span className="muted">Cached input is read from the provider's cache and priced below fresh input.</span>
    </figure>
  );
}

/** Cost by model: one donut, the models listed beside it with their share. */
function ModelCost({ models }: { models: { model: string; tokens: number; cost: number }[] }) {
  if (!models.length) return null;
  const parts = models.map((m, i) => ({ name: modelName(m.model), value: Math.round(m.cost * 100), color: SLICE_COLORS[i % SLICE_COLORS.length], sub: cad(m.cost) }));
  return (
    <figure className="card usage-chart donut-card">
      <figcaption className="micro">Estimated cost by model (CAD)</figcaption>
      <div className="donut-row">
        <Donut parts={parts} total={Math.round(models.reduce((s, m) => s + m.cost, 0) * 100)} label="Estimated cost by model" />
        {legend(parts)}
      </div>
    </figure>
  );
}

/** Bars for the last 30 days with spend, in CAD at the live rate; the figure sits on each bar's tooltip. */
function CostOverTime({ history }: { history: Run[] }) {
  const days = costByDay(history).slice(-30);
  // Demo runs cost nothing: no chart until there is spend to show.
  if (!days.some((d) => d.cost > 0)) return null;
  const max = Math.max(...days.map((d) => d.cost));
  const w = 640;
  const h = 140;
  const bw = w / days.length;
  return (
    <figure className="card usage-chart">
      <figcaption className="micro">Estimated cost per day (CAD)</figcaption>
      <svg viewBox={`0 0 ${w} ${h + 18}`} role="img" aria-label={`Estimated cost per day for ${days.length} days`}>
        {days.map((d, i) => {
          const bh = Math.max(1, (d.cost / max) * h);
          return (
            <g key={d.day}>
              <rect className="bar" x={i * bw + 2} y={h - bh} width={Math.max(2, bw - 4)} height={bh} rx={2}>
                <title>{`${d.day}: ${cad(d.cost)} · ${compact(d.tokens)} tokens`}</title>
              </rect>
              {(i === 0 || i === days.length - 1) && <text x={i * bw + bw / 2} y={h + 14} textAnchor="middle">{d.day.slice(5)}</text>}
            </g>
          );
        })}
      </svg>
      <span className="muted">Peak {cad(max)} a day, at {fxNote(usdCadRate())}.</span>
    </figure>
  );
}

const secs = (r: Run) => Math.round(((r.finishedAt ?? r.startedAt) - r.startedAt) / 1000);

/** The chat table: one dense row per chat, its runs behind a click. */
function ChatTable({ chats, onOpenChat }: { chats: ChatUsage[]; onOpenChat: Props["onOpenChat"] }) {
  const max = Math.max(1, ...chats.map((c) => c.total));
  const { rows, header } = useSort<ChatUsage, keyof typeof COLUMNS>(chats, COLUMNS, { key: "last", dir: "desc" });
  const col = (key: keyof typeof COLUMNS, label: string, num = false) => {
    const h = header(key);
    return (
      <span className={num ? "num" : undefined}>
        <button type="button" className="sort-btn" aria-label={`Sort by ${label}${h["aria-sort"] === "none" ? "" : `, ${h["aria-sort"]}`}`} onClick={h.onClick}>{label}{h.marker}</button>
      </span>
    );
  };
  return (
    <div className="card usage-table">
      <div className="usage-head micro">
        {col("chat", "Chat")}
        {col("runs", "Runs", true)}
        {col("input", "Input", true)}
        {col("output", "Output", true)}
        {col("cached", "Cached", true)}
        {col("total", "Share of all tokens")}
      </div>
      {rows.map((c) => (
        <details key={c.id} className="usage-chat">
          <summary className="usage-row">
            <span className="usage-title">
              {c.title}
              <small className="muted">
                {when(c.startedAt)}
                {c.demo ? " · demo (no tokens)" : c.cost > 0 ? ` · est. ${cad(c.cost)}` : ""}
              </small>
              {c.models.length > 0 && <small className="muted">Models: {modelsLine(c.models)}</small>}
            </span>
            <span className="num">{c.runs.length}</span>
            <span className="num">{n(c.input)}</span>
            <span className="num">{n(c.output)}</span>
            <span className="num">{n(c.cacheRead)}</span>
            <span className="usage-bar" title={`${n(c.total)} input + output tokens`}>
              <i style={{ width: `${Math.max(2, (c.total / max) * 100)}%` }} />
              <b>{compact(c.total)}</b>
            </span>
          </summary>
          <div className="usage-runs">
            {c.runs.map((r) => (
              <div key={r.id} className="usage-run">
                <span>
                  {r.prompt.replace(/\s+/g, " ").slice(0, 110)}
                  {r.usage.models && <small className="muted"> · {modelsLine(modelsOf([r]))}</small>}
                </span>
                <span className="num muted">{secs(r)}s</span>
                <span className="num">{n(r.usage.input)}</span>
                <span className="num">{n(r.usage.output)}</span>
                <span className="num">{n(r.usage.cacheRead)}</span>
                <span />
              </div>
            ))}
            <button className="btn sm" onClick={() => onOpenChat(c.runs)}>
              Open this chat
            </button>
          </div>
        </details>
      ))}
    </div>
  );
}

/** The Usage tab: two columns, donuts where the KPI tiles used to be, the dense table beside them. */
function UsageTab({ chats, totals, history, onOpenChat }: { chats: ChatUsage[]; totals: ReturnType<typeof usageTotals>; history: Run[]; onOpenChat: Props["onOpenChat"] }) {
  return (
    <>
      <p className="page-sub">
        {totals.chats} chats · {totals.runs} runs · {compact(totals.input)} input, {compact(totals.output)} output, {compact(totals.cacheRead)} cached. Estimated at list
        price for the model that served each step, at {fxNote(usdCadRate())}; the provider's console shows the actual bill.
      </p>
      <div className="usage-grid">
        <div className="stack">
          <CostOverTime history={history} />
          {chats.length > 0 ? <ChatTable chats={chats} onOpenChat={onOpenChat} /> : <div className="card empty">No usage yet. Finished runs appear here with their tokens.</div>}
        </div>
        <div className="stack">
          <TokenMix totals={totals} />
          <ModelCost models={totals.models} />
        </div>
      </div>
    </>
  );
}

/**
 * The Billing tab, from the app's real billing model: VOLT itself meters nothing - the models are billed by their
 * providers at list price. What the plans below say is what the console actually does in each mode; no invented prices.
 */
function BillingTab({ totals }: { totals: ReturnType<typeof usageTotals> }) {
  const [email, setEmail] = useState(() => localStorage.getItem("volt.billing.email") ?? "");
  const setEmail2 = (v: string) => {
    setEmail(v);
    localStorage.setItem("volt.billing.email", v.trim());
  };
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const plans = [
    { name: "Demo", basis: "No model spend", what: "Routing, screens and tools are real; the written analysis is simulated. For walkthroughs and training.", current: false },
    { name: "Pay-as-you-go", basis: "List price per token", what: "Every step runs on the live models and is billed by the provider's console. VOLT estimates the spend on this page.", current: true },
    { name: "Enterprise", basis: "Your keys, your infra", what: "The same console on your own Render blueprint with your model gateway and keys; chats and knowledge stay in your tenant.", current: false },
  ];
  return (
    <div className="usage-grid">
      <div className="stack">
        <div className="card plan-card">
          <span className="micro">Current plan</span>
          <span className="plan-name">Pay-as-you-go</span>
          <span className="plan-price">
            {cad(totals.cost)}
            <small> est. spend on the {totals.chats} chat{totals.chats === 1 ? "" : "s"} loaded here</small>
          </span>
          <span className="muted">Metered at list price per token by the model provider; VOLT holds no card and bills nothing itself. The provider's console is the bill of record.</span>
        </div>
        <div className="card stack">
          <span className="micro">Billing email</span>
          <div className="row">
            <input
              className="input"
              type="email"
              placeholder="billing@yourfirm.com"
              value={email}
              onChange={(e) => setEmail2(e.target.value)}
              aria-label="Billing email"
            />
            {valid && <span className="muted">saved</span>}
          </div>
          <span className="muted">Where invoice notifications go, kept in this browser only - VOLT's server stores nothing about billing.</span>
          <span className="micro" style={{ marginTop: 8 }}>Payment method</span>
          <span className="row body">
            <i className="pay-dot" aria-hidden="true" /> Metered API billing on the model provider's console
          </span>
          <span className="muted">Add or change the card there; this page reflects what the provider bills, minus nothing.</span>
        </div>
      </div>
      <div className="card stack">
        <span className="micro">Plans</span>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Plan</th>
                <th>Cost basis</th>
                <th>What it adds over the one before</th>
              </tr>
            </thead>
            <tbody>
              {plans.map((p) => (
                <tr key={p.name} className={p.current ? "current" : undefined}>
                  <td>
                    <b>{p.name}</b>
                    {p.current && <small className="muted"> · current</small>}
                  </td>
                  <td>{p.basis}</td>
                  <td>{p.what}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <span className="muted">VOLT is deployed from its own repo (see DEVELOPER.md); Enterprise is your deployment, not a tier VOLT sells.</span>
      </div>
    </div>
  );
}

export function Usage({ history, onOpenChat, tab = "usage" }: Props) {
  const [active, setActive] = useState<"usage" | "billing">(tab);
  useEffect(() => setActive(tab), [tab]);
  const chats = chatUsage(history);
  const totals = usageTotals(chats);
  return (
    <div className="stack">
      <div className="usage-head-row">
        <div>
          <h1 className="page-title">Token usage</h1>
          <p className="page-sub">
            Tokens counted from the runs saved in this project (the last 30; see History), with the billing that follows from them.
          </p>
        </div>
        <div className="tabs" role="tablist" aria-label="Usage and billing">
          <button role="tab" aria-selected={active === "usage"} className={active === "usage" ? "on" : ""} onClick={() => setActive("usage")}>
            Usage
          </button>
          <button role="tab" aria-selected={active === "billing"} className={active === "billing" ? "on" : ""} onClick={() => setActive("billing")}>
            Billing
          </button>
        </div>
      </div>
      {active === "usage" ? <UsageTab chats={chats} totals={totals} history={history} onOpenChat={onOpenChat} /> : <BillingTab totals={totals} />}
    </div>
  );
}
