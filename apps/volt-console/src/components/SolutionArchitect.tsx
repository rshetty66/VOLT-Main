import { Fragment, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { errText } from "../netGuard";
import { applySuspense, buildStages, chooserIdeas, money, normalizeLifecycle, orderEvents, rulePreviewRows, shortMoney, stageCaption, stageLegs, stageRuleGroups,
         type Kpi, type Lifecycle, type ProductInfo, type SolutionPayloadV2 } from "../solutionView";
import { ContractBars, Donut, PipeArrow, PostingTable, RuleCards, RuleLines, RulePreview, TraceBar, ZoneGrid, C } from "./SolutionVisuals";
import { SolutionAssistant, type AssistantCtx, type AssistantSuggestions } from "./SolutionAssistant";
import { SolutionDesigner, type DesignerProduct } from "./SolutionDesigner";
import { BenchmarksSection } from "./BenchmarksSection";
import { PipelineDashboard } from "./PipelineDashboard";
import { type Deliverable } from "../exports";
import { DownloadMenu } from "./DownloadMenu";

/** Stage indexes each lifecycle path touches, over the fixed six-stage order of buildStages. */
/** Scenario paths light stages by their event types, not fixed indexes - the stepper is the
 * product's own lifecycle, so its length and order differ per book. */
const PATH_EVENTS: Record<"happy" | "exception" | "failure", string[]> = {
  happy: ["ORIGINATION", "FEE_CHARGE", "DISBURSEMENT", "TRADE_SETTLE", "INTEREST_ACCRUAL", "INTEREST_PAID", "REPAYMENT"],
  exception: ["ECL_UPDATE", "RESERVE_CHANGE", "MTM", "PREMIUM_DUE", "CLAIM_PAID"],
  failure: ["WRITE_OFF", "RECOVERY"],
};

/** The Solution Architect screen: pick one or many products, watch the selected lifecycle stage travel
 * business event -> accounting rules -> GL posting, read the tie as a bar, and keep the VOLT assistant in
 * a docked sidebar (no navigation away). Every figure is the loaded model's; nothing here estimates. */
export function SolutionArchitect() {
  const [tab, setTab] = useState<"pipeline" | "benchmarks" | "architecture" | "designer" | "kpis" | "lineage" | "schema">("pipeline");
  const [data, setData] = useState<SolutionPayloadV2 | null>(null);
  const [error, setError] = useState("");
  const [catalog, setCatalog] = useState<ProductInfo[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [focus, setFocus] = useState("");
  const [stage, setStage] = useState(0);
  const [contract, setContract] = useState("");
  const [kpiCat, setKpiCat] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [askNow, setAskNow] = useState<string | null>(null);
  // The assistant column's width, drag-set on its left-edge grip and remembered across visits -
  // wide enough to read as a split screen, never so wide the screen loses its content column.
  const [chatWidth, setChatWidth] = useState<number | null>(() => {
    const v = Number(localStorage.getItem("volt.archChatWidth"));
    return Number.isFinite(v) && v >= 320 ? v : null;
  });
  const dragChat = (e: ReactPointerEvent) => {
    const el = (e.currentTarget as HTMLElement).parentElement;
    if (!el) return;
    const right = el.getBoundingClientRect().right;
    const clamp = (x: number) => Math.min(Math.max(x, 320), window.innerWidth - 460);
    const move = (ev: PointerEvent) => setChatWidth(clamp(right - ev.clientX));
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      const w = Math.round(clamp(right - ev.clientX));
      setChatWidth(w);
      localStorage.setItem("volt.archChatWidth", String(w));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const resetChatWidth = () => { setChatWidth(null); localStorage.removeItem("volt.archChatWidth"); };
  const toggleWide = () => {
    if (chatWidth != null) { resetChatWidth(); return; }
    const w = Math.max(320, Math.round(Math.min(window.innerWidth * 0.45, window.innerWidth - 460)));
    setChatWidth(w);
    localStorage.setItem("volt.archChatWidth", String(w));
  };
  // Ask buttons do not fire immediately: they open a chooser with three ways to ask (the drilldown
  // question plus two follow-through angles) and a free-text box, then send the chosen one.
  const [ask3, setAsk3] = useState<{ topic: string; ideas: string[] } | null>(null);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [voiceOn, setVoiceOn] = useState(false);
  const [suspense, setSuspense] = useState(false);
  // The lifecycle path overlay: which stages a scenario class touches. null = no path chosen.
  const [path, setPath] = useState<"happy" | "exception" | "failure" | null>(null);
  const keyRef = useRef("");

  // Product catalog once, for the dropdown.
  useEffect(() => {
    void fetch("/api/ledger/products").then(async (r) => {
      const body = (await r.json().catch(() => ({}))) as { enabled?: boolean; products?: ProductInfo[]; error?: string };
      if (!r.ok || body.error) throw new Error(body.error ?? `Could not load products (${r.status})`);
      setCatalog(body.products ?? []);
      if (body.products?.length) {
        setSelected((s) => (s.length ? s : [body.products![0].segment]));
        setFocus((f) => f || body.products![0].segment);
      }
    }).catch((e) => setError(errText(e)));
  }, []);

  const key = selected.join(",");
  useEffect(() => {
    if (!key) return;
    keyRef.current = key;
    const q = new URLSearchParams({ products: key });
    if (contract) q.set("contract", contract);
    void fetch(`/api/ledger/solution?${q}`)
      .then(async (r) => {
        const body = (await r.json().catch(() => ({}))) as SolutionPayloadV2;
        if (!r.ok || body.error) throw new Error(body.error ?? `Could not load (${r.status})`);
        setData(body);
        setError("");
      })
      .catch((e) => setError(errText(e)));
  }, [key, contract]);

  const life: Lifecycle | null = normalizeLifecycle(data?.lifecycles?.[focus] ?? null);
  const events = useMemo(() => orderEvents(life?.events ?? []), [life]);
  const stages = useMemo(() => buildStages(events, life?.event_library ?? [], life?.lifecycle), [events, life]);
  const litStages = useMemo(() => {
    if (!path) return null;
    const types = PATH_EVENTS[path];
    return stages.map((s, i) => (s.types.some((t) => types.includes(t)) ? i : -1)).filter((i) => i >= 0);
  }, [path, stages]);
  const stageIdx = Math.min(stage, stages.length - 1);
  const active = stages.length ? stages[stageIdx] : null;
  const trace = life?.gl_trace ?? null;
  const legsRaw = useMemo(() => (active && life?.contract ? stageLegs(life.contract.journals, active.types) : null), [active, life]);
  const legs = useMemo(() => {
    if (!legsRaw) return null;
    if (!suspense) return legsRaw;
    const parked = applySuspense(legsRaw.rows);
    return { ...legsRaw, rows: parked.rows };
  }, [legsRaw, suspense]);
  const accountNames = useMemo(() => new Map((life?.journal_accounts ?? []).map((a) => [a.account, a.name])), [life]);
  // The stage's own rules from fsdm_d_acct_rule, and the posting shape they would take if the
  // scenario has not fired - the model's definitions, never invented amounts.
  const stageRules = useMemo(() => (active ? stageRuleGroups(life, active.types) : []), [active, life]);
  const preview = useMemo(() => rulePreviewRows(stageRules), [stageRules]);
  const caption = active ? stageCaption(active, life?.product.code ?? "the selected product") : "";
  // Donut data: the event mix (click a slice to open that stage) and the posting mix by GL account
  // (click a slice to ask the assistant what flows through that account).
  const eventMix = useMemo(() => events.map((e) => ({ label: e.event_type, value: e.count })), [events]);
  const postingMix = useMemo(() => {
    const top = life?.journal_accounts.slice(0, 7) ?? [];
    const rest = (life?.journal_accounts ?? []).slice(7);
    const rows = top.map((a) => ({ label: a.account, value: a.debit_minor + a.credit_minor }));
    if (rest.length) rows.push({ label: "other", value: rest.reduce((s, a) => s + a.debit_minor + a.credit_minor, 0) });
    return rows;
  }, [life]);
  // Who the book serves and through which channel it was sold: carrying amount by distribution
  // channel and customer segment, straight from the positions (fsi_d_contract.v_channel, fsi_d_party).
  const channelMix = useMemo(() => (life?.channels ?? []).map((m) => ({ label: m.name, value: m.carrying_minor })), [life]);
  const customerMix = useMemo(() => (life?.customer_segments ?? []).map((m) => ({ label: m.name, value: m.carrying_minor })), [life]);
  const askMix = (dim: string, label: string) =>
    ask(`Break down the ${life?.product.code ?? "selected product"} book by ${dim}${label && label !== "other" ? ` - what drives the ${label} share, and which contracts sit in it?` : "."}`);

  // The picked products drive the designer and the benchmarks: segment, display name and contract family.
  const designerProducts: DesignerProduct[] = useMemo(() => selected.map((seg) => {
    const raw = data?.lifecycles?.[seg];
    return { segment: seg, label: raw?.product?.name ?? raw?.product?.code ?? seg, family: raw?.product?.family ?? "" };
  }), [selected, data]);

  // The architecture story as a VOLT slide deck: book, lifecycle, target architecture, KPIs, mix -
  // every figure read from the loaded model, nothing estimated.
  const architectureDeck = (): Deliverable => {
    const name = life?.product.name ?? life?.product.code ?? "VOLT books";
    const tie = life?.gl_trace;
    const parts: string[] = [
      `## The book at a glance`,
      `${(life?.contract_count ?? 0).toLocaleString("en-US")} ${name} contracts on the ${life?.ledger ?? "FSDM"} ledger. Gross postings ${shortMoney(life?.product_totals?.debits_minor ?? 0, ccy)}; the GL tie is **${tie?.status ?? "n/a"}**${tie ? ` (GL ${money(tie.gl_minor ?? 0)}, instruments ${money(tie.from_instruments_minor ?? 0)})` : ""}; journals ${life?.product_totals?.balanced ? "balance" : "do not balance"}.`,
      `## The product lifecycle`,
      stages.map((s, i) => `${i + 1}. **${s.title}** (${s.sub}): ${s.empty ? "no events fired in the loaded model" : `${s.count.toLocaleString("en-US")} events`}`).join("\n"),
      `## Target architecture`,
      (data?.architecture?.zones ?? []).map((z) => `### ${z.title}\n` +
        z.nodes.map((n) => `- **${n.title}** - ${n.note}${n.datasets.length ? ` (datasets: ${n.datasets.join(", ")})` : ""}`).join("\n") +
        `\n\nControl: ${z.control}`).join("\n\n"),
      `## KPIs this design must carry`,
      (data?.kpis ?? []).slice(0, 8).map((k) => `- **${k.name}** (${k.kpi_id}, ${k.category}): ${k.definition}`).join("\n"),
    ];
    if (channelMix.length) parts.push(`## Channel mix\n${channelMix.map((m) => `- ${m.label}: ${shortMoney(m.value, ccy)}`).join("\n")}`);
    if (customerMix.length) parts.push(`## Customer segments\n${customerMix.map((m) => `- ${m.label}: ${shortMoney(m.value, ccy)}`).join("\n")}`);
    parts.push(`---\n\nSource: the loaded VOLT information model. Every figure is the model's own; no estimates. Generated ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.`);
    return {
      title: `VOLT solution architecture - ${name}`,
      subtitle: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
      markdown: parts.join("\n\n"),
    };
  };
  const categories = useMemo(() => [...new Set((data?.kpis ?? []).map((k) => k.category))], [data]);
  const ccy = "USD";

  const ask = (q: string) => setAsk3({ topic: q, ideas: chooserIdeas(q) });
  const pickIdea = (q: string) => { setAsk3(null); setAskNow(q); setChatOpen(true); };
  // Node and KPI asks carry a {product} template from the ledger; it fills with the focused product,
  // so clicking Profitability while a card book is focused asks about cards, never about mortgages.
  const askFocused = (q: string) => ask(q.replaceAll("{product}", life?.product.code ?? life?.product.segment ?? "the selected product"));

  // Auto-tour: advance the stage while playing.
  useEffect(() => {
    if (!playing || stages.length < 2) return;
    const t = setTimeout(() => setStage((s) => (s + 1) % stages.length), 6000);
    return () => clearTimeout(t);
  }, [playing, stage, stages.length]);

  // Optional narration: browser voices, preferring a female English voice. Off by default.
  useEffect(() => {
    if (!voiceOn || !active || typeof speechSynthesis === "undefined") return;
    const u = new SpeechSynthesisUtterance(caption);
    const vs = speechSynthesis.getVoices();
    const v = vs.find((x) => /female|samantha|zira|jenny|aria|sonia|libby/i.test(x.name)) ?? vs.find((x) => x.lang?.startsWith("en"));
    if (v) u.voice = v;
    u.rate = 1.02;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
    return () => speechSynthesis.cancel();
  }, [voiceOn, caption]);

  // What the sidebar is grounded in: the focused screen's own numbers, compact.
  const ctx: AssistantCtx = useMemo(() => {
    if (!life) return { text: "The Solution Architect screen is open but no product lifecycle has loaded yet." };
    const st = stages.map((s, i) => `${i + 1}. ${s.title}: ${s.events.map((e) => `${e.event_type} x${e.count}`).join(", ")}`).join("\n");
    const kpis = (data?.kpis ?? []).map((k) => `- ${k.name} (${k.unit}): ${k.formula}`).join("\n");
    const stageRuleText = stageRules.map((g) => g.rules.map((r) =>
      `${r.rule_id} (${r.policy}, ${r.note}): ${r.lines.map((l) => `line ${l.seq} ${l.sign > 0 ? "DR" : "CR"} ${l.account} on ${l.basis}`).join("; ")}`).join(" | ")).join("\n") || "none defined for this stage";
    // The full policy-to-rule map: every policy behind this book (including product-wide rules such
    // as the opening balance sheet), who owns it, and exactly which posting rules cite it - so a
    // question like "where does POL-SOX-ICTC drive postings" is answerable from the model, not guessed.
    const policyMap = (life.policies ?? []).map((p) => {
      const cited = (life.acct_rules ?? []).flatMap((g) =>
        g.rules.filter((r) => r.policy === p.policy_id).map((r) => ({ event: g.event_type, ...r })));
      const cites = cited.length
        ? cited.map((r) => `${r.rule_id} [${r.event}, ${r.product === "ALL" ? "all products incl. this one" : r.product}]: ${r.lines.map((l) => `${l.sign > 0 ? "DR" : "CR"} ${l.account}`).join(", ")} - ${r.note}`).join(" | ")
        : "no posting rule in this model cites it";
      return `${p.policy_id} (${p.title}; owner ${p.owner || "unassigned"}; v${p.version}; ${p.jurisdiction}; source ${p.source_org} - ${p.source_ref}; ${p.status}): ${cites}`;
    }).join("\n");
    return {
      summary: `${life.product.code} (${life.product.name ?? "?"}) - stage ${stageIdx + 1}/${stages.length} ${active?.title ?? ""} - GL tie ${trace?.status ?? "n/a"} - ${life.contract_count.toLocaleString("en-US")} contracts`,
      text: `On screen now (VOLT Ledger, ${life.ledger} ledger, all figures from the loaded model):\n` +
        `Product ${life.product.code} (${life.product.name ?? "?"}), segment ${life.product.segment}, treatment ${life.product.treatment ?? "not set"}, ${life.contract_count} contracts.\n` +
        `GL tie ${trace?.account ?? "?"}: status ${trace?.status ?? "n/a"}, GL ${money(trace?.gl_minor ?? 0)}, from instruments ${money(trace?.from_instruments_minor ?? 0)}, untraced ${money(trace?.untraced_minor ?? 0)}.\n` +
        `Map rules: ${life.map_rules.map((r) => `${r.balance_type}->${r.account} ${r.sign > 0 ? "DR" : "CR"}`).join("; ")}.\n` +
        `Accounting rules for the active stage (fsdm_d_acct_rule):\n${stageRuleText}\n` +
        `Stages:\n${st}\n` +
        (life.channels?.length ? `Channels (carrying_minor): ${life.channels.map((m) => `${m.name}=${m.carrying_minor} (${m.contracts} contracts)`).join(", ")}.\n` : "") +
        (life.customer_segments?.length ? `Customer segments (carrying_minor): ${life.customer_segments.map((m) => `${m.name}=${m.carrying_minor} (${m.contracts} contracts)`).join(", ")}.\n` : "") +
        (life.policies?.length ? `Policy index - every policy behind this book and the posting rules that cite it (fsdm_d_policy + fsdm_d_acct_rule):\n${policyMap}\n` : "") +
        (life.contract ? `Selected contract ${life.contract.instrument_id}: ${(life.contract.journals ?? []).length} journals.\n` : "") +
        `KPI catalog (formulas, not computed figures):\n${kpis}`,
    };
  }, [life, stages, trace, data, stageRules]);

  // The assistant's one-click groups: what you would ask about exactly this screen state - the stage
  // in focus, the product, the tie - so "how can I use it" is answered by the chips themselves.
  const assistantSuggestions: AssistantSuggestions[] = useMemo(() => {
    if (!life) return [];
    const p = life.product.code;
    const stage = active?.title ?? "the selected stage";
    return [
      { group: "explain", items: [
        caption ? `Explain in plain words: ${caption}` : `Explain stage ${stageIdx + 1} (${stage}) for ${p}.`,
        `Which event types fire in ${stage} for ${p}, and which accounting rules turn each into journal lines?`,
        `Walk one ${p} contract through ${stage} end to end, from event packet to GL posting.`,
      ] },
      { group: "drill into numbers", items: [
        `Tie out the ${p} book: GL, instruments, untraced - and explain any gap.`,
        `Which contracts and accounts drive the ${p} postings in ${stage}?`,
        `Cut the ${p} book by distribution channel and customer segment: what drives each bucket?`,
      ] },
      { group: "challenge & controls", items: [
        `What should I check or challenge in ${stage} before sign-off - the controls, reconciliations and assumptions?`,
        `What breaks first if a ${p} event matches no accounting rule, and what parks in suspense?`,
        `Which policies govern the ${p} rules, and who approves a change to them?`,
      ] },
      { group: "draft", items: [
        `Draft the ${p} commentary for ${stage}: drivers, offsets, and what changed versus the prior period.`,
        `Draft the reviewer checklist for the ${p} tie-out and the stage ${stageIdx + 1} postings.`,
      ] },
    ];
  }, [life, active, caption, stageIdx]);

  if (error && !data) {
    return (
      <div className="stack">
        <div><h2 className="page-title">Solution architect</h2></div>
        <div className="empty-state">{error}<div style={{ marginTop: 12 }}><button className="btn ghost sm" onClick={() => { setError(""); keyRef.current = ""; setSelected((s) => [...s]); }}>Retry</button></div></div>
      </div>
    );
  }
  if (!catalog.length && !error) return <div className="skeleton-page" />;
  if (!data?.enabled) {
    return (
      <div className="stack">
        <div><h2 className="page-title">Solution architect</h2>
          <p className="page-sub">This screen reads the VOLT Ledger service. Connect the ledger service in the console settings to bring it to life.</p></div>
        <div className="empty-state">The ledger service is not configured, so there is nothing to show - no figures are invented here.</div>
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: chatOpen ? `1fr ${chatWidth ?? 320}px` : "1fr", gap: 14, alignItems: "start" }}>
      <div className="stack" style={{ minWidth: 0 }}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div>
            <h2 className="page-title">Solution architect</h2>
            <p className="page-sub" style={{ margin: 0 }}>Product lifecycle, accounting rules, GL tie, architecture and KPIs - read live from the VOLT Ledger model.</p>
          </div>
          <ProductPicker catalog={catalog} selected={selected} onChange={(segs) => {
            setSelected(segs);
            if (!segs.includes(focus)) setFocus(segs[0] ?? "");
            setStage(0);
          }} />
          {life && <DownloadMenu label="Slides" formats={["slides"]} build={architectureDeck} />}
          <button className={`btn sm${chatOpen ? " primary" : ""}`} onClick={() => setChatOpen(!chatOpen)}>{chatOpen ? "Assistant open" : "VOLT assistant"}</button>
        </div>

        {/* Books at a glance: one card per selected product; click to focus the pipeline. */}
        <div className="section-cards">
          {selected.map((seg) => {
            const l = normalizeLifecycle(data.lifecycles?.[seg] ?? null);
            const err = data.errors?.[seg];
            return (
              <button key={seg} className="section-card" style={{ textAlign: "left", cursor: "pointer", border: seg === focus ? `1px solid ${C.cyan}` : undefined }}
                      onClick={() => { setFocus(seg); setStage(0); }}>
                <div className="micro muted">{seg === focus ? "focused" : "click to focus"}</div>
                {err ? <div style={{ color: C.amber, fontSize: 12 }}>{err}</div>
                  : l ? <>
                    <div><b>{l.product.code}</b> <span className="micro muted">{l.product.treatment ?? "?"}</span></div>
                    <div className="micro muted" style={{ marginTop: 2 }}>{l.contract_count.toLocaleString("en-US")} contracts - tie {l.gl_trace?.status ?? "n/a"} - {l.product_totals?.balanced ? "journals balance" : "journals do not balance"}</div>
                  </> : <div className="micro muted">loading...</div>}
              </button>
            );
          })}
        </div>

        <div className="run-tabs" role="tablist">
          <button role="tab" aria-selected={tab === "pipeline"} onClick={() => setTab("pipeline")}>Pipeline</button>
          <button role="tab" aria-selected={tab === "benchmarks"} onClick={() => setTab("benchmarks")}>Benchmarks</button>
          <button role="tab" aria-selected={tab === "architecture"} onClick={() => setTab("architecture")}>Architecture</button>
          <button role="tab" aria-selected={tab === "designer"} onClick={() => setTab("designer")}>Designer</button>
          <button role="tab" aria-selected={tab === "kpis"} onClick={() => setTab("kpis")}>KPI catalog</button>
          <button role="tab" aria-selected={tab === "lineage"} onClick={() => setTab("lineage")}>Data &amp; lineage</button>
          <button role="tab" aria-selected={tab === "schema"} onClick={() => setTab("schema")}>Schema</button>
        </div>

        {tab === "pipeline" && life && (
          <PipelineDashboard arch={data.architecture} stages={stages} stageIdx={stageIdx}
                             onStage={(i) => { setStage(i); setSuspense(false); }}
                             lit={litStages}
                             life={life} ccy={ccy} shortMoney={shortMoney} stageRules={stageRules}
                             onAsk={ask}>
            {/* Controls: walkthrough playback, narration and the scenario path overlay. */}
            <div className="row" style={{ gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              <button className="btn sm" onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause the walkthrough" : "Play the walkthrough"}>
                {playing ? "❙❙ pause" : "▶ play"}
              </button>
              <button className={`btn sm${voiceOn ? " primary" : ""}`} onClick={() => setVoiceOn(!voiceOn)} title="Narrate the captions with the browser's voice">
                {voiceOn ? "voice on" : "voice off"}
              </button>
              <span className="micro muted">path:</span>
              {([["happy", "The book performs - origination, servicing and accrual post by rule; floating rates reset at the anniversary."],
                 ["exception", "A missed payment re-stages the contract and pushes the allowance through the P&L (stage 05)."],
                 ["failure", "The loss is realised - write-off utilises the allowance, recoveries tracked (stages 05-06)."]] as const).map(([p, note]) => (
                <Fragment key={p}>
                  <button className={`chip click${path === p ? " on" : ""}`} aria-pressed={path === p}
                          onClick={() => setPath(path === p ? null : p)} title={note}>{p} path</button>
                </Fragment>
              ))}
              <span style={{ flex: 1, minWidth: 200, fontSize: 11.5 }}>{caption}</span>
            </div>
            {/* Every KPI and metric the design must carry: the full catalog, one click each. */}
            <details open>
              <summary className="micro muted" style={{ cursor: "pointer", fontSize: 10 }}>
                KPI catalog - all {data.kpis.length} KPIs and metrics this design carries
              </summary>
              <div className="section-cards" style={{ marginTop: 8 }}>
                {data.kpis.map((k) => <KpiCard key={k.kpi_id} k={k} onAsk={askFocused} />)}
              </div>
            </details>
            {/* The book's mix metrics: event, posting, channel and customer cuts, contracts and the GL tie. */}
            <details>
              <summary className="micro muted" style={{ cursor: "pointer", fontSize: 10 }}>
                Book mix - event, posting, channel and customer cuts, largest contracts, GL tie
              </summary>
            <div className="section-cards wide">
              <Card title="Event mix" sub="fct_event - click a slice to open that stage">
                <Donut rows={eventMix} center={{ top: events.reduce((a, e) => a + e.count, 0).toLocaleString("en-US"), sub: "events" }}
                       picked={active && !active.empty ? active.events[0]?.event_type : undefined}
                       onPick={(t) => { const i = stages.findIndex((s) => s.types.includes(t)); if (i >= 0) { setStage(i); setSuspense(false); } }} />
              </Card>
              <Card title="Posting mix" sub="fct_journal by GL account - click a slice to ask the assistant">
                <Donut rows={postingMix}
                       center={{ top: shortMoney((life?.product_totals?.debits_minor ?? 0), ccy), sub: "gross postings" }}
                       onPick={(acct) => ask(acct === "other"
                         ? `Which other GL accounts does ${life?.product.code ?? "the product"} post to besides the main ones, and what flows through them?`
                         : `What flows through GL account ${acct} (${accountNames.get(acct) ?? "account"}) for ${life?.product.code ?? "the product"}, and which map rule sends it there?`)} />
              </Card>
              <Card title="Channel mix" sub="carrying by fsi_d_contract.v_channel - click a slice to dig in">
                {channelMix.length
                  ? <Donut rows={channelMix}
                           center={{ top: shortMoney(channelMix.reduce((a, m) => a + m.value, 0), ccy), sub: "carrying" }}
                           onPick={(label) => askMix("distribution channel", label)} />
                  : <div className="micro muted" style={{ fontSize: 10 }}>The loaded model carries no channel data for this product.</div>}
              </Card>
              <Card title="Customer mix" sub="carrying by fsi_d_party.v_segment - click a slice to dig in">
                {customerMix.length
                  ? <Donut rows={customerMix}
                           center={{ top: shortMoney(customerMix.reduce((a, m) => a + m.value, 0), ccy), sub: "carrying" }}
                           onPick={(label) => askMix("customer segment", label)} />
                  : <div className="micro muted" style={{ fontSize: 10 }}>The loaded model links no customers to this product.</div>}
              </Card>
              <Card title="Largest contracts" sub="click to select for the drilldown">
                <ContractBars rows={life.top_contracts.slice(0, 6)} ccy={ccy} selected={contract}
                              onSelect={(id) => setContract(id === contract ? "" : id)} />
                {contract && life.contract && (
                  <div className="micro muted" style={{ marginTop: 6, fontSize: 10 }}>
                    {life.contract.instrument_id}: {(life.contract.journals ?? []).length} journals on the {life.ledger} ledger.
                    <button className="link-btn" style={{ marginLeft: 6 }} onClick={() => ask(`Walk contract ${life.contract?.instrument_id}: every journal it fired and what changed the allowance.`)}>ask the assistant</button>
                  </div>
                )}
              </Card>
              <Card title="GL tie" sub={`ledger_trace_gl_balance - account ${trace?.account ?? "?"}`}>
                <TraceBar trace={trace} ccy={ccy} />
                <div style={{ marginTop: 8 }}>
                  <button className="btn ghost sm" onClick={() => ask(trace ? `Explain the ${trace.status} tie on account ${trace.account}: GL ${money(trace.gl_minor ?? 0)}, instruments ${money(trace.from_instruments_minor ?? 0)}, untraced ${money(trace.untraced_minor ?? 0)}.` : "What would a tie-out need?")}>Ask about the tie</button>
                </div>
              </Card>
            </div>
            </details>
            {active && (
              <div className="section">
                <div className="section-body">
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 34px 1fr 34px 1.2fr", gap: 8, alignItems: "stretch", marginTop: 10 }}>
                    <PipeCard title="Core banking event" tag="fct_event">
                      {active.events.map((e) => (
                        <div key={e.event_type} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 11, padding: "3px 0", borderBottom: "1px solid var(--line)" }}>
                          <span className="mono">{e.event_type}</span>
                          <span className="mono" style={{ color: C.cyan }}>{e.count.toLocaleString("en-US")}</span>
                        </div>
                      ))}
                      {active.empty ? (
                        <div className="micro" style={{ marginTop: 6, fontSize: 10, color: C.amber }}>
                          {active.inLibrary
                            ? <>Not fired in the loaded model: 0 {active.types[0]?.toLowerCase().replaceAll("_", " ")} events. The rule path in the middle shows what would post.</>
                            : <>Not part of this book&apos;s lifecycle: 0 {active.types[0]?.toLowerCase().replaceAll("_", " ")} events by design - this book re-prices or re-measures through other stages. The rule path in the middle shows what such a posting looks like.</>}
                        </div>
                      ) : (
                        <div className="micro muted" style={{ marginTop: 6, fontSize: 10 }}>
                          {active.events[0]?.first} to {active.events[0]?.last}. {life.contract ? <>Event packet: contract <span className="mono">{life.contract.instrument_id}</span>.</> : "Pick a contract below to see one event's posting."}
                        </div>
                      )}
                    </PipeCard>
                    <PipeArrow label="map" />
                    <PipeCard title="Accounting rules engine" tag={stageRules.length ? `fsdm_d_acct_rule - ${life.ledger}` : `dim_gl_map_rule - ${life.ledger} primary`}>
                      {stageRules.length ? <>
                        <RuleLines groups={stageRules} />
                        <div className="micro muted" style={{ marginTop: 6, fontSize: 10 }}>
                          CoA coupling: {life.map_rules.length} map rules via dim_gl_map_rule. Treatment {life.product.treatment ?? "not set"} - the rule, not the clerk, decides the account.
                          <button className="link-btn" style={{ marginLeft: 6 }} onClick={() => setPolicyOpen(true)}>policy &amp; treatment</button>
                        </div>
                      </> : <>
                        <RuleCards rules={life.map_rules} />
                        <div className="micro muted" style={{ marginTop: 6, fontSize: 10 }}>Treatment {life.product.treatment ?? "not set"}: the rule, not the clerk, decides the account.</div>
                      </>}
                    </PipeCard>
                    <PipeArrow label="post" />
                    <PipeCard title="General ledger posting" tag="fct_journal">
                      {legs && legs.n > 0 ? <>
                        <PostingTable legs={legs.rows} names={accountNames} balanced={legs.balanced} ccy={ccy} />
                        {suspense ? <>
                          <div className="micro" style={{ marginTop: 6, fontSize: 10, color: C.amber }}>
                            Exception simulation [Illus.]: a failed leg parked in {legs.rows.find((r) => r.account === "2999-999") ? "2999-999" : "suspense"} - the books still balance; close is not blocked.
                          </div>
                          <button className="btn sm" style={{ marginTop: 6 }} onClick={() => setSuspense(false)}>Auto-resolve &amp; reclass to GL</button>
                        </> : (
                          <button className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => setSuspense(true)} title="Illustrative: watch the engine park a broken leg in suspense and reclass it back">
                            {suspense ? "exception simulation: on" : "exception simulation: off"}
                          </button>
                        )}
                      </> : preview.length ? <>
                        <RulePreview rows={preview} names={accountNames} />
                        <div className="micro muted" style={{ marginTop: 6, fontSize: 10 }}>
                          The shape comes from the rules; amounts wait for a real event - nothing is simulated here.
                        </div>
                      </> : <div className="micro muted" style={{ fontSize: 10 }}>
                        {active.empty ? "The loaded model defines no posting rule for this scenario - a rule-catalog gap, which is exactly what this screen exists to surface."
                          : legsRaw ? "No journals for the selected contract in this stage." : "Pick a contract below to see its balanced double-entry for this stage."}
                      </div>}
                    </PipeCard>
                  </div>
                </div>
              </div>
            )}
          </PipelineDashboard>
        )}

        {tab === "benchmarks" && (
          <BenchmarksSection products={designerProducts} onAsk={ask} />
        )}

        {tab === "designer" && (
          <SolutionDesigner products={designerProducts} onAsk={ask} />
        )}

        {tab === "architecture" && (
          <div className="stack" style={{ gap: 10 }}>
            <div className="section-cards wide">
              <Card title="Events the architecture processes" sub={`fct_event - ${life?.product.code ?? "focused product"}`}>
                <Donut rows={eventMix} center={{ top: events.reduce((a, e) => a + e.count, 0).toLocaleString("en-US"), sub: "events" }} />
              </Card>
              <Card title="Channels it must serve" sub="carrying by fsi_d_contract.v_channel">
                {channelMix.length
                  ? <Donut rows={channelMix}
                           center={{ top: `${channelMix.length}`, sub: channelMix.length === 1 ? "channel" : "channels" }}
                           onPick={(label) => askMix("distribution channel", label)} />
                  : <div className="micro muted" style={{ fontSize: 10 }}>No channel data in the loaded model.</div>}
              </Card>
              <Card title="Customers it must serve" sub="carrying by fsi_d_party.v_segment">
                {customerMix.length
                  ? <Donut rows={customerMix}
                           center={{ top: `${(life?.customer_segments ?? []).reduce((a, m) => a + m.contracts, 0).toLocaleString("en-US")}`, sub: "contracts" }}
                           onPick={(label) => askMix("customer segment", label)} />
                  : <div className="micro muted" style={{ fontSize: 10 }}>No customer links in the loaded model.</div>}
              </Card>
            </div>
            <div className="section"><div className="section-body">
              <b>Target architecture</b> <span className="micro muted">click any node to hand it to the assistant</span>
              <div style={{ marginTop: 10 }}><ZoneGrid arch={data.architecture} onNode={(_t, q) => askFocused(q)} /></div>
              <div className="micro muted mono" style={{ marginTop: 10 }}>
                {(data.architecture.wiring ?? []).map(([a, b, label], i) => <div key={i}>{a} &#8594; {b}: {label}</div>)}
              </div>
            </div></div>
          </div>
        )}

        {tab === "kpis" && (
          <div className="stack" style={{ gap: 10 }}>
            <div className="chips">
              <button className={`chip click${kpiCat === "" ? " on" : ""}`} onClick={() => setKpiCat("")}>All</button>
              {categories.map((c) => <button key={c} className={`chip click${kpiCat === c ? " on" : ""}`} onClick={() => setKpiCat(c)}>{c}</button>)}
            </div>
            <div className="section-cards">
              {data.kpis.filter((k) => !kpiCat || k.category === kpiCat).map((k) => <KpiCard key={k.kpi_id} k={k} onAsk={askFocused} />)}
            </div>
          </div>
        )}

        {tab === "lineage" && <LineageTab onAsk={ask} />}

        {tab === "schema" && <SchemaTab onAsk={ask} />}
      </div>

      {chatOpen && <SolutionAssistant ctx={ctx} askNow={askNow} suggestions={assistantSuggestions} wide={chatWidth != null}
                                      onGripDown={dragChat} onToggleWide={toggleWide}
                                      onClose={() => { setChatOpen(false); setAskNow(null); }} />}

      {ask3 && <AskChooser chooser={ask3} onPick={pickIdea} onClose={() => setAsk3(null)} />}
      {policyOpen && life && <PolicyPopup life={life} ccy={ccy} onAsk={pickIdea} onClose={() => setPolicyOpen(false)} />}
    </div>
  );
}

function PipeCard({ title, tag, children }: { title: string; tag: string; children: React.ReactNode }) {
  return (
    <div style={{ border: "1px solid var(--line)", borderRadius: 10, padding: "8px 10px", background: "rgba(255,255,255,0.02)", minWidth: 0 }}>
      <b style={{ fontSize: 12 }}>{title}</b>
      <div className="micro mono muted" style={{ fontSize: 9.5, margin: "2px 0 6px" }}>{tag}</div>
      {children}
    </div>
  );
}

function Card({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="section-card">
      <b style={{ fontSize: 12 }}>{title}</b>
      <div className="micro muted" style={{ fontSize: 10, marginBottom: 8 }}>{sub}</div>
      {children}
    </div>
  );
}

function KpiCard({ k, onAsk }: { k: Kpi; onAsk: (q: string) => void }) {
  return (
    <div className="section-card">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <b style={{ fontSize: 12 }}>{k.name}</b>
        <span className="chip" style={{ fontSize: 9.5 }}>{k.category}</span>
      </div>
      <div className="micro muted" style={{ marginTop: 3, fontSize: 10.5 }}>{k.definition}</div>
      <div className="micro mono" style={{ marginTop: 4, fontSize: 10 }}>formula: {k.formula} ({k.unit})</div>
      <div className="micro muted" style={{ marginTop: 2, fontSize: 10 }}>computes from {k.source_datasets.join(", ")}</div>
      <button className="btn ghost sm" style={{ marginTop: 6 }} onClick={() => onAsk(k.ask)}>ask</button>
    </div>
  );
}

type SchemaTable = {
  name: string; layer: string; grain: string; rows: number;
  columns: { name: string; type: string; pk: boolean }[];
  references: { table: string; columns: string[] }[];
};
type SchemaPayload = { enabled?: boolean; error?: string; dataset?: { name: string; as_of: string } | null; tables?: SchemaTable[] };

const LAYER_TITLES: Record<string, string> = {
  dimension: "Dimensions", master: "Contract & party master data", fact: "Facts",
  governance: "Governance & close", connector: "ERP connectors", other: "Other",
};

/** The loaded model's full source schema: every table with columns, keys and row counts, read live
 * from the information model via /api/ledger/schema. Pick a table on the left, read it on the right. */
function SchemaTab({ onAsk }: { onAsk: (q: string) => void }) {
  const [data, setData] = useState<SchemaPayload | null>(null);
  const [error, setError] = useState("");
  const [pick, setPick] = useState("");
  const [filter, setFilter] = useState("");
  useEffect(() => {
    void fetch("/api/ledger/schema").then(async (r) => {
      const body = (await r.json().catch(() => ({}))) as SchemaPayload;
      if (!r.ok || body.error) throw new Error(body.error ?? `Could not load the schema (${r.status})`);
      setData(body);
      setPick((p) => p || body.tables?.find((t) => t.name === "fct_gl_balance")?.name || body.tables?.[0]?.name || "");
    }).catch((e) => setError(errText(e)));
  }, []);
  const tables = data?.tables ?? [];
  const q = filter.trim().toLowerCase();
  const shown = q ? tables.filter((t) => `${t.name} ${t.grain}`.toLowerCase().includes(q)) : tables;
  const layers = [...new Set(shown.map((t) => t.layer))];
  const sel = tables.find((t) => t.name === pick) ?? null;
  if (error) return <div className="section"><div className="section-body"><div className="micro" style={{ color: C.amber }}>{error}</div></div></div>;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <input className="input" style={{ maxWidth: 260 }} placeholder="filter tables..." value={filter}
               onChange={(e) => setFilter(e.target.value)} aria-label="Filter schema tables" />
        {data?.dataset && <span className="micro muted">
          {data.dataset.name} - data as of <span className="mono">{data.dataset.as_of}</span> - {tables.length} tables, {tables.reduce((a, t) => a + t.rows, 0).toLocaleString("en-US")} rows</span>}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(210px, 270px) 1fr", gap: 8, alignItems: "start" }}>
        <div className="section" style={{ maxHeight: 560, overflow: "auto" }}><div className="section-body" style={{ padding: "6px 8px" }}>
          {layers.map((layer) => (
            <div key={layer}>
              <div className="micro muted" style={{ margin: "8px 2px 2px", fontSize: 9.5, textTransform: "uppercase", letterSpacing: 0.6 }}>
                {LAYER_TITLES[layer] ?? layer}</div>
              {shown.filter((t) => t.layer === layer).map((t) => (
                <button key={t.name} onClick={() => setPick(t.name)} aria-pressed={t.name === pick}
                        style={{ display: "flex", width: "100%", justifyContent: "space-between", gap: 8, alignItems: "baseline",
                                 background: t.name === pick ? "rgba(0,229,255,0.08)" : "transparent", border: "1px solid transparent",
                                 borderBottom: "1px solid var(--line)", color: t.name === pick ? C.cyan : "inherit",
                                 cursor: "pointer", font: "inherit", textAlign: "left", padding: "4px 4px", borderRadius: 6 }}>
                  <span className="mono" style={{ fontSize: 10.5 }}>{t.name}</span>
                  <span className="mono micro" style={{ fontSize: 9.5, color: "var(--muted, #888)" }}>{t.rows.toLocaleString("en-US")}</span>
                </button>
              ))}
            </div>
          ))}
          {!shown.length && <div className="micro muted" style={{ padding: 8 }}>no table matches &quot;{filter}&quot;</div>}
        </div></div>
        <div className="section"><div className="section-body">
          {sel ? <>
            <div className="row" style={{ gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
              <b className="mono" style={{ fontSize: 12.5 }}>{sel.name}</b>
              <span className="micro muted">{LAYER_TITLES[sel.layer] ?? sel.layer} - {sel.rows.toLocaleString("en-US")} rows</span>
              <button className="btn ghost sm" style={{ marginLeft: "auto" }}
                      onClick={() => onAsk(`Explain the ${sel.name} table in the loaded model: its grain, its key columns, and how it links to ${sel.references.length ? sel.references.map((r) => r.table).join(", ") : "the other tables"}.`)}>
                ask the assistant</button>
            </div>
            {sel.grain && <div className="micro muted" style={{ margin: "4px 0 8px", fontSize: 10.5 }}>{sel.grain}</div>}
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10.5 }}>
              <thead><tr>
                {["COLUMN", "TYPE", "KEY"].map((h) => <th key={h} className="micro muted" style={{ textAlign: "left", padding: "3px 6px", borderBottom: "1px solid var(--line-strong, #333)" }}>{h}</th>)}
              </tr></thead>
              <tbody>
                {sel.columns.map((c) => (
                  <tr key={c.name}>
                    <td className="mono" style={{ padding: "2.5px 6px", borderBottom: "1px solid var(--line)" }}>{c.name}</td>
                    <td className="mono muted" style={{ padding: "2.5px 6px", borderBottom: "1px solid var(--line)", fontSize: 10 }}>{c.type}</td>
                    <td style={{ padding: "2.5px 6px", borderBottom: "1px solid var(--line)" }}>{c.pk ? <span className="mono" style={{ color: C.cyan, fontSize: 9.5 }}>PK</span> : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {sel.references.length > 0 && <>
              <div className="micro muted" style={{ margin: "8px 0 2px", fontSize: 9.5, textTransform: "uppercase", letterSpacing: 0.6 }}>References</div>
              {sel.references.map((r) => <div key={r.table} className="micro mono" style={{ fontSize: 10, padding: "2px 0" }}>
                &#8594; {r.table} <span className="muted">({r.columns.join(", ")})</span></div>)}
            </>}
          </> : <div className="micro muted">loading...</div>}
        </div></div>
      </div>
    </div>
  );
}

/** One table's edges grouped by counterpart table, so a table with two FKs to the same target
 * shows as one hop carrying both columns. */
function mergeEdges(edges: { table: string; columns: string[] }[]) {
  const merged = new Map<string, string[]>();
  for (const e of edges) merged.set(e.table, [...new Set([...(merged.get(e.table) ?? []), ...e.columns])]);
  return [...merged].map(([table, columns]) => ({ table, columns }));
}

/** The rebuilt lineage view: the loaded model's foreign-key graph as a layered map. Columns run
 * dimension -> master -> fact -> governance -> connector, tables sit in their layer carrying row
 * counts, and every edge is a real FK from model_schema - nothing invented. Selecting a table
 * isolates its direct hops (upstream stays cyan, downstream gold, everything else dims); the
 * search box focuses one table's story. Detail below mirrors the Schema tab's wording. */
function LineageTab({ onAsk }: { onAsk: (q: string) => void }) {
  const [data, setData] = useState<SchemaPayload | null>(null);
  const [error, setError] = useState("");
  const [sel, setSel] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    void fetch("/api/ledger/schema").then(async (r) => {
      const body = (await r.json().catch(() => ({}))) as SchemaPayload;
      if (!r.ok || body.error) throw new Error(body.error ?? `Could not load the schema (${r.status})`);
      setData(body);
    }).catch((e) => setError(errText(e)));
  }, []);
  const tables = data?.tables ?? [];
  const byName = useMemo(() => new Map(tables.map((t) => [t.name, t])), [tables]);
  // Reverse index: which tables read each table, FK columns merged per counterpart.
  const readers = useMemo(() => {
    const m = new Map<string, { table: string; columns: string[] }[]>();
    for (const t of tables) for (const e of mergeEdges(t.references)) {
      const list = m.get(e.table) ?? [];
      list.push({ table: t.name, columns: e.columns });
      m.set(e.table, list);
    }
    return m;
  }, [tables]);
  const columns = useMemo(() => {
    const order = ["dimension", "master", "fact", "governance", "connector", "other"];
    return order.map((layer) => ({ layer, tables: tables.filter((t) => t.layer === layer) })).filter((c) => c.tables.length);
  }, [tables]);
  // FK edges crossing each rendered layer boundary, for the connector badges.
  const crossing = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of tables) for (const r of t.references) {
      const from = byName.get(r.table)?.layer;
      if (from) m.set(`${from}>${t.layer}`, (m.get(`${from}>${t.layer}`) ?? 0) + 1);
    }
    return m;
  }, [tables, byName]);
  const selT = sel ? byName.get(sel) ?? null : null;
  const upstream = selT ? mergeEdges(selT.references) : [];
  const downstream = sel ? mergeEdges(readers.get(sel) ?? []) : [];
  const lit = useMemo(() => new Set([sel, ...upstream.map((e) => e.table), ...downstream.map((e) => e.table)]), [sel, upstream, downstream]);
  const q = query.trim().toLowerCase();
  const matches = (t: SchemaTable) => !q || t.name.toLowerCase().includes(q);
  if (error) return <div className="section"><div className="section-body"><div className="micro" style={{ color: C.amber }}>{error}</div></div></div>;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <input className="input" style={{ maxWidth: 240 }} placeholder="focus a table..." value={query}
               onChange={(e) => setQuery(e.target.value)}
               onKeyDown={(e) => { if (e.key === "Enter") { const hit = tables.find(matches); if (hit) setSel(hit.name); } }}
               aria-label="Focus a table in the lineage map" />
        {q && <button className="btn ghost sm" onClick={() => setQuery("")}>clear search</button>}
        {sel && <button className="btn ghost sm" onClick={() => { setSel(""); setQuery(""); }}>show the whole model</button>}
        {data?.dataset && <span className="micro muted">
          {data.dataset.name} - data as of <span className="mono">{data.dataset.as_of}</span> - {tables.length} tables, every edge a declared foreign key</span>}
      </div>
      {selT && <div className="micro" style={{ fontSize: 10.5 }}>
        <span style={{ color: C.cyan }}>reads from {upstream.length}</span> &middot; <span style={{ color: C.gold }}>read by {downstream.length}</span>
        {" "}- dimmed tables sit outside this table&apos;s direct hops</div>}
      <div style={{ display: "flex", gap: 0, overflowX: "auto", alignItems: "stretch", paddingBottom: 4 }}>
        {columns.map((col, i) => {
          const prev = i > 0 ? columns[i - 1].layer : null;
          const badge = prev ? crossing.get(`${prev}>${col.layer}`) ?? 0 : 0;
          const litBoundary = prev != null && selT != null && columns[i - 1].tables.some((t) => lit.has(t.name)) && col.tables.some((t) => lit.has(t.name));
          return (
            <Fragment key={col.layer}>
              {i > 0 && (
                <span aria-hidden="true" style={{ display: "grid", placeItems: "center", padding: "0 2px", minWidth: 36, color: litBoundary ? C.cyan : C.dim }}>
                  <span style={{ fontSize: 13 }}>{"\u2192"}</span>
                  <span className="mono" style={{ fontSize: 8.5 }}>{badge ? `${badge} fk` : ""}</span>
                </span>
              )}
              <div style={{ flex: "1 1 0", minWidth: 168 }}>
                <div className="micro muted" style={{ margin: "0 2px 4px", fontSize: 9.5, textTransform: "uppercase", letterSpacing: 0.6 }}>
                  {LAYER_TITLES[col.layer] ?? col.layer}</div>
                {col.tables.map((t) => {
                  const dimmed = (sel != null && selT != null && !lit.has(t.name)) || (q != null && !matches(t));
                  const role = t.name === sel ? "selected" : lit.has(t.name) ? (upstream.some((e) => e.table === t.name) ? "upstream" : "downstream") : null;
                  return (
                    <button key={t.name} onClick={() => setSel(t.name)} aria-pressed={t.name === sel}
                            title={`${t.name} - ${t.rows.toLocaleString("en-US")} rows${t.grain ? ` - ${t.grain}` : ""}`}
                            style={{ display: "flex", width: "100%", justifyContent: "space-between", gap: 6, alignItems: "baseline",
                                     background: t.name === sel ? "rgba(0,229,255,0.08)" : "rgba(255,255,255,0.02)",
                                     border: `1px solid ${t.name === sel ? C.cyan : role === "upstream" ? C.violet : role === "downstream" ? C.gold : "var(--line)"}`,
                                     color: t.name === sel ? C.cyan : "inherit", cursor: "pointer", textAlign: "left",
                                     padding: "3px 6px", borderRadius: 6, marginBottom: 3,
                                     opacity: dimmed ? 0.22 : t.rows === 0 ? 0.5 : 1 }}>
                      <span className="mono" style={{ fontSize: 9.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.name}</span>
                      <span className="mono" style={{ fontSize: 8.5, color: "var(--muted, #888)" }}>{t.rows.toLocaleString("en-US")}</span>
                    </button>
                  );
                })}
              </div>
            </Fragment>
          );
        })}
      </div>
      {selT && (
        <div className="section"><div className="section-body">
          <div className="row" style={{ gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
            <b className="mono" style={{ fontSize: 12.5 }}>{selT.name}</b>
            <span className="micro muted">{LAYER_TITLES[selT.layer] ?? selT.layer} - {selT.rows.toLocaleString("en-US")} rows</span>
            {selT.columns.filter((c) => c.pk).length > 0 && <span className="micro mono" style={{ fontSize: 10 }}>key: {selT.columns.filter((c) => c.pk).map((c) => c.name).join(", ")}</span>}
            <button className="btn ghost sm" style={{ marginLeft: "auto" }}
                    onClick={() => onAsk(`Explain the ${selT.name} table in the loaded model: its grain, its key columns, and how it links to ${selT.references.length ? selT.references.map((r) => r.table).join(", ") : "the other tables"}.`)}>
              ask the assistant</button>
          </div>
          {selT.grain && <div className="micro muted" style={{ margin: "4px 0 6px", fontSize: 10.5 }}>{selT.grain}</div>}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <div className="micro muted" style={{ fontSize: 9.5, textTransform: "uppercase", letterSpacing: 0.6 }}>Reads from</div>
              {upstream.length ? upstream.map((e) => (
                <button key={e.table} className="btn ghost sm" style={{ display: "block", padding: "2px 4px", font: "inherit", fontSize: 10, color: C.cyan, border: "none", cursor: "pointer" }}
                        onClick={() => setSel(e.table)}>
                  <span className="mono">&#8594; {e.table}</span> <span className="muted">({e.columns.join(", ")})</span>
                </button>
              )) : <div className="micro muted" style={{ padding: "2px 0" }}>nothing - a source or reference table</div>}
            </div>
            <div>
              <div className="micro muted" style={{ fontSize: 9.5, textTransform: "uppercase", letterSpacing: 0.6 }}>Read by</div>
              {downstream.length ? downstream.map((e) => (
                <button key={e.table} className="btn ghost sm" style={{ display: "block", padding: "2px 4px", font: "inherit", fontSize: 10, color: C.gold, border: "none", cursor: "pointer" }}
                        onClick={() => setSel(e.table)}>
                  <span className="mono">{e.table} &#8594;</span> <span className="muted">({e.columns.join(", ")})</span>
                </button>
              )) : <div className="micro muted" style={{ padding: "2px 0" }}>nothing reads it yet</div>}
            </div>
          </div>
        </div></div>
      )}
    </div>
  );
}

/** Multi-select product dropdown: checkboxes, at least one product stays selected. */
function ProductPicker({ catalog, selected, onChange }: { catalog: ProductInfo[]; selected: string[]; onChange: (segs: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const toggle = (seg: string) => {
    const next = selected.includes(seg) ? selected.filter((s) => s !== seg) : [...selected, seg];
    if (next.length) onChange(next);
  };
  return (
    <div style={{ position: "relative" }}>
      <button className="btn sm" onClick={() => setOpen(!open)} aria-expanded={open}>
        {selected.length <= 2 ? selected.join(", ") || "pick products" : `${selected.length} products`} &#9662;
      </button>
      {open && (
        <div style={{ position: "absolute", zIndex: 30, top: "100%", right: 0, marginTop: 4, minWidth: 300, maxHeight: 340, overflow: "auto",
                      background: "var(--surface, #0a0a0a)", border: "1px solid var(--line-strong, #333)", borderRadius: 10, padding: 8, boxShadow: "0 8px 24px rgba(0,0,0,0.5)" }}>
          {catalog.map((p) => (
            <label key={p.segment} style={{ display: "flex", gap: 8, padding: "5px 6px", cursor: "pointer", alignItems: "baseline", fontSize: 11.5 }}>
              <input type="checkbox" checked={selected.includes(p.segment)} onChange={() => toggle(p.segment)} />
              <span className="mono">{p.segment}</span>
              <span className="micro muted" style={{ fontSize: 10 }}>{p.name ?? p.code} - {p.treatment ?? "?"} - {p.contracts.toLocaleString("en-US")} contracts</span>
            </label>
          ))}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
            <button className="btn sm primary" onClick={() => setOpen(false)}>Done</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** The chooser an ask button opens: three ways to ask about the thing that was clicked, plus a
 * free-text box. Nothing is sent until something here is picked - the assistant never gets a
 * question the user did not choose. */
function AskChooser({ chooser, onPick, onClose }: { chooser: { topic: string; ideas: string[] }; onPick: (q: string) => void; onClose: () => void }) {
  const [own, setOwn] = useState("");
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label="Choose how to ask the assistant"
         onClick={onClose}
         style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(0,0,0,0.45)", display: "grid", placeItems: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()}
           style={{ width: "min(560px, 94vw)", background: "var(--surface, #0a0a0a)", border: "1px solid var(--line-strong, #333)", borderRadius: 12, padding: 14, boxShadow: "0 16px 48px rgba(0,0,0,0.6)" }}>
        <div className="micro muted" style={{ fontSize: 10, marginBottom: 6 }}>ASK THE VOLT ASSISTANT - PICK A PROMPT OR WRITE YOUR OWN</div>
        <div style={{ fontSize: 12.5, marginBottom: 10, color: "var(--muted, #999)", maxHeight: 60, overflow: "auto" }}>{chooser.topic}</div>
        <div className="stack" style={{ gap: 6 }}>
          {chooser.ideas.map((q, i) => (
            <button key={i} className="btn sm" style={{ textAlign: "left", justifyContent: "flex-start", whiteSpace: "normal" }}
                    onClick={() => onPick(q)}>{q}</button>
          ))}
        </div>
        <div className="row" style={{ gap: 6, marginTop: 10, alignItems: "stretch" }}>
          <input className="input" style={{ flex: 1 }} maxLength={4000} value={own} autoFocus
                 placeholder="or ask it your own way..." aria-label="Your own question"
                 onChange={(e) => setOwn(e.target.value)}
                 onKeyDown={(e) => { if (e.key === "Enter" && own.trim().length > 2) onPick(own.trim()); }} />
          <button className="btn sm primary" disabled={own.trim().length < 3} onClick={() => onPick(own.trim())}>Ask</button>
        </div>
        <div style={{ textAlign: "right", marginTop: 8 }}>
          <button className="btn ghost sm" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

/** The accounting treatment popup: the product's treatment, its map rules, and the policies behind
 * its rules (fsdm_d_policy), every field read from the loaded model. Click a policy to hand it to
 * the assistant. */
function PolicyPopup({ life, ccy, onAsk, onClose }: {
  life: Lifecycle; ccy: string; onAsk: (q: string) => void; onClose: () => void;
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  const product = life.product.code;
  return (
    <div role="dialog" aria-modal="true" aria-label={`Accounting policy and treatment for ${product}`}
         onClick={onClose}
         style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(0,0,0,0.45)", display: "grid", placeItems: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()}
           style={{ width: "min(680px, 94vw)", maxHeight: "86vh", overflow: "auto", background: "var(--surface, #0a0a0a)", border: "1px solid var(--line-strong, #333)", borderRadius: 12, padding: 14, boxShadow: "0 16px 48px rgba(0,0,0,0.6)" }}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
          <b style={{ fontSize: 13 }}>Accounting policy &amp; treatment - <span className="mono">{product}</span></b>
          <button className="btn ghost sm" onClick={onClose}>Close</button>
        </div>
        <div className="micro muted" style={{ marginTop: 2, fontSize: 10.5 }}>
          {life.product.name ?? life.product.segment} - {life.product.family ?? "?"} - {life.ledger} ledger - every line below is read from the loaded model.
        </div>

        <div className="micro muted" style={{ margin: "12px 0 4px", fontSize: 9.5, textTransform: "uppercase", letterSpacing: 0.6 }}>Treatment</div>
        <div style={{ fontSize: 12.5 }}>
          <span className="mono" style={{ color: C.cyan }}>{life.product.treatment ?? "not set"}</span>
          {" "}- how the product is measured and carried; the map rules below decide the accounts its events hit.
        </div>

        <div className="micro muted" style={{ margin: "12px 0 4px", fontSize: 9.5, textTransform: "uppercase", letterSpacing: 0.6 }}>Map rules ({life.ledger} primary)</div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10.5 }}>
          <thead><tr>
            {["BALANCE", "ACCOUNT", "SIDE"].map((h) => <th key={h} className="micro muted" style={{ textAlign: "left", padding: "3px 6px", borderBottom: "1px solid var(--line-strong, #333)" }}>{h}</th>)}
          </tr></thead>
          <tbody>
            {life.map_rules.map((r) => (
              <tr key={r.balance_type}>
                <td className="mono" style={{ padding: "2.5px 6px", borderBottom: "1px solid var(--line)" }}>{r.balance_type}</td>
                <td className="mono" style={{ padding: "2.5px 6px", borderBottom: "1px solid var(--line)" }}>{r.account}<span className="muted" style={{ fontSize: 9.5 }}> {accountName(life, r.account)}</span></td>
                <td className="mono" style={{ padding: "2.5px 6px", borderBottom: "1px solid var(--line)", color: r.sign > 0 ? C.cyan : C.gold }}>{r.sign > 0 ? "DR" : "CR"}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="micro muted" style={{ margin: "12px 0 4px", fontSize: 9.5, textTransform: "uppercase", letterSpacing: 0.6 }}>Policies behind the rules</div>
        {life.policies?.length ? (
          <div className="stack" style={{ gap: 6 }}>
            {life.policies.map((p) => (
              <div key={p.policy_id} style={{ border: "1px solid var(--line)", borderRadius: 8, padding: "6px 8px" }}>
                <div className="row" style={{ justifyContent: "space-between", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
                  <b className="mono" style={{ fontSize: 11 }}>{p.policy_id}</b>
                  <span className="chip" style={{ fontSize: 9.5 }}>{p.status}</span>
                </div>
                <div style={{ fontSize: 11.5, marginTop: 2 }}>{p.title}</div>
                <div className="micro muted" style={{ marginTop: 2, fontSize: 10 }}>
                  {p.source_org} - {p.source_ref} - {p.jurisdiction} - {p.version} - owner {p.owner}
                </div>
                <button className="btn ghost sm" style={{ marginTop: 4 }}
                        onClick={() => onAsk(`Summarize policy ${p.policy_id} (${p.title}) and where it drives the postings for ${product}.`)}>ask about this policy</button>
              </div>
            ))}
          </div>
        ) : <div className="micro muted" style={{ fontSize: 10.5 }}>No policy records are linked to this product&apos;s rules in the loaded model.</div>}

        <div className="micro muted" style={{ marginTop: 12, fontSize: 10 }}>
          Values in {ccy} minor units elsewhere on this screen; this popup carries references only - no amounts are computed here.
        </div>
      </div>
    </div>
  );
}

/** The loaded model's own account name for a map-rule account, or the code when unnamed. */
function accountName(life: Lifecycle, account: string): string {
  return life.journal_accounts.find((a) => a.account === account)?.name ?? "";
}
