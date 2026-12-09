/**
 * One read that the Product Architecture and Orchestration screen is built from.
 *
 * The screen used to make six calls and add things up in the browser, which is how two tabs end up
 * disagreeing about how many events a product has. Everything here is derived once, from the
 * registry's own columns and the snapshots the rest of the API already serves, and the response says
 * where each figure came from.
 *
 * Two rules run through it:
 *
 *   of global   every product figure travels beside its portfolio figure, so "36 of 394" is one
 *               object rather than two numbers a component might pair up wrongly.
 *   plainly     where the data cannot answer a question the screen asks, `missing` says so in a
 *               sentence, and the field is null rather than zero. Breaks, for instance, are held by
 *               tower and reconciliation, not by product: no amount of arithmetic makes them
 *               product-level.
 *
 *   GET /api/gsib/products/:id/view   one product, or ALL for the portfolio
 */
import { warehouseFacts, type LiveFacts } from "./warehouseFacts.js";
import { liveProductView } from "./liveView.js";
import express from "express";
import { GsibEvent, GsibRegistry, loadGsibRegistry } from "./gsib.js";
import { scopeFor, mayRead } from "./access.js";
import { financeSnapshot } from "./finance.js";
import { productBooks, type SampleBook } from "./productBooks.js";
import { activitySnapshot, ageBucket } from "./processActivity.js";
import { taxonomySnapshot, closeStage, varianceStage } from "./taxonomy.js";
import { workflowQueue, routingRule } from "./workflow.js";
import { referenceArchitecture } from "./referenceArchitecture.js";

export type ProductStatus = "Posted" | "Sample" | "Design only";

export type StatusDefinition = { value: ProductStatus; means: string };

export const STATUS_DEFINITIONS: StatusDefinition[] = [
  { value: "Posted", means: "the warehouse holds instruments for this product and its journals are in the posted book" },
  { value: "Sample", means: "nothing has posted, so the book shown is a sample built from this product's own registry events" },
  { value: "Design only", means: "the registry designs the product and its events, and nothing has been booked against it yet" },
];

export type EvidenceKind = "verified" | "defined" | "gap";

export type ViewEvent = {
  evtId: string;
  business: string;
  accounting: string;
  stageId: string;
  stage: string;
  archetype: string;
  klass: string;
  klassLabel: string;
  dr: string;
  cr: string;
  drName: string;
  crName: string;
  primarySystem: string;
  initiator: string;
  fim: { fprId: string; l1: string; l2: string; l3: string; l4: string; l5: string; l6: string };
  consumers: string[];
  bookable: boolean;
  evidence: EvidenceKind;
  evidenceWhy: string;
  ifrs: { entry: string; ref: string };
  usGaap: { entry: string; ref: string };
  divergence: string;
  regReports: string;
};

export type LayerChip = { key: string; label: string; detail: string; events: number; globalEvents: number; evtIds: string[] };
export type LayerBand = { bandId: "source" | "contract" | "engine" | "ledger" | "consume"; name: string; note: string; chips: LayerChip[] };

