import { useEffect, useState } from "react";
import { EmptyState } from "./PageState";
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

type Totals = ReturnType<typeof usageTotals>;
interface Slice { name: string; value: number; color: string; shown: string }

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** "2026-12-03" -> "Dec 3". */
export const fmtDay = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("en-CA", { month: "short", day: "numeric" });

export interface SpendWindow {
  /** One entry per calendar day, oldest first, days without runs at 0. */
  days: { day: string; cost: number; tokens: number }[];
  /** Estimated USD over the window. */
  total: number;
  peak: { day: string; cost: number } | null;
  activeDays: number;
}

/** The last `span` calendar days ending today, from the same per-day sums as before (costByDay). */
export function spendWindow(history: Run[], now = Date.now(), span = 30): SpendWindow {
  const byDay = new Map(costByDay(history).map((d) => [d.day, d]));
  const days = Array.from({ length: span }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - (span - 1 - i));
    const key = dayKey(d);
    return byDay.get(key) ?? { day: key, cost: 0, tokens: 0 };
  });
  const total = days.reduce((s, d) => s + d.cost, 0);
  const top = days.reduce<SpendWindow["days"][number] | null>((m, d) => (d.cost > 0 && (!m || d.cost > m.cost) ? d : m), null);
  return { days, total, peak: top && { day: top.day, cost: top.cost }, activeDays: days.filter((d) => d.cost > 0).length };
}

/** The page headline (spec: "Estimated AI spend: CA$106.46 over 30 days, peak CA$17.52 on <date>."), from the data. */
export function usageHeadline(w: SpendWindow, runs: number): string {
  if (!w.peak) return runs ? `No estimated AI spend in the last ${w.days.length} days across ${runs} saved run${runs === 1 ? "" : "s"}.` : "No AI spend yet: no runs saved in this project.";
  return `Estimated AI spend: ${cad(w.total)} over ${w.days.length} days, peak ${cad(w.peak.cost)} on ${fmtDay(w.peak.day)}.`;
}

/** A small donut: its geometry is the sum of the slices shown, the centre says what that sum is, with its unit. */
function Donut({ parts, size = 128, thickness = 15, centre, unit, label }: { parts: Slice[]; size?: number; thickness?: number; centre: string; unit: string; label: string }) {
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const sum = parts.reduce((s, p) => s + Math.max(0, p.value), 0);
  let acc = 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} style={{ flex: "none" }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--bd-line)" strokeWidth={thickness} />
      {sum > 0 &&
        parts.map((p) => {
          const frac = Math.max(0, p.value) / sum;
          const el = <circle key={p.name} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth={thickness} strokeDasharray={`${frac * c} ${c}`} strokeDashoffset={-acc * c} transform={`rotate(-90 ${size / 2} ${size / 2})`} />;
          acc += frac;
          return el;
        })}
      <text x={size / 2} y={size / 2 + 2} textAnchor="middle" className="usg-donut-total">{centre}</text>
      <text x={size / 2} y={size / 2 + 18} textAnchor="middle" className="usg-donut-unit">{unit}</text>
    </svg>
  );
}

const SLICE_COLORS = ["#ff9e2c", "#f5c542", "#38bdf8", "#4ade80", "#a78bfa", "#a3a3a3"];

/** Legend rows: swatch, full name, value with its unit, share. */
function Legend({ parts }: { parts: Slice[] }) {
  const sum = parts.reduce((s, p) => s + Math.max(0, p.value), 0);
  return (
    <ul className="usg-legend">
      {parts.map((p) => (
        <li key={p.name}>
          <i style={{ background: p.color }} aria-hidden="true" />
          <span>{p.name}</span>
          <b>{p.shown}</b>
          <em>{pct(p.value, sum)}%</em>
        </li>
      ))}
    </ul>
  );
}

