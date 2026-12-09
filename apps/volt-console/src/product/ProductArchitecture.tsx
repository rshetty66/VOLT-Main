/**
 * Product Architecture & Orchestration: one product, ten tabs, one rail.
 *
 * The screen has three jobs and refuses the fourth. It shows what the registry holds for a product
 * beside the portfolio figure for the same thing, so "36 of 394" can never become two numbers that
 * disagree across tabs. It opens the evidence drawer on any event, because a figure without its
 * source is a claim. And it keeps the drill stack honest: back, the breadcrumb and the scroll
 * position all survive three levels, which is what makes a drill feel like one screen rather than
 * nine.
 *
 * Everything comes from one read, GET /api/gsib/products/:id/view. That is deliberate. Six separate
 * reads could each succeed and still disagree about how many events a product has.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./product.css";
import { EvidenceDrawer } from "../components/EvidenceDrawer";
import { actorHeaders, onActorChange } from "../actor";
import { chartPalette, type Palette } from "./chart";
import { DatasetsTab } from "./DatasetsTab";
import { FlowsTab } from "./FlowsTab";
import { GovernanceTab } from "./GovernanceTab";
import { tabCommentary } from "./narrative";
import { Overview } from "./Overview";
import { PlatformTab } from "./PlatformTab";
import { AccountingEvents, BusinessEvents, Dashboards, Drilldown, Fim, Lineage, Orchestration, ProcessFlows } from "./tabs";
import { Crumb, MissingList, StatusChip } from "./ui";
import { TABS, type LayerChip, type ProductView, type TabId, type ViewEvent } from "./types";
import type { EvidenceCard, EvidenceEvent } from "../gsibEvidence";

type Level = { tab: TabId; eventId?: string; label: string };

const labelOf = (tab: TabId) => (tab === "platform" ? "Platform" : (TABS.find((row) => row.id === tab)?.label ?? tab));

const EVIDENCE_EVENT = (event: ViewEvent): EvidenceEvent => ({
  evtId: event.evtId,
  transactionEvent: event.business,
  accountingEvent: event.accounting,
  arcId: event.archetype,
  klass: event.klass,
  ifrsVsGaap: `${event.ifrs.entry || "not stated"} against ${event.usGaap.entry || "not stated"}`,
  differenceNote: event.divergence,
  primarySystem: event.primarySystem,
});

export function ProductArchitecture() {
  const [view, setView] = useState<ProductView | null>(null);
  const [prdId, setPrdId] = useState<string>(() => localStorage.getItem("volt.product") ?? "PRD-05");
  // The screen opens on one application, always. A remembered "all products" choice would greet a
  // returning reader with the portfolio, and the portfolio is the comparison, not the subject.
  const [global, setGlobal] = useState<boolean>(false);
  const [stack, setStack] = useState<Level[]>([{ tab: "overview", label: "Overview" }]);
  const [collapsed, setCollapsed] = useState(false);
  const [chip, setChip] = useState<{ band: string; key: string } | null>(null);
  const [stage, setStage] = useState<string | null>(null);
  const [card, setCard] = useState<EvidenceCard | null>(null);
  const [cardFailed, setCardFailed] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [palette, setPalette] = useState<Palette>(() => chartPalette());
  const scrolls = useRef<Record<number, number>>({});
  const level = stack[stack.length - 1];
  const target: string = global ? "ALL" : prdId;

  useEffect(() => {
    setPalette(chartPalette());
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/gsib/products/${encodeURIComponent(target)}/view`, { headers: actorHeaders() });
      if (response.status === 403) {
        setError("Your role does not carry this product, so it is withheld rather than blanked. Ask the group controller for the line of business.");
        setView(null);
        return;
      }
      if (!response.ok) {
        setError(`The product view could not be read (the server answered ${response.status}). Nothing on this screen is current.`);
        setView(null);
        return;
      }
      setView((await response.json()) as ProductView);
      setError("");
    } catch {
      setError("The product view could not be reached. The figures below would be stale, so none are shown.");
      setView(null);
    } finally {
      setLoading(false);
    }
  }, [target]);

  useEffect(() => {
    void load();
  }, [load]);

  // A product change resets every filter and lands on Overview, so a stale filter cannot survive it.
  useEffect(() => {
    setChip(null);
    setStage(null);
    setCard(null);
    setStack([{ tab: "overview", label: "Overview" }]);
    scrolls.current = {};
    if (!global) localStorage.setItem("volt.product", prdId);
  }, [prdId, global]);

  useEffect(() => onActorChange(() => void load()), [load]);

  const selected = useMemo(() => view?.events.find((event) => event.evtId === level.eventId) ?? null, [view, level.eventId]);

  useEffect(() => {
    if (!level.eventId) {
      setCard(null);
      setCardFailed(false);
      return;
    }
    let live = true;
    void fetch(`/api/gsib/events/${encodeURIComponent(level.eventId)}/card`)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((body: EvidenceCard) => {
        if (live) {
          setCard(body);
          setCardFailed(false);
        }
      })
      .catch(() => {
        if (live) {
          setCard(null);
          setCardFailed(true);
        }
      });
    return () => {
      live = false;
    };
  }, [level.eventId]);

  const go = (next: Level, options: { sameTab?: boolean } = {}) => {
    scrolls.current[stack.length - 1] = window.scrollY;
    const trimmed = options.sameTab ? stack.slice(0, -1) : stack;
    setStack([...trimmed, next]);
    const at = (options.sameTab ? trimmed.length : stack.length) as number;
    requestAnimationFrame(() => window.scrollTo({ top: scrolls.current[at] ?? 0 }));
  };

  const jump = (index: number) => {
    scrolls.current[stack.length - 1] = window.scrollY;
    setStack(stack.slice(0, index + 1));
    requestAnimationFrame(() => window.scrollTo({ top: scrolls.current[index] ?? 0 }));
  };

  const back = () => {
    if (stack.length > 1) jump(stack.length - 2);
  };

  // An event is a level under the tab, not a replacement for it: the breadcrumb reads
  // "application › tab › event", and Back returns to the tab with the drawer closed.
  const openEvent = (event: ViewEvent | string) => {
    const found = typeof event === "string" ? view?.events.find((row) => row.evtId === event) : event;
    if (!found) return;
    scrolls.current[stack.length - 1] = window.scrollY;
    setStack([...stack, { tab: level.tab, eventId: found.evtId, label: `${found.evtId} · ${found.archetype || "no rule"}` }]);
  };

  // A tab is a place, not a step: switching tabs replaces the current level so the breadcrumb stays
  // "application › tab", and only an opened event adds a level under it.
  const setTab = (tab: TabId) => {
    if (tab === level.tab && !level.eventId) return;
    setChip(null);
    setStage(null);
    scrolls.current[stack.length - 1] = window.scrollY;
    const base = stack.slice(0, -1);
    setStack([...base, { tab, label: labelOf(tab) }]);
    const at = base.length;
    requestAnimationFrame(() => window.scrollTo({ top: scrolls.current[at] ?? 0 }));
  };

  const book = useMemo(() => {
    if (!view?.product || !view.coverage) return undefined;
    return {
      product: view.product.prdId,
      group: view.product.group,
      instruments: view.coverage.instruments,
      journals: view.coverage.journals,
      accounts: view.coverage.accounts,
      fim_lines: view.coverage.fimLines,
      status: view.coverage.status,
    };
  }, [view]);

  if (error) {
    return (
      <div className="pa">
        <div className="pa-error" role="alert">
          <h2>This screen cannot show the product</h2>
          <p>{error}</p>
          <button type="button" className="pa-primary" onClick={() => void load()}>
            Read it again
          </button>
        </div>
      </div>
    );
  }

  if (!view) {
    return (
      <div className="pa">
        <p className="pa-skeleton">{loading ? "Reading the product view…" : "Nothing to show."}</p>
      </div>
    );
  }

  const trail = [{ label: global ? "Portfolio" : (view.product?.prdId ?? target) }, ...stack.map((row) => ({ label: row.label, tab: row.tab }))];

  return (
    <div className={`pa${collapsed ? " rail-collapsed" : ""}${selected && level.eventId ? " has-drawer" : ""}`}>
      <nav className="pa-rail" aria-label="Sections">
        <button type="button" className="pa-rail-toggle" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
          <span aria-hidden="true">{collapsed ? "»" : "«"}</span>
          <span className="pa-sr">{collapsed ? "Show the section names" : "Collapse the rail"}</span>
        </button>
        {TABS.map((row) => (
          <button
            key={row.id}
            type="button"
            className={`pa-rail-item${level.tab === row.id ? " on" : ""}`}
            aria-current={level.tab === row.id ? "page" : undefined}
            title={row.hint}
            onClick={() => setTab(row.id)}
          >
            <span className="pa-rail-label">{row.label}</span>
          </button>
        ))}
        <button
          type="button"
          className={`pa-rail-item pa-rail-platform${level.tab === "platform" ? " on" : ""}`}
          title="the six layers, the three agents and the eight use cases"
          aria-current={level.tab === "platform" ? "page" : undefined}
          onClick={() => setTab("platform")}
        >
          <span className="pa-rail-label">Platform</span>
        </button>
      </nav>

      <div className="pa-main">
        <header className="pa-top">
          <div className="pa-top-left">
            <label className="pa-select">
              <span className="pa-select-label">Application</span>
              <select
                value={global ? "ALL" : prdId}
                onChange={(change) => {
                  if (change.target.value === "ALL") {
                    setGlobal(true);
                    return;
                  }
                  setGlobal(false);
                  setPrdId(change.target.value);
                }}
              >
                <option value="ALL">All products (portfolio)</option>
                {view.products.map((row) => (
                  <option key={row.prdId} value={row.prdId}>
                    {row.prdId} {row.group} · {row.events} events · {row.status}
                  </option>
                ))}
              </select>
            </label>
            {view.status && !global && <StatusChip status={view.status.value} why={view.status.why} />}
            {global && <span className="pa-status muted">all products · every figure is the total</span>}
            <div className="pa-toggle" role="group" aria-label="Scope">
              <button type="button" className={!global ? "on" : ""} onClick={() => setGlobal(false)}>
                This application
              </button>
              <button type="button" className={global ? "on" : ""} onClick={() => setGlobal(true)}>
                All products
              </button>
            </div>
          </div>
          <div className="pa-top-right">
            <span className="pa-role" title={`the server is enforcing this role on every read (${view.scope.actor})`}>
              {view.scope.role}
            </span>
            {view.scope.withheldProducts > 0 && (
              <span className="pa-muted pa-small" title="products outside your line of business">
                {view.scope.withheldProducts} withheld
              </span>
            )}
            {view.provenance.live ? (
              <span className="pa-muted pa-small" title={`${view.provenance.live.catalog} · read ${view.provenance.live.readAt}`}>
                warehouse read {new Date(view.provenance.live.readAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })} · snapshot {view.provenance.snapshot}
              </span>
            ) : (
              <span className="pa-muted pa-small">snapshot {view.provenance.snapshot}</span>
            )}
          </div>
        </header>

        <div className="pa-sub">
          <Crumb trail={trail} onJump={(index) => jump(index - 1)} />
          <div className="pa-sub-right">
            {level.eventId && (
              <button type="button" className="pa-chip-clear" onClick={back}>
                ← Back to {labelOf(level.tab)}
              </button>
            )}
            <button type="button" className="pa-chip-clear" onClick={() => void load()}>
              Refresh
            </button>
          </div>
        </div>

        <p className="pa-commentary">{tabCommentary(view, level.tab)}</p>

        <main className="pa-body">
          {level.tab === "overview" && (
            <Overview
              view={view}
              palette={palette}
              selectedChip={chip}
              onClearChip={() => setChip(null)}
              onChip={(next) => {
                setChip(next ? { band: next.band, key: next.chip.key } : null);
                const first = next?.chip.evtIds[0];
                if (first) setStack((current) => current);
              }}
              onEvent={(evtId) => openEvent(evtId)}
            />
          )}
          {level.tab === "business" && <BusinessEvents view={view} palette={palette} onEvent={openEvent} />}
          {level.tab === "accounting" && <AccountingEvents view={view} palette={palette} onEvent={openEvent} />}
          {level.tab === "flows" && <FlowsTab view={view} onEvent={openEvent} />}
          {level.tab === "orchestration" && <Orchestration view={view} palette={palette} onStage={setStage} onEvent={openEvent} />}
          {level.tab === "fim" && <Fim view={view} palette={palette} />}
          {level.tab === "lineage" && <Lineage view={view} palette={palette} onEvent={openEvent} selected={selected} />}
          {level.tab === "process" && <ProcessFlows view={view} palette={palette} />}
          {level.tab === "drilldown" && <Drilldown view={view} palette={palette} onEvent={openEvent} />}
          {level.tab === "datasets" && <DatasetsTab view={view} palette={palette} />}
          {level.tab === "dashboards" && <Dashboards view={view} palette={palette} />}
          {level.tab === "governance" && <GovernanceTab view={view} palette={palette} />}
          {level.tab === "platform" && <PlatformTab palette={palette} />}
        </main>

        <footer className="pa-foot">
          <span>
            {global ? "Portfolio" : (view.product?.prdId ?? "")} · {stage ? "stage filtered" : "no stage filter"} · snapshot {view.provenance.snapshot}
          </span>
          <MissingList items={view.missing} />
        </footer>

      </div>

      {selected && level.eventId && (
        <div className="pa-drawer-wrap" role="complementary" aria-label="Evidence for the selected event">
          <button type="button" className="pa-drawer-close" onClick={() => jump(stack.length - 2)} aria-label="Close the evidence drawer">
            ×
          </button>
          {cardFailed && (
            <p className="pa-warn-text">
              The evidence card for {selected.evtId} could not be read, so the drawer shows only what the product view already holds about it.
            </p>
          )}
          <EvidenceDrawer
            event={EVIDENCE_EVENT(selected)}
            card={card}
            stage={selected.stage}
            book={book}
            sides={{
              journals: view.counts.journals.product,
              accounts: view.counts.accounts.product,
              fimLines: view.counts.fimLines.product,
            }}
            processArea={selected.fim.l1}
            consumers={selected.consumers}
            gates={{ passed: view.dashboards.gates.passed, total: view.dashboards.gates.total, failing: [] }}
            snapshot={{ generated: view.generated, ...view.provenance }}
          />
        </div>
      )}
    </div>
  );
}

export type { LayerChip };
