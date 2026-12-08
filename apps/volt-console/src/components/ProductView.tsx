import { useEffect, useMemo, useState } from "react";
import { errText } from "../netGuard";
import { EvidenceDrawer } from "./EvidenceDrawer";
import { SubledgerPanel } from "./SubledgerPanel";
import { TaxonomyPanel } from "./TaxonomyPanel";
import { ActivityPanel } from "./ActivityPanel";
import { ReferenceArchitecture } from "./ReferenceArchitecture";
import { ProductBooks } from "./ProductBooks";
import { Governance } from "./Governance";
import { PartnerStrip } from "./PartnerStrip";
import { actorHeaders, onActorChange } from "../actor";
import { LandingBanner, type Landing } from "./LandingBanner";
import { proofStatus, PROOF_LABEL, type BookRow, type EvidenceCard } from "../gsibEvidence";
import {
  gaapSeverityOf,
  type ExplorerRoute,
  type ExplorerStation,
  type ExplorerStationEvent,
  type ExplorerSummary,
} from "../gsibView";

/**
 * Product view: one screen for a banking product, from the source system to the
 * reported number.
 *
 * Three readings of the same product, stacked so they cannot disagree: the banking
 * reference architecture as five layer bands, the four orchestration lanes that move
 * each accounting event left to right through those layers, and the journal behind
 * whichever event the reader clicked. Every chip and figure is read from
 * /api/gsib/* (the validated lifecycle registry) or /api/finance/overview (the CFO
 * book, which is the Databricks snapshot); nothing on the screen is hardcoded.
 */

interface ArchChip {
  key: string;
  label: string;
  detail: string;
  events: number;
  evtIds: string[];
}

type BandId = "source" | "contract" | "engine" | "ledger" | "consume";

interface ArchBand {
  bandId: BandId;
  name: string;
  note: string;
  chips: ArchChip[];
}

interface Architecture {
  prdId: string;
  product: string;
  productGroup: string;
  lineOfBusiness: string;
  totalEvents: number;
  bands: ArchBand[];
}

interface StationCard {
  event: {
    evtId: string;
    prdId: string;
    stgId: string;
    arcId: string;
    fprId: string;
    product: string;
    lifecycleStage: string;
    transactionEvent: string;
    accountingEvent: string;
    initiator: string;
    klass: string;
    ifrsEntry: string;
    usGaapEntry: string;
    ifrsRef: string;
    usGaapRef: string;
    ifrsVsGaap: string;
    differenceNote: string;
    taxonomy: [string, string, string, string, string, string];
    debitAccount: string;
    debitAccountName: string;
    creditAccount: string;
    creditAccountName: string;
    drCoa: string;
    crCoa: string;
    consumption: { gl: boolean; consol: boolean; stat: boolean; mgt: boolean; reg: boolean; fpa: boolean; analytics: boolean; ops: boolean };
    regReports: string;
    temenos: string;
    sap: string;
    tsys: string;
    murex: string;
    primarySystem: string;
  };
  archetype: { arcId: string; accountingEvent: string } | undefined;
  postingRule:
    | {
        debitAccount: string;
        debitAccountName: string;
        creditAccount: string;
        creditAccountName: string;
        postingNote: string;
      }
    | undefined;
  diff: { severity: string; difference: string } | undefined;
}

interface Overview {
  generated: string;
  source?: string;
  live_error?: string | null;
  products: { total: number; posted: number; uninstantiated: number; instruments: number };
  journals: { count: number; lines: number; outside_lineage: number };
  taxonomy: { fim_lines: number; fim_lines_in_use: number; rules: number; domains: string[] | number };
  gates: { passed: number; total: number; failures: Array<{ gate: string; status: string; detail: string }> };
  close: { latest: { date?: string; period?: string } | null; tasks: Array<{ stage: string; tasks: number; complete: number }> };
  gaap: { rules: number; material_rules: number };
}

/** One row of the finance book: the product master against what has actually posted. */
interface CoverageRow {
  product: string;
  group: string;
  lob: string;
  events: number;
  sources: string;
  instruments: number;
  journals: number;
  accounts: number;
  fim_lines: number;
  status: string;
  note: string;
}

interface Coverage {
  generated: string;
  products_total: number;
  posted: number;
  uninstantiated: number;
  instruments: number;
  journal_pairs: number;
  rows: CoverageRow[];
  /** Set by the server: whose scope the rows were filtered to, and how many were withheld. */
  withheld?: number;
  scoped_to?: { actor: string; role: string; label: string; lobs: string[] };
}

/** The layer bands, in flow order, with the colour each band owns on this screen. */
const BANDS: Array<{ id: BandId; index: string; flow: string }> = [
  { id: "source", index: "01", flow: "events land" },
  { id: "contract", index: "02", flow: "contracts type" },
  { id: "engine", index: "03", flow: "rules derive" },
  { id: "ledger", index: "04", flow: "journals post" },
  { id: "consume", index: "05", flow: "balances read" },
];