/** Where the tokens go: input, output and cached input. */
function TokenMix({ totals }: { totals: Totals }) {
  const parts: Slice[] = [
    { name: "Input", value: totals.input, color: SLICE_COLORS[0], shown: `${compact(totals.input)} tokens` },
    { name: "Output", value: totals.output, color: SLICE_COLORS[1], shown: `${compact(totals.output)} tokens` },
    { name: "Cached input", value: totals.cacheRead, color: SLICE_COLORS[2], shown: `${compact(totals.cacheRead)} tokens` },
  ];
  const sum = totals.input + totals.output + totals.cacheRead;
  if (sum <= 0) return null;
  const top = [...parts].sort((a, b) => b.value - a.value)[0];
  return (
    <figure className="usg-card">
      <figcaption>{top.name} is {pct(top.value, sum)}% of all tokens read and written</figcaption>
      <div className="usg-donut-row">
        <Donut parts={parts} centre={compact(sum)} unit="tokens" label={`Token mix: ${parts.map((p) => `${p.name} ${p.shown}`).join(", ")}`} />
        <Legend parts={parts} />
      </div>
      <p className="usg-note">Cached input is read from the provider's cache and priced below fresh input.</p>
    </figure>
  );
}

/** Cost by model: which model the spend went to. */
function ModelCost({ models }: { models: Totals["models"] }) {
  const total = models.reduce((s, m) => s + m.cost, 0);
  if (!models.length || total <= 0) return null;
  const parts: Slice[] = models.map((m, i) => ({ name: modelName(m.model), value: m.cost, color: SLICE_COLORS[i % SLICE_COLORS.length], shown: cad(m.cost) }));
  return (
    <figure className="usg-card">
      <figcaption>{parts[0].name} carries {pct(models[0].cost, total)}% of estimated spend</figcaption>
      <div className="usg-donut-row">
        <Donut parts={parts} centre={cad(total).replace("CA$", "$")} unit="CA$ est." label={`Estimated cost by model: ${parts.map((p) => `${p.name} ${p.shown}`).join(", ")}`} />
        <Legend parts={parts} />
      </div>
    </figure>
  );
}