export type ProductViewPayload = {
  scope: {
    kind: "product" | "all";
    actor: string;
    role: string;
    lobs: string[];
    withheldProducts: number;
  };
  product: { prdId: string; group: string; lob: string; label: string } | null;
  status: { value: ProductStatus; why: string; definitions: StatusDefinition[]; bookable: number; catalogued: number; bookableNote: string | null } | null;
  statusSummary: Array<{ value: ProductStatus; products: number; definitions: string }>;
  products: Array<{ prdId: string; group: string; lob: string; events: number; status: ProductStatus }>;
  counts: {
    events: { product: number; global: number };
    bookable: { product: number; global: number };
    stages: { product: number; global: number };
    products: { product: number; global: number };
    accounts: { product: number; global: number };
    fimLines: { product: number; global: number };
    journals: { product: number; global: number };
  };
  stages: Array<{ stgId: string; stage: string; events: number; globalEvents: number }>;
  events: ViewEvent[];
  layers: LayerBand[];
  evidence: { verified: number; defined: number; gap: number; total: number };
  consumers: Array<{ key: string; label: string; events: number; globalEvents: number }>;
  fim: {
    byL1: Array<{ l1: string; covered: number; uncovered: number; total: number }>;
    lines: Array<{ fprId: string; l1: string; treatment: string; reference: string; events: number; inUse: boolean }>;
    counts: { total: number; inUse: number; globalTotal: number; globalInUse: number };
  };
  accounts: {
    from: "journal lines" | "event accounts";
    note: string;
    rows: Array<{ account: string; name: string; value: number; unit: "lines" | "events" }>;
    synthetic: boolean;
  };
  book: { origin: "sample" | "posted" | "none"; journals: number; lines: number; balanced: boolean | null; note: string } | null;
  coverage: { instruments: number; journals: number; accounts: number; fimLines: number; status: string; note: string; sources: string } | null;
  provenance: {
    snapshot: string;
    source: string;
    liveError: string | null;
    outsideFim: number;
    live?: {
      readAt: string;
      catalog: string;
      error: string | null;
      byFigure: Record<string, "live" | "snapshot">;
      statements: { what: string; sql: string; rows: number; ms: number }[];
    } | null;
  };
  dashboards: {
    breaks: {
      grain: string;
      byAge: Array<{ bucket: string; count: number; value: number }>;
      byCloseDay: Array<{ stage: string; count: number; value: number }>;
      towers: Array<{ tower: string; quarters: Array<{ period: string; breakRate: number; breakValue: number; compared: number }> }>;
      bubble: Array<{ tower: string; compared: number; breakRateBp: number; breaks: number }>;
      openValue: number;
      openCount: number;
    };
    gates: {
      passed: number;
      failed: number;
      enumerated: number;
      total: number;
      groups: Array<{ group: string; passed: number; failed: number; gates: Array<{ gate: string; status: string; detail: string }> }>;
      note: string;
    };
    calendar: { rule: string; stages: Array<{ stage: string; day: string; reconciliations: number; variances: number; p1: number }>; configured: boolean } | null;
    queue: {
      rule: string;
      total: number;
      byState: Array<{ state: string; count: number; exposure: number }>;
      byAge: Array<{ bucket: string; count: number; exposure: number }>;
      byRoutedTo: Array<{ role: string; count: number; exposure: number }>;
      items: Array<{ id: string; object: string; amount: number; ageDays: number; state: string; routedTo: string; reason: string; classification: string }>;
      grain: string;
    };
  };
  missing: string[];
  sources: Array<{ file: string; what: string }>;
  generated: string;
};

const KLASS_LABEL: Record<string, string> = {
  "BS-A": "Asset",
  "BS-L": "Liability",
  PL: "Profit and loss",
  OCI: "Other comprehensive income",
  NONE: "No class assigned",
};

const CONSUMERS: Array<[keyof GsibEvent["consumption"], string]> = [
  ["gl", "General ledger"],
  ["consol", "Consolidation"],
  ["stat", "Statutory reporting"],
  ["mgt", "Management reporting"],
  ["reg", "Regulatory"],
  ["fpa", "FP&A"],
  ["analytics", "Analytics"],
  ["ops", "Operations"],
];

const CONSUMER_LABEL: Record<string, string> = Object.fromEntries(CONSUMERS.map(([key, label]) => [key, label]));