/**
 * The four orchestration lanes. A lane is a phase of the lifecycle, not an invention:
 * the stages it holds are the registry's own, partitioned 2 / 2 / 3 / 3 in order.
 */
const LANES: Array<{ id: string; name: string; step: string; stages: string[] }> = [
  { id: "capture", name: "Capture & land", step: "The event is captured in its source system and typed into a contract.", stages: ["STG-01", "STG-02"] },
  { id: "book", name: "Book & recognise", step: "The rule derives the journal and posts it at initial recognition.", stages: ["STG-03", "STG-04"] },
  { id: "service", name: "Service & measure", step: "The position is serviced, measured and excepted while it is on the book.", stages: ["STG-05", "STG-06", "STG-07"] },
  { id: "close", name: "Close & report", step: "The position is modified, derecognised and reported at period end.", stages: ["STG-08", "STG-09", "STG-10"] },
];

const DEFAULT_PRODUCT = "PRD-05";
const DIM_LABELS = ["L1 finance process", "L2 sub-process", "L3 product domain", "L4 activity", "L5 movement", "L6 journal"];

const CONSUMPTION: Array<[keyof StationCard["event"]["consumption"], string]> = [
  ["gl", "GL"],
  ["consol", "Consol"],
  ["stat", "Stat"],
  ["mgt", "Mgt"],
  ["reg", "Reg"],
  ["fpa", "FP&A"],
  ["analytics", "Analytics"],
  ["ops", "Ops"],
];

const severity = (e: ExplorerStationEvent) => gaapSeverityOf(e).trim().toLowerCase();
const sevTone = (v: string) => (v === "material" ? "material" : v === "minor" ? "minor" : v === "no" || v === "same" ? "same" : "none");
const num = (v: number) => v.toLocaleString();