/** Bars for the last 30 calendar days in CA$ at the live rate, with a CA$ axis and dated x axis. */
function CostOverTime({ w }: { w: SpendWindow }) {
  if (!w.peak) return null;
  const max = w.peak.cost;
  const W = 680, H = 150, L = 64, B = 22;
  const bw = (W - L) / w.days.length;
  const y = (v: number) => H - (v / max) * H + 6;
  return (
    <figure className="usg-card usg-trend">
      <figcaption>
        Spend peaked at {cad(max)} on {fmtDay(w.peak.day)}; {w.activeDays} of {w.days.length} days had any spend
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H + B + 6}`} role="img" aria-label={`Estimated cost per day in Canadian dollars for the last ${w.days.length} days; peak ${cad(max)} on ${fmtDay(w.peak.day)}`}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={L} x2={W} y1={y(max * f)} y2={y(max * f)} className="usg-grid" />
            <text x={L - 8} y={y(max * f) + 4} textAnchor="end" className="usg-axis">{cad(max * f)}</text>
          </g>
        ))}
        {w.days.map((d, i) => {
          const bh = d.cost > 0 ? Math.max(2, (d.cost / max) * H) : 0;
          return (
            <g key={d.day}>
              {bh > 0 && (
                <rect className={d.day === w.peak!.day ? "usg-bar peak" : "usg-bar"} x={L + i * bw + 2} y={H + 6 - bh} width={Math.max(2, bw - 4)} height={bh} rx={2}>
                  <title>{`${fmtDay(d.day)}: ${cad(d.cost)} · ${compact(d.tokens)} tokens`}</title>
                </rect>
              )}
              {((i % 7 === 0 && i < w.days.length - 4) || i === w.days.length - 1) && <text x={i === w.days.length - 1 ? W : L + i * bw + bw / 2} y={H + B} textAnchor={i === w.days.length - 1 ? "end" : "middle"} className="usg-axis">{fmtDay(d.day)}</text>}
            </g>
          );
        })}
      </svg>
      <p className="usg-note">Y axis: estimated CA$ per day at {fxNote(usdCadRate())}. Hover a bar for the day's tokens.</p>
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

/** The Usage tab: four KPI tiles with their so-what, the spend trend and chat table left, token and model mix right. */
function UsageTab({ chats, totals, w, onOpenChat }: { chats: ChatUsage[]; totals: Totals; w: SpendWindow; onOpenChat: Props["onOpenChat"] }) {
  if (!chats.length) return <EmptyState title="No usage yet." next="Ask something in the Console; each finished run appears here with its tokens and estimated cost." />;
  const top = totals.models[0];
  const modelTotal = totals.models.reduce((s, m) => s + m.cost, 0);
  return (
    <>
      <div className="bd-kpis">
        <div className="bd-kpi">
          <small>Estimated spend, last {w.days.length} days</small>
          <b>{cad(w.total)}</b>
          <p>Average {cad(w.total / w.days.length)} a day; the provider's console is the bill of record.</p>
        </div>
        <div className="bd-kpi">
          <small>Runs saved</small>
          <b>{n(totals.runs)} <span>in {n(totals.chats)} chat{totals.chats === 1 ? "" : "s"}</span></b>
          <p>{totals.runs ? `${cad(totals.cost / totals.runs)} per run on average, at list price.` : "No runs yet."}</p>
        </div>
        <div className="bd-kpi">
          <small>Tokens, input + output</small>
          <b>{compact(totals.total)}</b>
          <p>{compact(totals.input)} input, {compact(totals.output)} output; {compact(totals.cacheRead)} more read from cache at a lower price.</p>
        </div>
        <div className="bd-kpi">
          <small>Top model by spend</small>
          <b>{top ? modelName(top.model) : "None yet"}</b>
          <p>{top && modelTotal > 0 ? `${pct(top.cost, modelTotal)}% of estimated spend (${cad(top.cost)}).` : "Model routing shows here once a live run finishes."}</p>
        </div>
      </div>
      <div className="usg-body">
        <div className="usg-col">
          {w.peak ? <CostOverTime w={w} /> : <EmptyState title={`No estimated spend in the last ${w.days.length} days.`} next="Demo runs and runs saved before model routing cost nothing, so they add no bars." />}
          <div className="usg-card usg-table">
            <p className="usg-cap">Tokens by chat, newest first. Open a row for its runs.</p>
            <div className="usg-scroll">
              <ChatTable chats={chats} onOpenChat={onOpenChat} />
            </div>
          </div>
        </div>
        <div className="usg-col">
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
function BillingTab({ totals }: { totals: Totals }) {
  const [email, setEmail] = useState(() => localStorage.getItem("volt.billing.email") ?? "");
  const setEmail2 = (v: string) => {
    setEmail(v);
    localStorage.setItem("volt.billing.email", v.trim());
  };
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const plans = [
    { name: "Demo", basis: "No model spend", what: "Routing, screens and tools are real; the written analysis is simulated. For walkthroughs and training.", current: false },
    { name: "Pay-as-you-go", basis: "List price per token", what: "Every step runs on the live models and is billed by the provider's console. VOLT estimates the spend on this page.", current: true },
    { name: "Enterprise", basis: "Your keys, your infra", what: "The same console on your own cloud deployment with your model gateway and keys; chats and knowledge stay in your tenant.", current: false },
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
        <span className="muted">VOLT is deployed from its own repository; Enterprise is your deployment, not a tier VOLT sells.</span>
      </div>
    </div>
  );
}

export function Usage({ history, onOpenChat, tab = "usage" }: Props) {
  const [active, setActive] = useState<"usage" | "billing">(tab);
  useEffect(() => setActive(tab), [tab]);
  const chats = chatUsage(history);
  const totals = usageTotals(chats);
  const w = spendWindow(history);
  return (
    <div className="bd usg">
      <div className="usg-top">
        <header className="bd-head">
          <p className="bd-eyebrow">Admin · Usage &amp; billing</p>
          <h1 className="bd-headline">{usageHeadline(w, totals.runs)}</h1>
          <p className="bd-caption">
            From the runs saved in this project (the last 30). Estimated at list price for the model that served each step, at {fxNote(usdCadRate())}.
          </p>
        </header>
        <div className="bd-tabs" role="tablist" aria-label="Usage and billing">
          <button role="tab" aria-selected={active === "usage"} className={active === "usage" ? "on" : ""} onClick={() => setActive("usage")}>
            Usage
          </button>
          <button role="tab" aria-selected={active === "billing"} className={active === "billing" ? "on" : ""} onClick={() => setActive("billing")}>
            Billing
          </button>
        </div>
      </div>
      {active === "usage" ? <UsageTab chats={chats} totals={totals} w={w} onOpenChat={onOpenChat} /> : <BillingTab totals={totals} />}
    </div>
  );
}