const toViewEvent = (event: GsibEvent, status: ProductStatus, ruleIds: Set<string>): ViewEvent => {
  const consumers = CONSUMERS.filter(([flag]) => event.consumption[flag]).map(([flag]) => flag);
  const hasRule = Boolean(event.arcId) && ruleIds.has(event.arcId);
  const hasAccounts = Boolean(event.debitAccount) && Boolean(event.creditAccount);
  const bookable = hasRule && hasAccounts;

  const [evidence, evidenceWhy]: [EvidenceKind, string] = !bookable
    ? ["gap", !event.arcId ? "no archetype on the event" : !hasRule ? `archetype ${event.arcId} has no posting rule` : "no debit and credit account on the event"]
    : status === "Posted"
      ? ["verified", "posted to the warehouse book and carries a rule and both accounts"]
      : ["defined", `the rule and both accounts exist, and nothing has posted (${status.toLowerCase()})`];

  return {
    evtId: event.evtId,
    business: event.transactionEvent || event.accountingEvent,
    accounting: event.accountingEvent,
    stageId: event.stgId,
    stage: event.lifecycleStage,
    archetype: event.arcId,
    klass: event.klass || "NONE",
    klassLabel: KLASS_LABEL[event.klass] ?? "unclassified",
    dr: event.debitAccount,
    cr: event.creditAccount,
    drName: event.debitAccountName,
    crName: event.creditAccountName,
    primarySystem: event.primarySystem || "No primary system",
    initiator: event.initiator,
    fim: {
      fprId: event.fprId,
      l1: event.taxonomy[0],
      l2: event.taxonomy[1],
      l3: event.taxonomy[2],
      l4: event.taxonomy[3],
      l5: event.taxonomy[4],
      l6: event.taxonomy[5],
    },
    consumers,
    bookable,
    evidence,
    evidenceWhy,
    ifrs: { entry: event.ifrsEntry, ref: event.ifrsRef },
    usGaap: { entry: event.usGaapEntry, ref: event.usGaapRef },
    divergence: event.ifrsVsGaap,
    regReports: event.regReports,
  };
};

const bucket = (events: GsibEvent[], key: (event: GsibEvent) => string): Map<string, string[]> => {
  const map = new Map<string, string[]>();
  for (const event of events) {
    const value = key(event).trim() || "unassigned";
    map.set(value, [...(map.get(value) ?? []), event.evtId]);
  }
  return map;
};

function buildLayers(registry: GsibRegistry, events: GsibEvent[], global: Map<string, number>): LayerBand[] {
  const bands: Array<{ bandId: LayerBand["bandId"]; name: string; note: string; read: (event: GsibEvent) => string }> = [
    { bandId: "source", name: "Source systems", note: "the system of record each event is captured in", read: (event) => event.primarySystem },
    { bandId: "contract", name: "Landing & contracts", note: "the process area the contract is typed into", read: (event) => event.taxonomy[0] },
    { bandId: "engine", name: "Accounting engine", note: "the archetype and rule that derive the journal", read: (event) => event.arcId },
    { bandId: "ledger", name: "Ledger & measurement", note: "the balance-sheet class the journal lands in", read: (event) => event.klass },
    { bandId: "consume", name: "Consumption", note: "the books and reports that read the posted journal", read: () => "" },
  ];

  return bands.map((band) => {
    if (band.bandId === "consume") {
      const chips = CONSUMERS.map(([flag, label]) => {
        const evtIds = events.filter((event) => event.consumption[flag]).map((event) => event.evtId);
        return {
          key: flag,
          label,
          detail: "",
          events: evtIds.length,
          globalEvents: global.get(flag) ?? 0,
          evtIds,
        };
      }).filter((chip) => chip.events > 0 || chip.globalEvents > 0);
      return { bandId: band.bandId, name: band.name, note: band.note, chips };
    }
    const map = bucket(events, band.read);
    const chips = [...map.entries()]
      .map(([key, evtIds]) => ({
        key,
        label: key,
        detail: band.bandId === "ledger" ? (KLASS_LABEL[key] ?? "") : band.bandId === "engine" ? (registry.archetypes.find((arc) => arc.arcId === key)?.accountingEvent ?? "") : "",
        events: evtIds.length,
        globalEvents: global.get(`${band.bandId}:${key}`) ?? 0,
        evtIds,
      }))
      .sort((left, right) => right.events - left.events || left.label.localeCompare(right.label));
    return { bandId: band.bandId, name: band.name, note: band.note, chips };
  });
}