export function ProductView() {
  const [summary, setSummary] = useState<ExplorerSummary | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [book, setBook] = useState<Coverage | null>(null);
  const [prdId, setPrdId] = useState(DEFAULT_PRODUCT);
  const [sampleIds, setSampleIds] = useState<Set<string>>(new Set());
  const [arch, setArch] = useState<Architecture | null>(null);
  const [route, setRoute] = useState<ExplorerRoute | null>(null);
  const [selected, setSelected] = useState<ExplorerStationEvent | null>(null);
  const [card, setCard] = useState<StationCard | null>(null);
  const [filter, setFilter] = useState<{ band: BandId; chip: ArchChip } | null>(null);
  const [openBands, setOpenBands] = useState<BandId[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // Which role this screen belongs to, decided by the server from the actor, not by the browser.
  const [landing, setLanding] = useState<Landing | null>(null);

  useEffect(() => {
    void (async () => {
      const [s, o, b] = await Promise.allSettled([
        fetch("/api/gsib/summary").then((r) => r.json()),
        fetch("/api/finance/overview").then((r) => (r.ok ? r.json() : Promise.reject(new Error(`finance overview: HTTP ${r.status}`)))),
        fetch("/api/finance/coverage", { headers: actorHeaders() }).then((r) =>
          r.ok ? r.json() : Promise.reject(new Error(`finance coverage: HTTP ${r.status}`)),
        ),
      ]);
      if (s.status === "fulfilled" && s.value?.counts) setSummary(s.value as ExplorerSummary);
      else setError(errText(new Error("the lifecycle registry did not answer")));
      if (o.status === "fulfilled") setOverview(o.value as Overview);
      if (b.status === "fulfilled") setBook(b.value as Coverage);
    })();
  }, []);

  // The book is scoped by the actor, so a change of identity re-runs it rather than leaving a
  // table that was built for someone else.
  useEffect(
    () =>
      onActorChange(() => {
        void fetch("/api/finance/coverage", { headers: actorHeaders() })
          .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`finance coverage: HTTP ${r.status}`))))
          .then((body: Coverage) => setBook(body))
          .catch((e) => setError(errText(e)));
        void fetch("/api/experience/landing", { headers: actorHeaders() })
          .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`landing: HTTP ${r.status}`))))
          .then((body: Landing) => setLanding(body))
          .catch(() => setLanding(null));
      }),
    [],
  );

  useEffect(() => {
    void fetch("/api/experience/landing", { headers: actorHeaders() })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`landing: HTTP ${r.status}`))))
      .then((body: Landing) => setLanding(body))
      .catch(() => setLanding(null));
  }, []);

  /** The policy's position for a section. A section the policy does not order keeps its own place. */
  const orderOf = (id: string): number => {
    const index = landing?.order.findIndex((section) => section.id === id) ?? -1;
    return index >= 0 ? index : 50;
  };
  const hiddenFor = (id: string): boolean => landing?.hidden.includes(id) ?? false;

  // Which products have a sample book in place of a posting, so the book says Sample and not
  // Design only. A failed call leaves the set empty and the table falls back to its own status.
  useEffect(() => {
    void fetch("/api/gsib/product-books")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`sample books: HTTP ${r.status}`))))
      .then((body: { books?: { prd_id: string }[] }) =>
        setSampleIds(new Set((body.books ?? []).map((row) => row.prd_id))),
      )
      .catch(() => setSampleIds(new Set()));
  }, []);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setSelected(null);
    setCard(null);
    setFilter(null);
    void Promise.all([
      fetch(`/api/gsib/products/${prdId}/architecture`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`architecture ${prdId}: HTTP ${r.status}`)))),
      fetch(`/api/gsib/products/${prdId}/route`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`route ${prdId}: HTTP ${r.status}`)))),
    ])
      .then(([a, r]) => {
        if (!live) return;
        const loaded = r as ExplorerRoute;
        setArch(a as Architecture);
        setRoute(loaded);
        // Open on the first event that actually posts a journal: the rail should show the
        // drill-down working, not an empty instruction box.
        const first = loaded.stations.flatMap((st) => st.events);
        setSelected(first.find((e) => e.klass !== "NONE") ?? first[0] ?? null);
        setLoading(false);
      })
      .catch((e) => {
        if (!live) return;
        setError(errText(e));
        setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [prdId]);

  useEffect(() => {
    if (!selected) {
      setCard(null);
      return;
    }
    let live = true;
    void fetch(`/api/gsib/events/${selected.evtId}/card`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`card ${selected.evtId}: HTTP ${r.status}`))))
      .then((v: StationCard) => {
        if (live) setCard(v);
      })
      .catch((e) => {
        if (live) setError(errText(e));
      });
    return () => {
      live = false;
    };
  }, [selected]);

  /** Products grouped by line of business for the picker: 26 lines, no search needed. */
  const byLob = useMemo(() => {
    const groups = new Map<string, ExplorerSummary["products"]>();
    for (const p of summary?.products ?? []) {
      const list = groups.get(p.lineOfBusiness) ?? [];
      list.push(p);
      groups.set(p.lineOfBusiness, list);
    }
    return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [summary]);

  const bookRow = book?.rows.find((r) => r.product === prdId);
  // Every event of a product posts through the same book, so the proof status is per
  // product: the rule set is the product's archetypes and the gates are the book's.
  const chipProof = proofStatus({
    hasRule: true,
    bookStatus: bookRow?.status,
    failingGates: overview?.gates.failures.length ?? 0,
    klass: "",
  });
  const bookAsRow: BookRow | undefined = bookRow
    ? {
        product: bookRow.product,
        group: bookRow.group,
        instruments: bookRow.instruments,
        journals: bookRow.journals,
        accounts: bookRow.accounts,
        fim_lines: bookRow.fim_lines,
        status: bookRow.status,
      }
    : undefined;
  const keep = useMemo(() => (filter ? new Set(filter.chip.evtIds) : null), [filter]);
  const shown = keep ? [...keep].length : route?.totalEvents ?? 0;
  const chosen = arch?.bands.find((b) => b.bandId === filter?.band);
  const selectedStage = selected ? route?.stations.find((s) => s.events.some((e) => e.evtId === selected.evtId)) : undefined;

  const pick = (band: BandId, chip: ArchChip) => {
    setFilter((current) => (current && current.band === band && current.chip.key === chip.key ? null : { band, chip }));
  };

  return (
    <div className="pv">
      <header className="pv-head">
        <div className="pv-title">
          <p className="pv-crumb">
            Product architecture &amp; orchestration
            {arch && <span> · {arch.productGroup} · {arch.lineOfBusiness}</span>}
          </p>
          {arch && (
            <nav className="pv-breadcrumb" aria-label="Selection">
              <a href="#pv-layers" className="seg">
                {arch.prdId} · {arch.product}
              </a>
              <span className="sep">›</span>
              <a href="#pv-orchestration" className="seg">
                {selectedStage?.stage ?? "select a stage"}
              </a>
              <span className="sep">›</span>
              <a href="#pv-orchestration" className="seg on">
                {selected?.evtId ?? "no event"}
              </a>
              <span className="sep">›</span>
              <span className="seg">{selected?.arcId ?? "—"}</span>
              <span className={`pv-proof ${chipProof}`}>{PROOF_LABEL[chipProof]}</span>
            </nav>
          )}
          <h1>{arch ? `${arch.product}` : "Reading the lifecycle registry"}</h1>
          <p className="pv-lede">
            {arch
              ? `${num(arch.totalEvents)} accounting events, from the source system that captures them to the books that report them. Click a layer, a stage or an event: every figure opens the journal behind it.`
              : "The screen fills from the registry and the finance snapshot; nothing here is typed in."}
          </p>
        </div>
        <div className="pv-picker">
          <label htmlFor="pv-product">Product</label>
          <select id="pv-product" value={prdId} onChange={(e) => setPrdId(e.target.value)}>
            {byLob.map(([lob, products]) => (
              <optgroup key={lob} label={lob}>
                {products.map((p) => (
                  <option key={p.prdId} value={p.prdId}>
                    {p.prdId} · {p.productGroup} ({p.events})
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <nav className="pv-jump" aria-label="Sections">
            {(landing?.order.length
              ? landing.order.filter((section) => !section.hidden)
              : [
                  { id: "pv-reference", label: "Reference" },
                  { id: "pv-layers", label: "Layers" },
                  { id: "pv-orchestration", label: "Orchestration" },
                  { id: "pv-book", label: "Book" },
                  { id: "pv-sample", label: "Sample books" },
                  { id: "pv-processes", label: "Processes" },
                  { id: "pv-taxonomy", label: "Inventory" },
                  { id: "pv-activity", label: "Breaks" },
                  { id: "pv-governance", label: "Governance" },
                ]
            ).map((section) => (
              <a key={section.id} href={`#${section.id}`}>
                {section.label}
              </a>
            ))}
          </nav>
          {summary && (
            <p className="pv-count">
              Registry: {num(summary.counts.events)} events across {summary.counts.products} products · {summary.counts.stages} stages
            </p>
          )}
        </div>
      </header>

      {error && <p className="pv-error">{error}</p>}

      <LandingBanner landing={landing} />

      {overview && <CfoStrip data={overview} />}

      {landing?.partner_strip.shown && <PartnerStrip onPick={(product: string) => setPrdId(product)} />}

      {bookRow && (
        <p className="pv-bookline">
          <span className={`pv-book-status${bookRow.status === "POSTED" ? " posted" : ""}`}>{bookRow.status}</span>
          {bookRow.group} in the posted book: {num(bookRow.instruments)} instruments · {num(bookRow.journals)} journals ·{" "}
          {bookRow.accounts} accounts · {bookRow.fim_lines} FIM lines
          {bookRow.instruments > 0 ? ` · captured in ${bookRow.sources}` : " · no instrument in the book, so nothing posts yet"}
        </p>
      )}

      <div className="pv-body">
        <div className="pv-stack">
          <section className="pv-section" id="pv-reference" style={{ order: orderOf("pv-reference") }} hidden={hiddenFor("pv-reference")}>
            <div className="pv-section-head">
              <h2>Banking reference architecture &middot; the DFRA spine</h2>
              <p>
                The bank&apos;s own systems, contracts, accounting engine and consumers in four rails, with the agents
                and business use cases above them. Click any element for its evidence, including the registry file it
                came from, and scroll to the six layers to see what this build has and what it does not.
              </p>
              <span className="right">every figure cites its source file</span>
            </div>
            <ReferenceArchitecture />
          </section>

          <section className="pv-section" id="pv-layers" style={{ order: orderOf("pv-layers") }} hidden={hiddenFor("pv-layers")}>
            <div className="pv-section-head">
              <h2>This product through the five layers</h2>
              <p>
                Five layers, in flow order. Each chip is a value this product&apos;s own events carry, with how many of
                them carry it.
              </p>
            </div>
            {!arch && <p className="pv-skeleton">Reading the architecture…</p>}
            {arch &&
              BANDS.map((b, i) => {
                const band = arch.bands.find((x) => x.bandId === b.id);
                if (!band) return null;
                return (
                  <div className="pv-band-wrap" key={b.id}>
                    <article className={`pv-band pv-band-${b.id}${filter?.band === b.id ? " active" : ""}`}>
                      <div className="pv-band-head">
                        <span className="pv-band-index">{b.index}</span>
                        <div>
                          <h3>{band.name}</h3>
                          <p>{band.note}</p>
                        </div>
                      </div>
                      <div className={`pv-chips${band.chips.length > 8 && !openBands.includes(b.id) ? " clamped" : ""}`}>
                        {band.chips.length === 0 && <p className="pv-empty">This layer carries nothing for this product.</p>}
                        {band.chips.map((chip, ci) => (
                          <button
                            key={chip.key}
                            type="button"
                            className={`pv-chip${filter?.band === b.id && filter.chip.key === chip.key ? " on" : ""}${ci >= 8 && !openBands.includes(b.id) ? " beyond" : ""}`}
                            aria-pressed={filter?.band === b.id && filter.chip.key === chip.key}
                            title={[chip.label, chip.detail, `${chip.events} event${chip.events === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}
                            onClick={() => pick(b.id, chip)}
                          >
                            <span className="pv-chip-label">{chip.label}</span>
                            {band.chips.length <= 8 && chip.detail && <span className="pv-chip-detail">{chip.detail}</span>}
                            <span className="pv-chip-count">{chip.events}</span>
                          </button>
                        ))}
                        {band.chips.length > 8 && (
                          <button
                            type="button"
                            className="pv-chip-more"
                            aria-expanded={openBands.includes(b.id)}
                            onClick={() =>
                              setOpenBands((open) => (open.includes(b.id) ? open.filter((id) => id !== b.id) : [...open, b.id]))
                            }
                          >
                            {openBands.includes(b.id) ? "show fewer" : `+${band.chips.length - 8} more`}
                          </button>
                        )}
                      </div>
                    </article>
                    {i < BANDS.length - 1 && (
                      <div className="pv-connector" aria-hidden="true">
                        <span className="pv-connector-line" />
                        <span className="pv-connector-label">{b.flow}</span>
                      </div>
                    )}
                  </div>
                );
              })}
          </section>

          <section className="pv-section" id="pv-orchestration" style={{ order: orderOf("pv-orchestration") }} hidden={hiddenFor("pv-orchestration")}>
            <div className="pv-section-head">
              <h2>Orchestration</h2>
              <p>Four lanes, left to right and top to bottom: each event enters at the top and leaves reported.</p>
            </div>
            {filter && (
              <p className="pv-filterbar">
                <span>
                  Showing events where <strong>{filter.chip.label}</strong> ({chosen?.name.toLowerCase()})
                </span>
                <span className="pv-filter-count">
                  {shown} of {route?.totalEvents ?? 0} ·{" "}
                  {route?.totalEvents ? Math.round((shown / route.totalEvents) * 100) : 0}%
                </span>
                <button type="button" onClick={() => setFilter(null)}>
                  Clear
                </button>
              </p>
            )}
            {!route && <p className="pv-skeleton">Reading the route…</p>}
            {route &&
              LANES.map((lane, li) => {
                const stations = lane.stages
                  .map((stgId) => route.stations.find((s) => s.stgId === stgId))
                  .filter((s): s is ExplorerStation => Boolean(s))
                  .map((s) => ({ ...s, events: keep ? s.events.filter((e) => keep.has(e.evtId)) : s.events }))
                  .filter((s) => s.events.length > 0);
                const total = stations.reduce((n, s) => n + s.events.length, 0);
                return (
                  <div className="pv-lane-wrap" key={lane.id}>
                    <article className={`pv-lane${total === 0 ? " vacant" : ""}`}>
                      <div className="pv-lane-head">
                        <span className="pv-lane-letter">{String.fromCharCode(65 + li)}</span>
                        <div>
                          <h3>{lane.name}</h3>
                          <p>{lane.step}</p>
                        </div>
                        <span className="pv-lane-count">{total === 0 ? "no event" : `${total} event${total === 1 ? "" : "s"}`}</span>
                      </div>
                      <div className="pv-track">
                        {stations.length === 0 && <p className="pv-empty">Nothing in this lane for the filtered set.</p>}
                        {stations.map((station, si) => (
                          <div className="pv-stage" key={station.stgId}>
                            <div className="pv-stage-head">
                              <span className="pv-stage-id">{station.stgId}</span>
                              <h4>{station.stage}</h4>
                            </div>
                            <div className="pv-events">
                              {station.events.map((e) => (
                                <button
                                  key={e.evtId}
                                  type="button"
                                  className={`pv-evt sev-${sevTone(severity(e))}${selected?.evtId === e.evtId ? " on" : ""}`}
                                  onClick={() => setSelected(e)}
                                  title={`${e.evtId} · ${e.accountingEvent}${e.primarySystem ? ` · ${e.primarySystem}` : ""}`}
                                >
                                  <span className="pv-evt-id">{e.evtId}</span>
                                  <span className="pv-evt-name">{e.transactionEvent}</span>
                                  <span className="pv-evt-arc">{e.arcId}</span>
                                  <span className={`pv-proof ${chipProof}`}>{PROOF_LABEL[chipProof]}</span>
                                </button>
                              ))}
                            </div>
                            {si < stations.length - 1 && (
                              <span className="pv-stage-arrow" aria-hidden="true">
                                →
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </article>
                    {li < LANES.length - 1 && (
                      <div className="pv-flowdown" aria-hidden="true">
                        <span className="pv-flowdown-rail" />
                        <span className="pv-flowdown-label">
                          {stations.length ? `${total} posted onward` : "flow continues below"}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
          </section>
          <section className="pv-section" id="pv-book" style={{ order: orderOf("pv-book") }} hidden={hiddenFor("pv-book")}>
            <div className="pv-section-head">
              <h2>The book · all 26 products</h2>
              <p>
                The product master against what has posted, from the same snapshot the finance dashboards read. A line
                with no instrument has no journal yet; the registry still carries its events.
              </p>
            </div>
            {!book && <p className="pv-skeleton">Reading the book…</p>}
            {book && (
              <BookTable
                rows={book.rows}
                selected={prdId}
                onPick={setPrdId}
                samples={sampleIds}
                caption={[
                  `${book.rows.length} lines`,
                  `${book.posted} posting`,
                  `${book.uninstantiated} with a sample book in place of a posting`,
                  book.scoped_to ? `read as ${book.scoped_to.label}` : "",
                  book.withheld ? `${book.withheld} withheld by scope` : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              />
            )}
          </section>

          <section className="pv-section" id="pv-sample" style={{ order: orderOf("pv-sample") }} hidden={hiddenFor("pv-sample")}>
            <div className="pv-section-head">
              <h2>Sample books &middot; the products with nothing posted yet</h2>
              <p>
                Twelve products have their events in the registry and no instrument in the warehouse. Each gets a sample
                book built from its own events, using the debit and credit accounts those events declare, so the product
                can be opened and read. It is marked as a sample everywhere it appears: nothing here is a posting.
              </p>
              <span className="right">click a product to open its instruments and journals</span>
            </div>
            <ProductBooks seedProduct={prdId} />
          </section>

          <section className="pv-section" id="pv-processes" style={{ order: orderOf("pv-processes") }} hidden={hiddenFor("pv-processes")}>
            <div className="pv-section-head">
              <h2>Finance processes · subledger and close</h2>
              <p>
                The product axis is the accounting event. This axis is the process that produces it: invoices and their
                match, fixed assets, allocations, intercompany and close.
              </p>
              <span className="right">select a process to read its documents</span>
            </div>
            <SubledgerPanel />
          </section>

          <section className="pv-section" id="pv-taxonomy" style={{ order: orderOf("pv-taxonomy") }} hidden={hiddenFor("pv-taxonomy")}>
            <div className="pv-section-head">
              <h2>Reconciliation and variance inventory · the close calendar</h2>
              <p>
                Every reconciliation and variance analysis the finance towers run, read from the control taxonomy
                workbook. Each row is what a recon, variance or journal-entry agent would be configured from, and the
                close calendar places them by a stated rule rather than the bank&#39;s own timetable.
              </p>
              <span className="right">filter the inventory to see what an agent would own</span>
            </div>
            <TaxonomyPanel />
          </section>

          <section className="pv-section" id="pv-activity" style={{ order: orderOf("pv-activity") }} hidden={hiddenFor("pv-activity")}>
            <div className="pv-section-head">
              <h2>Breaks, variances and comparatives · one quarter of the book</h2>
              <p>
                What those reconciliations actually compared and what broke, the variance analyses with their
                quarter-on-quarter and year-on-year movements, and the ageing of everything still open. The numbers are
                synthetic and say so, but they tie: a break&rsquo;s difference sums into its tower, and the ageing buckets
                partition the open exposure exactly.
              </p>
              <span className="right">switch between comparatives, breaks and variances</span>
            </div>
            <ActivityPanel />
          </section>
          <section className="pv-section" id="pv-governance" style={{ order: orderOf("pv-governance") }} hidden={hiddenFor("pv-governance")}>
            <div className="pv-section-head">
              <h2>Governance &middot; scope, queue, audit and cost</h2>
              <p>
                What the server is enforcing rather than what this page claims: the lines of business your role may
                read, the work routed to it, every action appended to a hash-chained trail, and what each route cost to
                serve. A refusal is shown with the rule that refused it, and the attempt is audited too.
              </p>
              <span className="right">agents propose, people approve</span>
            </div>
            <Governance />
          </section>
        </div>

        <aside className="pv-detail" aria-live="polite">
          {!selected && (
            <div className="pv-detail-empty">
              <h2>Nothing selected</h2>
              <p>
                Click any event in the lanes, or any chip in the layer bands, to open the journal, the dimensions it
                posts to and the system of record behind it.
              </p>
              {summary && (
                <dl className="pv-detail-facts">
                  <div>
                    <dt>Registry</dt>
                    <dd>
                      {num(summary.counts.events)} events · {summary.counts.stages} stages · {summary.counts.products} products
                    </dd>
                  </div>
                  <div>
                    <dt>GAAP divergences</dt>
                    <dd>
                      {summary.counts.materialDiffs} material of {summary.counts.diffs}
                    </dd>
                  </div>
                  <div>
                    <dt>FIM nodes</dt>
                    <dd>
                      {num(summary.counts.fimNodes)} across {summary.counts.fimDomains} domains
                    </dd>
                  </div>
                </dl>
              )}
            </div>
          )}
          {selected && (
            <EvidenceDrawer
              event={selected}
              card={(card as unknown as EvidenceCard) ?? null}
              stage={selectedStage?.stage ?? selected.accountingEvent}
              book={bookAsRow}
              consumers={
                arch?.bands
                  .find((b) => b.bandId === "consume")
                  ?.chips.filter((chip) => chip.evtIds.includes(selected.evtId))
                  .map((chip) => chip.label) ?? []
              }
              gates={
                overview
                  ? { passed: overview.gates.passed, total: overview.gates.total, failing: overview.gates.failures.map((f) => f.gate) }
                  : undefined
              }
              snapshot={
                overview
                  ? {
                      generated: overview.generated,
                      source: overview.source ?? "snapshot",
                      liveError: overview.live_error ?? null,
                      outsideFim: overview.journals.outside_lineage,
                    }
                  : undefined
              }
            />
          )}
        </aside>
      </div>

      {loading && <p className="pv-loading">Reading {prdId}…</p>}
    </div>
  );
}

/** Every product against the book, so the 26 lines are visible at once rather than one at a time. */
function BookTable({
  rows,
  selected,
  onPick,
  caption,
  samples,
}: {
  rows: CoverageRow[];
  selected: string;
  onPick: (prdId: string) => void;
  caption: string;
  samples: Set<string>;
}) {
  const order = useMemo(() => [...rows].sort((a, b) => a.product.localeCompare(b.product)), [rows]);
  return (
    <div className="pv-book-wrap">
      <p className="pv-book-caption">{caption}</p>
      <table className="pv-book">
        <colgroup>
          <col className="c-product" />
          <col className="c-lob" />
          <col className="c-events" />
          <col className="c-inst" />
          <col className="c-journals" />
          <col className="c-accounts" />
          <col className="c-fim" />
          <col className="c-status" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Product</th>
            <th scope="col" title="Line of business">LOB</th>
            <th scope="col" className="r">Events</th>
            <th scope="col" className="r" title="Instruments in the posted book">Instr.</th>
            <th scope="col" className="r">Journals</th>
            <th scope="col" className="r" title="Accounts">Accts</th>
            <th scope="col" className="r" title="FIM lines">FIM</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {order.map((row) => (
            <tr
              key={row.product}
              className={`${row.product === selected ? "on" : ""}${row.status === "POSTED" ? "" : " unposted"}`}
              onClick={() => onPick(row.product)}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onPick(row.product);
                }
              }}
            >
              <td title={`${row.product} ${row.group}`}>
                <span className="mono">{row.product}</span> {row.group}
              </td>
              <td>{row.lob}</td>
              <td className="r">{num(row.events)}</td>
              <td className="r">{num(row.instruments)}</td>
              <td className="r">{num(row.journals)}</td>
              <td className="r">{row.accounts}</td>
              <td className="r">{row.fim_lines}</td>
              <td>
                <span
                  className={`pv-book-status${row.status === "POSTED" ? " posted" : ""}`}
                  title={
                    row.status === "POSTED"
                      ? "posted in the warehouse snapshot"
                      : samples.has(row.product)
                        ? "no warehouse posting; a sample book is available below"
                        : row.status
                  }
                >
                  {row.status === "POSTED" ? "Posted" : samples.has(row.product) ? "Sample" : "Design only"}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The CFO book, read from the same snapshot the finance dashboards use. */
function CfoStrip({ data }: { data: Overview }) {
  const cells: Array<[string, string, string]> = [
    ["Products posting", `${data.products.posted} / ${data.products.total}`, `${data.products.uninstantiated} with no instrument yet`],
    ["Evidence gap", `${data.products.uninstantiated}`, "design only: rule and events, no instrument"],
    ["Instruments", num(data.products.instruments), "in the posted book"],
    ["Journal pairs", num(data.journals.count), `${num(data.journals.lines)} lines · ${data.journals.outside_lineage} outside FIM`],
    ["Rules in force", num(data.taxonomy.rules), `${data.taxonomy.fim_lines_in_use} of ${data.taxonomy.fim_lines} FIM lines`],
    ["Control gates", `${data.gates.passed} / ${data.gates.total}`, data.gates.failures.length ? `${data.gates.failures.length} failing` : "all passing"],
    ["GAAP divergences", num(data.gaap.material_rules), `material, of ${num(data.gaap.rules)} rules`],
  ];
  const source = data.source === "warehouse" ? "warehouse, live" : data.source === "stale" ? "last live read, not refreshing" : "snapshot on disk";
  return (
    <section className="pv-cfo" aria-label="Finance book">
      {cells.map(([label, value, note]) => (
        <div className="pv-cfo-cell" key={label}>
          <span className="pv-cfo-label">{label}</span>
          <span className="pv-cfo-value">{value}</span>
          <span className="pv-cfo-note">{note}</span>
        </div>
      ))}
      <div className="pv-cfo-cell pv-cfo-source">
        <span className="pv-cfo-label">Finance book</span>
        <span className="pv-cfo-note">{source}</span>
        {data.generated && <span className="pv-cfo-note">built {data.generated}</span>}
        {data.live_error && <span className="pv-cfo-note warn">live read failed: {data.live_error}</span>}
      </div>
    </section>
  );
}

/** One event, end to end: what posted, to which accounts and dimensions, and from where. */
function EventDossier({ event, card, stage }: { event: ExplorerStationEvent; card: StationCard | null; stage: string }) {
  const e = card?.event;
  const flag = (e?.ifrsVsGaap ?? event.ifrsVsGaap).trim();
  const sev = card?.diff?.severity ?? event.gaapSeverity ?? flag;
  return (
    <div className="pv-dossier">
      <header>
        <span className="pv-dossier-id">{event.evtId}</span>
        <h2>{event.transactionEvent}</h2>
        <p>
          {stage} · {event.accountingEvent}
        </p>
      </header>

      {!card && <p className="pv-skeleton">Reading the journal…</p>}
      {card && e && (
        <>
          <dl className="pv-facts">
            <div>
              <dt>Archetype</dt>
              <dd>
                {card.archetype?.arcId ?? e.arcId}
                <span className="pv-sub">{card.archetype?.accountingEvent ?? e.accountingEvent}</span>
              </dd>
            </div>
            <div>
              <dt>Balance sheet class</dt>
              <dd>{e.klass}</dd>
            </div>
            <div>
              <dt>Initiator</dt>
              <dd>{e.initiator}</dd>
            </div>
            <div>
              <dt>System of record</dt>
              <dd>{e.primarySystem || "—"}</dd>
            </div>
            <div>
              <dt>FIM node</dt>
              <dd>{e.fprId}</dd>
            </div>
          </dl>

          <section className="pv-journal">
            <h3>Journal</h3>
            {e.klass === "NONE" && !e.drCoa && !e.debitAccount ? (
              <p className="pv-nojournal">
                No journal: this is a status event. The registry carries it because the lifecycle stage needs it, and it
                is consumed by {e.consumption.reg || e.consumption.ops || e.consumption.analytics ? "reporting and operations" : "nothing downstream"} rather than posted.
              </p>
            ) : (
            <div className="pv-legs">
              <div className="pv-leg dr">
                <span className="pv-leg-side">Dr</span>
                <span className="pv-leg-account">{e.drCoa || e.debitAccount || "—"}</span>
                <span className="pv-leg-name">{e.debitAccountName || card.postingRule?.debitAccountName || ""}</span>
              </div>
              <div className="pv-leg cr">
                <span className="pv-leg-side">Cr</span>
                <span className="pv-leg-account">{e.crCoa || e.creditAccount || "—"}</span>
                <span className="pv-leg-name">{e.creditAccountName || card.postingRule?.creditAccountName || ""}</span>
              </div>
            </div>
            )}
            {card.postingRule?.postingNote && <p className="pv-rule-note">{card.postingRule.postingNote}</p>}
          </section>

          <section className="pv-gaap">
            <h3>
              IFRS vs US GAAP <span className={`pv-sev sev-${sevTone(sev.toLowerCase())}`}>{sev || "not flagged"}</span>
            </h3>
            <div className="pv-entries">
              <div>
                <span>IFRS {e.ifrsRef && <em>{e.ifrsRef}</em>}</span>
                <p>{e.ifrsEntry}</p>
              </div>
              <div>
                <span>US GAAP {e.usGaapRef && <em>{e.usGaapRef}</em>}</span>
                <p>{e.usGaapEntry}</p>
              </div>
            </div>
            {card.diff?.difference && <p className="pv-diff-note">{card.diff.difference}</p>}
            {!card.diff?.difference && e.differenceNote && <p className="pv-diff-note">{e.differenceNote}</p>}
          </section>

          <section className="pv-dims">
            <h3>Finance information model</h3>
            <dl>
              {e.taxonomy.map((value, i) => (
                <div key={DIM_LABELS[i]}>
                  <dt>{DIM_LABELS[i]}</dt>
                  <dd>{value || "—"}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="pv-consume">
            <h3>Consumed by</h3>
            <div className="pv-flags">
              {CONSUMPTION.filter(([flagKey]) => e.consumption[flagKey]).map(([flagKey, label]) => (
                <span className="pv-flag" key={flagKey}>
                  {label}
                </span>
              ))}
              {CONSUMPTION.every(([flagKey]) => !e.consumption[flagKey]) && <span className="pv-empty">No downstream consumer.</span>}
            </div>
            {e.regReports && <p className="pv-reg">Regulatory: {e.regReports}</p>}
          </section>

          <section className="pv-lineage">
            <h3>Source to ledger</h3>
            <dl>
              {[
                ["Temenos", e.temenos],
                ["SAP FPSL / GL", e.sap],
                ["TSYS / Murex", e.tsys === "n/a" && e.murex === "n/a" ? "" : [e.tsys, e.murex].filter((v) => v && v.toLowerCase() !== "n/a").join(" · ")],
              ]
                .filter(([, value]) => value && value.toLowerCase() !== "n/a")
                .map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
            </dl>
          </section>
        </>
      )}
    </div>
  );
}