export function productView(
  prdIdRaw: string,
  actor: string | undefined,
  live: LiveFacts | null = null,
): ProductViewPayload | { error: string; status: number } {
  const registry = loadGsibRegistry();
  const scope = scopeFor(actor);
  const wanted = (prdIdRaw || "ALL").toUpperCase();
  const all = wanted === "ALL";

  const product = all ? null : registry.products.find((row) => row.prdId === wanted);
  if (!all && !product) return { error: `no product ${prdIdRaw} in the registry`, status: 404 };
  if (product && !mayRead(scope, product.lineOfBusiness)) {
    return { error: `${product.lineOfBusiness} is outside the scope of the ${scope.label}`, status: 403 };
  }

  const readable = registry.products.filter((row) => mayRead(scope, row.lineOfBusiness));
  const withheldProducts = registry.products.length - readable.length;
  const readableIds = new Set(readable.map((row) => row.prdId));

  const events = registry.events.filter((event) => (all ? readableIds.has(event.prdId) : event.prdId === wanted));
  const globalEvents = registry.events.filter((event) => readableIds.has(event.prdId));
  const ruleIds = new Set(registry.postingRules.map((rule) => rule.arcId));

  const coverage = financeSnapshot();
  const books = productBooks();
  const activity = activitySnapshot();
  const taxonomy = taxonomySnapshot();

  const coverageRow = product ? coverage?.coverage.rows.find((row) => row.product === product.prdId) : undefined;
  const book: SampleBook | undefined = product ? books?.books[product.prdId] : undefined;

  /** The status of any product, so the portfolio counts each event against its own product's status. */
  const statusOf = (prdId: string): ProductStatus => {
    const row = coverage?.coverage.rows.find((entry) => entry.product === prdId);
    if (row?.status === "POSTED" && row.instruments > 0) return "Posted";
    return books?.books[prdId] ? "Sample" : "Design only";
  };

  const statusSummary = STATUS_DEFINITIONS.map((definition) => ({
    value: definition.value,
    products: readable.filter((row) => statusOf(row.prdId) === definition.value).length,
    definitions: definition.means,
  }));

  const status: ProductStatus = product ? statusOf(product.prdId) : "Design only";
  const statusWhy =
    status === "Posted"
      ? `${coverageRow?.instruments.toLocaleString()} instruments and ${coverageRow?.journals.toLocaleString()} journals in the warehouse book`
      : status === "Sample"
        ? `nothing has posted; the sample book carries ${book?.totals.journals ?? 0} journals built from this product's own ${book?.totals.events_used ?? 0} bookable events`
        : "the registry designs the events and nothing has been booked";

  const ruleSet = new Set(registry.postingRules.map((rule) => rule.arcId));
  const viewEvents = events.map((event) => toViewEvent(event, statusOf(event.prdId), ruleSet));
  const bookable = viewEvents.filter((event) => event.bookable).length;
  const globalBookable = globalEvents.filter((event) => Boolean(event.arcId) && ruleSet.has(event.arcId) && event.debitAccount && event.creditAccount).length;

  /**
   * The warehouse's own event count, where it answered. A product with no row in the catalogue is a
   * real zero and stays a zero; a product the warehouse did not answer at all falls back to the
   * snapshot rather than being read as nothing.
   */
  const liveFor = (prdId: string): number | null =>
    live?.byFigure.events === "live" && Object.prototype.hasOwnProperty.call(live.eventsByProduct, prdId)
      ? live.eventsByProduct[prdId]
      : null;
  const liveProductEvents = product ? liveFor(product.prdId) : null;
  const liveGlobalEvents =
    live?.byFigure.events === "live" ? readable.reduce((total, row) => total + (liveFor(row.prdId) ?? 0), 0) : null;

  // Global chip counts, so a chip can say "3 of 12" without the browser reconciling two reads.
  const globalChip = new Map<string, number>();
  for (const event of globalEvents) {
    const add = (key: string) => globalChip.set(key, (globalChip.get(key) ?? 0) + 1);
    add(`source:${(event.primarySystem || "unassigned").trim()}`);
    add(`contract:${(event.taxonomy[0] || "unassigned").trim()}`);
    add(`engine:${(event.arcId || "unassigned").trim()}`);
    add(`ledger:${(event.klass || "unassigned").trim()}`);
    for (const [flag] of CONSUMERS) if (event.consumption[flag]) add(flag);
  }

  const evidenceCounts = { verified: 0, defined: 0, gap: 0 };
  for (const event of viewEvents) evidenceCounts[event.evidence] += 1;

  const stages = registry.stages.map((stage) => ({
    stgId: stage.stgId,
    stage: stage.stage,
    events: viewEvents.filter((event) => event.stageId === stage.stgId).length,
    globalEvents: globalEvents.filter((event) => event.stgId === stage.stgId).length,
  }));

  const usedFim = new Set(events.map((event) => event.fprId).filter(Boolean));
  const globalUsedFim = new Set(globalEvents.map((event) => event.fprId).filter(Boolean));
  const byL1Map = new Map<string, { covered: number; total: number }>();
  for (const line of registry.fim) {
    const l1 = line.taxonomy[0] || "unclassified";
    const bucketRow = byL1Map.get(l1) ?? { covered: 0, total: 0 };
    bucketRow.total += 1;
    if (usedFim.has(line.fprId)) bucketRow.covered += 1;
    byL1Map.set(l1, bucketRow);
  }
  const fimLines = registry.fim
    .filter((line) => usedFim.has(line.fprId))
    .map((line) => ({
      fprId: line.fprId,
      l1: line.taxonomy[0] || "unclassified",
      treatment: line.treatment,
      reference: line.reference,
      events: events.filter((event) => event.fprId === line.fprId).length,
      inUse: true,
    }));

  // Accounts: real journal lines where a book exists, otherwise the events that touch each account.
  const accountsFromBook = Boolean(book && book.journals.length > 0);
  const accountTotals = new Map<string, { name: string; value: number }>();
  if (accountsFromBook && book) {
    for (const journal of book.journals) {
      for (const line of journal.lines) {
        const row = accountTotals.get(line.account) ?? { name: line.account_name, value: 0 };
        row.value += 1;
        accountTotals.set(line.account, row);
      }
    }
  } else {
    for (const event of viewEvents) {
      for (const [account, name] of [
        [event.dr, event.drName],
        [event.cr, event.crName],
      ] as const) {
        if (!account) continue;
        const row = accountTotals.get(account) ?? { name, value: 0 };
        row.value += 1;
        accountTotals.set(account, row);
      }
    }
  }
  const accountRows = [...accountTotals.entries()]
    .map(([account, row]) => ({ account, name: row.name, value: row.value, unit: (accountsFromBook ? "lines" : "events") as "lines" | "events" }))
    .sort((left, right) => right.value - left.value);

  const balanced = book
    ? Math.abs(
        book.journals.reduce((sum, journal) => sum + journal.lines.reduce((inner, line) => inner + line.dr - line.cr, 0), 0),
      ) < 0.5
    : null;

  // Breaks live by tower and reconciliation, not by product. They are reported at portfolio grain and
  // the payload says so rather than pretending otherwise.
  const openBreaks = (activity?.breaks ?? []).filter((row) => row.status !== "cleared");
  const byAge = ["0-30", "31-60", "61-90", "90+"].map((bucketName) => {
    const rows = openBreaks.filter((row) => ageBucket(row.age_days) === bucketName);
    return { bucket: bucketName, count: rows.length, value: rows.reduce((sum, row) => sum + row.difference, 0) };
  });
  const stageOf = new Map<string, string>();
  for (const recon of taxonomy?.reconciliations ?? []) stageOf.set(recon.rec_id, closeStage(recon).stage);
  const byCloseDay = ["BD0", "BD1", "BD2", "BD3", "BD4", "BD5", "BD6", "BD7"].map((stage) => {
    const rows = openBreaks.filter((row) => stageOf.get(row.rec_id) === stage);
    return { stage, count: rows.length, value: rows.reduce((sum, row) => sum + row.difference, 0) };
  });
  const towers = (activity?.towers ?? []).map((tower) => ({
    tower: tower.tower,
    quarters: tower.quarters.map((quarter) => ({
      period: quarter.period,
      breakValue: quarter.break_value,
      compared: quarter.value_compared,
      breakRate: quarter.value_compared > 0 ? Number(((quarter.break_value / quarter.value_compared) * 10000).toFixed(2)) : 0,
    })),
  }));
  const bubble = towers.map((tower) => {
    const compared = tower.quarters.reduce((sum, quarter) => sum + quarter.compared, 0);
    const breaks = tower.quarters.reduce((sum, quarter) => sum + quarter.breakValue, 0);
    return {
      tower: tower.tower,
      compared,
      breaks,
      breakRateBp: compared > 0 ? Number(((breaks / compared) * 10000).toFixed(2)) : 0,
    };
  });

  // Every gate the snapshot carries, grouped by the check family it belongs to. The six families add
  // up to the 67 the architecture snapshot reports, so the progress bar is over real rows.
  const gateGroups = (
    [
      ["Coverage", coverage?.coverage.gates],
      ["Events", coverage?.events.gates],
      ["FX", coverage?.fx.gates],
      ["Close", coverage?.close.gates],
      ["GAAP", coverage?.gaap.gates],
      ["Record to report", coverage?.r2r.gates],
    ] as const
  )
    .filter(([, rows]) => (rows ?? []).length > 0)
    .map(([group, rows]) => {
      const gates = (rows ?? []).map((row) => ({ gate: row.gate, status: row.status, detail: row.detail }));
      return {
        group,
        passed: gates.filter((row) => row.status === "PASS").length,
        failed: gates.filter((row) => row.status !== "PASS").length,
        gates,
      };
    });
  const enumerated = gateGroups.reduce((sum, group) => sum + group.gates.length, 0);
  const declared = referenceArchitecture()?.totals?.gates ?? enumerated;
  const gates = {
    passed: gateGroups.reduce((sum, group) => sum + group.passed, 0),
    failed: gateGroups.reduce((sum, group) => sum + group.failed, 0),
    enumerated,
    total: declared,
    groups: gateGroups,
    note:
      enumerated === 0
        ? "No gate detail is present in this snapshot."
        : enumerated === declared
          ? `every one of the ${declared} control gates in this snapshot carries a pass or fail`
          : `${enumerated} of the ${declared} control gates carry a pass or fail in this snapshot; the rest are a count only and their status is not invented here`,
  };

  const queueItems = workflowQueue();
  const queueStateMap = new Map<string, { count: number; exposure: number }>();
  const queueAgeMap = new Map<string, { count: number; exposure: number }>();
  const queueRoleMap = new Map<string, { count: number; exposure: number }>();
  for (const item of queueItems) {
    for (const [map, key] of [
      [queueStateMap, item.state],
      [queueAgeMap, ageBucket(item.age_days)],
      [queueRoleMap, item.routed_to],
    ] as const) {
      const row = map.get(key) ?? { count: 0, exposure: 0 };
      row.count += 1;
      row.exposure += item.amount;
      map.set(key, row);
    }
  }

  const calendar = taxonomy
    ? {
        rule: "Reconciliations are placed by category and frequency, variances by the audience that reads them.",
        stages: ["BD0", "BD1", "BD2", "BD3", "BD4", "BD5", "BD6", "BD7"].map((stage) => {
          const recons = (taxonomy.reconciliations ?? []).filter((row) => closeStage(row).stage === stage);
          const varianceRows = (taxonomy.variances ?? []).filter((row) => varianceStage(row).stage === stage);
          return {
            stage,
            day: `Business day ${stage.replace("BD", "")}`,
            reconciliations: recons.length,
            variances: varianceRows.length,
            p1: recons.filter((row) => row.priority === "P1").length,
          };
        }),
        configured: false,
      }
    : null;

  const missing: string[] = [];
  if (!all) missing.push("Breaks, the close calendar and the work queue are held by tower and reconciliation, not by product: those charts show the portfolio and say so.");
  if (!accountsFromBook && !all) missing.push(`${product?.prdId} has no line-level journal in this snapshot, so the account chart counts the events that touch each account rather than journal lines.`);
  if (all) missing.push("The account chart is not drawn for the portfolio: summing account lines across 26 products would show one bar per account and say nothing about any of them.");
  if (gates.enumerated < gates.total) {
    missing.push(
      `${gates.total - gates.enumerated} of the ${gates.total} control gates have no per-gate detail in this snapshot; only ${gates.enumerated} carry a pass or fail.`,
    );
  }
  if (bookable !== events.length) missing.push(`${events.length - bookable} of the ${events.length} catalogued events cannot be booked: no posting rule or no account pair. They are counted in the catalogue and excluded from the bookable count.`);
  if (withheldProducts > 0) missing.push(`${withheldProducts} product(s) are outside the scope of the ${scope.label} and are not counted anywhere in this payload.`);
  if (!coverage) missing.push("The finance snapshot is not loaded, so status, gates and the book cannot be read.");

  const layers = buildLayers(registry, events, globalChip);
  const consumers = CONSUMERS.map(([flag, label]) => ({
    key: flag,
    label,
    events: events.filter((event) => event.consumption[flag]).length,
    globalEvents: globalEvents.filter((event) => event.consumption[flag]).length,
  }));

  return {
    scope: { kind: all ? "all" : "product", actor: scope.actor, role: scope.label, lobs: scope.lobs, withheldProducts },
    product: product
      ? { prdId: product.prdId, group: product.productGroup, lob: product.lineOfBusiness, label: `${product.prdId} · ${product.productGroup}` }
      : null,
    status: all
      ? null
      : {
          value: status,
          why: statusWhy,
          definitions: STATUS_DEFINITIONS,
          bookable,
          catalogued: events.length,
          bookableNote:
            bookable === events.length
              ? null
              : `${events.length - bookable} catalogued event(s) have no rule or no account pair, so they are designed and not bookable`,
        },
    statusSummary,
    products: readable.map((row) => ({
      prdId: row.prdId,
      group: row.productGroup,
      lob: row.lineOfBusiness,
      events: row.events,
      status: statusOf(row.prdId),
    })),
    counts: {
      // The warehouse wins where it answered: the catalogue's own product split, counted in SQL.
      // Everything it did not answer stays on the committed snapshot, and byFigure says which.
      events: {
        product: liveProductEvents ?? events.length,
        global: liveGlobalEvents ?? globalEvents.length,
      },
      bookable: { product: bookable, global: globalBookable },
      stages: { product: stages.filter((stage) => stage.events > 0).length, global: registry.stages.filter((stage) => globalEvents.some((event) => event.stgId === stage.stgId)).length },
      products: { product: product ? 1 : readable.length, global: registry.products.length },
      accounts: { product: accountRows.length, global: new Set(globalEvents.flatMap((event) => [event.debitAccount, event.creditAccount].filter(Boolean))).size },
      fimLines: { product: usedFim.size, global: globalUsedFim.size },
      journals: {
        product: book?.totals.journals ?? coverageRow?.journals ?? 0,
        global: live?.journals ?? coverage?.coverage.journal_pairs ?? 0,
      },
    },
    stages,
    events: viewEvents,
    layers,
    evidence: { ...evidenceCounts, total: viewEvents.length },
    consumers,
    fim: {
      byL1: [...byL1Map.entries()].map(([l1, row]) => ({ l1, covered: row.covered, uncovered: row.total - row.covered, total: row.total })).sort((left, right) => right.total - left.total),
      lines: fimLines,
      counts: { total: registry.fim.length, inUse: usedFim.size, globalTotal: registry.fim.length, globalInUse: globalUsedFim.size },
    },
    accounts: {
      from: accountsFromBook ? "journal lines" : "event accounts",
      note: accountsFromBook
        ? "counted from the journal lines in this product's book"
        : all
          ? "the portfolio has no single book, so there is no account chart to draw"
          : "this product has no line-level journal in the snapshot: each account shows the number of events that touch it, not journal lines",
      rows: accountRows,
      synthetic: Boolean(book?.synthetic),
    },
    book: book
      ? {
          origin: "sample",
          journals: book.totals.journals,
          lines: book.totals.lines,
          balanced,
          note: book.note,
        }
      : coverageRow
        ? {
            origin: coverageRow.status === "POSTED" ? "posted" : "none",
            journals: coverageRow.journals,
            lines: 0,
            balanced: null,
            note: coverageRow.note,
          }
        : null,
    dashboards: {
      breaks: {
        grain: "portfolio, by tower and reconciliation",
        byAge,
        byCloseDay,
        towers,
        bubble,
        openValue: openBreaks.reduce((sum, row) => sum + row.difference, 0),
        openCount: openBreaks.length,
      },
      gates,
      calendar,
      queue: {
        rule: routingRule(),
        total: queueItems.length,
        byState: [...queueStateMap.entries()].map(([state, row]) => ({ state, ...row })).sort((left, right) => right.count - left.count),
        byAge: [...queueAgeMap.entries()].map(([bucket, row]) => ({ bucket, ...row })),
        byRoutedTo: [...queueRoleMap.entries()].map(([role, row]) => ({ role, ...row })).sort((left, right) => right.count - left.count),
        items: queueItems.slice(0, 40).map((item) => ({
          id: item.id,
          object: item.object,
          amount: item.amount,
          ageDays: item.age_days,
          state: item.state,
          routedTo: item.routed_to,
          reason: item.routing_reason,
          classification: item.classification,
        })),
        grain: "portfolio, routed by size and age",
      },
    },
    coverage: coverageRow
      ? {
          instruments: coverageRow.instruments,
          journals: coverageRow.journals,
          accounts: coverageRow.accounts,
          fimLines: coverageRow.fim_lines,
          status: coverageRow.status,
          note: coverageRow.note,
          sources: coverageRow.sources,
        }
      : null,
    provenance: {
      snapshot: coverage?.generated ?? "not read",
      source: live ? `Databricks ${live.catalog}` : coverage?.source ?? "snapshot",
      liveError: live?.error ?? coverage?.live_error ?? null,
      live: live
        ? {
            readAt: live.readAt,
            catalog: live.catalog,
            error: live.error,
            byFigure: live.byFigure,
            statements: live.statements,
          }
        : null,
      outsideFim: coverage?.lineage?.journals_outside_lineage ?? 0,
    },
    missing,
    sources: [
      { file: "server/knowledge/gsib/25_Event_Catalogue.csv", what: "events, accounting events, class, accounts, consumers, FIM levels" },
      { file: "server/knowledge/gsib/24_Lifecycle_Stages.csv", what: "the ten lifecycle stages" },
      { file: "server/knowledge/gsib/30_Finance_Taxonomy_L1_L6.csv", what: "FIM lines and their L1 to L6 taxonomy" },
      { file: "server/knowledge/finance/finance.json", what: "posted coverage, journals and accounts per product, and the control gates" },
      { file: "server/knowledge/gsib/product_books.json", what: "the sample books, and the journal lines the account chart counts" },
      { file: "server/knowledge/taxonomy/process_activity.json", what: "breaks, ageing and the quarter series by tower" },
      { file: "server/knowledge/taxonomy/recon_variance.json", what: "reconciliations, the close-day placement rule and the variance inventory" },
    ],
    generated: new Date().toISOString(),
  };
}

export const productViewRouter = () => {
  const router = express.Router();
  // Every figure on the screen now comes from the warehouse. The snapshot builder below is kept for
  // the daily-snapshot work, but it is not on this path: a stale figure served as current is worse
  // than an error, and the payload names any figure the warehouse could not answer.
  router.get("/products/:id/view", async (req, res) => {
    try {
      const result = await liveProductView(String(req.params.id), res.locals.actor as string | undefined);
      if ("error" in result) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json(result);
    } catch (failure) {
      res.status(502).json({
        error: `the warehouse read failed: ${(failure as Error).message}`,
        note: "no number is served rather than an older one; try Refresh, or read the Datasets tab for the connection",
      });
    }
  });
  return router;
};
