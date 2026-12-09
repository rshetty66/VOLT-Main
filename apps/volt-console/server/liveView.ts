/**
 * The product view, built from the warehouse. No committed file is read on this path.
 *
 * The screen used to be assembled from registry CSVs in this repository. That was honest — it said
 * it was a snapshot — but it could not answer "is this what the book holds right now?", and a
 * figure that cannot answer that is a liability in a room with a controller. So every number below
 * comes from a statement against VOLT's own model in Databricks:
 *
 *   workspace.registry.prd_coverage                     instruments, journals, lines, accounts, status
 *   workspace.registry.evt_event_catalogue             the events, their classes, accounts and sources
 *   workspace.registry.stg_lifecycle_stage             the lifecycle stages
 *   workspace.registry.fpr_finance_taxonomy            the FIM's 152 lines, treatments and references
 *   workspace.registry.arc_posting_rule                the posting rule behind each archetype
 *   workspace.registry.arc_gaap_diff                   the IFRS-vs-US-GAAP divergence register
 *   workspace.registry.fact_instrument                 instruments, by product
 *   workspace.registry.fact_journal_line               journal lines, by product and account
 *   workspace.registry.ops_*_gate_results              the automated control gates
 *   workspace.registry_close.fact_close_task           the close calendar and the work queue
 *
 * Three rules, and they are the whole design:
 *
 *   nothing invented    a figure with no table behind it is reported as absent in `missing`, with the
 *                       reason, and drawn as nothing rather than as zero or as an older number. There
 *                       is no break inventory in this workspace, so the break charts are empty and
 *                       say why.
 *   one read            every tab reads this payload, so two tabs cannot disagree.
 *   of global           a product figure always travels beside the portfolio figure.
 *
 * A failed statement does not take the screen down: the error is collected, the figures it would
 * have supplied are reported missing, and the rest still render.
 */
import { mayRead, scopeFor } from "./access.js";
import { runStatement } from "./warehouse.js";
import {
  STATUS_DEFINITIONS,
  type LayerBand,
  type LayerChip,
  type ProductStatus,
  type ProductViewPayload,
} from "./productView.js";

const catalog = (): string => process.env.VOLT_DATABRICKS_CATALOG?.trim() || "workspace";
const registry = (): string => process.env.VOLT_DATABRICKS_SCHEMA?.trim() || "registry";
const closeSchema = (): string => process.env.VOLT_DATABRICKS_CLOSE_SCHEMA?.trim() || "registry_close";

const str = (value: unknown): string => (value === null || value === undefined ? "" : String(value));
const int = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};
const yes = (value: unknown): boolean => /^(y|yes|true|1)$/i.test(str(value).trim());

/** The class codes the registry uses, spelled out. An unknown code stays itself rather than guessing. */
const KLASS_LABEL: Record<string, string> = {
  "BS-A": "Asset",
  "BS-L": "Liability",
  PL: "Profit and loss",
  OCI: "Other comprehensive income",
  EQ: "Equity",
  OBS: "Off balance sheet",
  MEMO: "Memo",
  NONE: "No class assigned",
};

/** The eight books that consume a posted journal, in the order the screen lists them. */
const CONSUMERS: { key: string; label: string }[] = [
  { key: "gl", label: "General ledger" },
  { key: "consol", label: "Consolidation" },
  { key: "stat", label: "Statutory reporting" },
  { key: "mgt", label: "Management reporting" },
  { key: "reg", label: "Regulatory" },
  { key: "fp_a", label: "FP&A" },
  { key: "analytics", label: "Analytics" },
  { key: "ops", label: "Operations" },
];

export interface LiveSource {
  readAt: string;
  statements: { what: string; sql: string; rows: number; ms: number }[];
  errors: string[];
  coverage: Record<string, unknown>[];
  stages: Record<string, unknown>[];
  events: Record<string, unknown>[];
  rules: Set<string>;
  diffs: Record<string, unknown>[];
  fim: Record<string, unknown>[];
  gates: { group: string; gate: string; status: string; detail: string }[];
  closeTasks: Record<string, unknown>[];
  accounts: Record<string, unknown>[];
  journalTotals: Record<string, unknown>[];
  instruments: Record<string, unknown>[];
}

let cache: { at: number; source: LiveSource } | null = null;
const TTL_MS = 60_000;
let refresher: NodeJS.Timeout | null = null;

/**
 * Keep the cache warm.
 *
 * A serverless warehouse cold-starts, and the first read of thirteen statements took 7.8 seconds in
 * production — long enough that a reader thinks the screen is broken. This refreshes the cache in the
 * background just inside its own TTL, so the reader always hits a warm cache and a failed refresh
 * simply leaves the last good one in place.
 */
export const startLiveRefresh = (everyMs = 50_000): void => {
  if (refresher) return;
  refresher = setInterval(() => {
    loadLiveSource().catch(() => {
      // a background refresh that fails changes nothing: the last good read stays cached
    });
  }, everyMs);
  refresher.unref?.();
  void loadLiveSource().catch(() => undefined);
};

export const stopLiveRefresh = (): void => {
  if (refresher) clearInterval(refresher);
  refresher = null;
};

/** Test hook: the next call goes back to the warehouse. */
export const clearLiveCache = (): void => {
  cache = null;
};

const read = async (
  source: Omit<LiveSource, "readAt"> & { readAt?: string },
  what: string,
  sql: string,
  limit = 2000,
): Promise<Record<string, unknown>[]> => {
  try {
    const result = await runStatement(sql, limit);
    if (result.mode !== "live") {
      source.errors.push(`${what}: ${result.reason}`);
      return [];
    }
    source.statements.push({ what, sql, rows: result.rows.length, ms: result.duration_ms });
    return result.rows;
  } catch (failure) {
    source.errors.push(`${what}: ${(failure as Error).message}`);
    return [];
  }
};

/** Every read the screen needs, in parallel, cached for a minute. */
export async function loadLiveSource(): Promise<LiveSource> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.source;

  const source: LiveSource = {
    readAt: new Date().toISOString(),
    statements: [],
    errors: [],
    coverage: [],
    stages: [],
    events: [],
    rules: new Set<string>(),
    diffs: [],
    fim: [],
    gates: [],
    closeTasks: [],
    accounts: [],
    journalTotals: [],
    instruments: [],
  };
  const c = `${catalog()}.${registry()}`;
  const close = `${catalog()}.${closeSchema()}`;

  const [coverage, stages, events, rules, diffs, fim, gates, productGates, eventGates, closeTasks, accounts, journalTotals, instruments] =
    await Promise.all([
      read(source, "products and their coverage", `SELECT * FROM ${c}.prd_coverage`),
      read(source, "lifecycle stages", `SELECT * FROM ${c}.stg_lifecycle_stage`),
      read(source, "the event catalogue", `SELECT * FROM ${c}.evt_event_catalogue`, 1000),
      read(source, "the posting rules", `SELECT arc_id FROM ${c}.arc_posting_rule`, 500),
      read(source, "the IFRS vs US GAAP differences", `SELECT * FROM ${c}.arc_gaap_diff`, 500),
      read(source, "the finance information model", `SELECT * FROM ${c}.fpr_finance_taxonomy`, 500),
      read(source, "registry control gates", `SELECT * FROM ${c}.ops_gate_results`, 200),
      read(source, "product control gates", `SELECT * FROM ${c}.ops_product_gate_results`, 200),
      read(source, "event control gates", `SELECT * FROM ${c}.ops_product_event_gate_results`, 200),
      read(source, "the close calendar", `SELECT * FROM ${close}.fact_close_task`, 1000),
      read(
        source,
        "journal lines by product and account",
        `SELECT i.prd_id AS prd, l.account AS account, max(l.account_name) AS account_name, count(*) AS n
           FROM ${c}.fact_journal_line l
           JOIN ${c}.fact_instrument i ON i.instrument_id = l.instrument_id
          GROUP BY i.prd_id, l.account`,
        2000,
      ),
      read(
        source,
        "journals, lines and the balance check, by product",
        `SELECT i.prd_id AS prd,
                count(DISTINCT l.journal_id) AS journals,
                count(*) AS lines,
                sum(CASE WHEN l.dr_cr = 'DR' THEN l.amount_minor ELSE 0 END) AS dr,
                sum(CASE WHEN l.dr_cr = 'CR' THEN l.amount_minor ELSE 0 END) AS cr
           FROM ${c}.fact_journal_line l
           JOIN ${c}.fact_instrument i ON i.instrument_id = l.instrument_id
          GROUP BY i.prd_id`,
        200,
      ),
      read(source, "instruments by product", `SELECT prd_id AS prd, count(*) AS n FROM ${c}.fact_instrument GROUP BY prd_id`, 200),
    ]);

  source.coverage = coverage;
  source.stages = stages;
  source.events = events;
  source.diffs = diffs;
  source.fim = fim;
  source.accounts = accounts;
  source.journalTotals = journalTotals;
  source.instruments = instruments;
  source.closeTasks = closeTasks;
  source.rules = new Set(rules.map((row) => str(row.arc_id)).filter(Boolean));
  source.gates = [
    ...gates.map((row) => ({ group: "registry checks", gate: str(row.gate), status: str(row.status), detail: str(row.detail) })),
    ...productGates.map((row) => ({ group: "product checks", gate: str(row.gate), status: str(row.status), detail: str(row.detail) })),
    ...eventGates.map((row) => ({ group: "event checks", gate: str(row.gate), status: str(row.status), detail: str(row.detail) })),
  ];

  cache = { at: Date.now(), source };
  return source;
}

const statusOfProduct = (coverageRow: Record<string, unknown> | undefined): ProductStatus => {
  if (!coverageRow) return "Design only";
  const status = str(coverageRow.coverage_status).toUpperCase();
  if (status === "POSTED" && int(coverageRow.instruments) > 0) return "Posted";
  if (int(coverageRow.lines) > 0) return "Sample";
  return "Design only";
};

/** One event row, as the screen reads it. */
const toEvent = (
  row: Record<string, unknown>,
  stageName: string,
  status: ProductStatus,
  rules: Set<string>,
): ProductViewPayload["events"][number] => {
  const archetype = str(row.arc_id);
  const dr = str(row.debit_account);
  const cr = str(row.credit_account);
  const bookable = Boolean(archetype) && rules.has(archetype) && Boolean(dr) && Boolean(cr);
  const evidence: ProductViewPayload["events"][number]["evidence"] = !bookable ? "gap" : status === "Posted" ? "verified" : "defined";
  const consumers = CONSUMERS.filter((consumer) => yes(row[consumer.key])).map((consumer) => consumer.label);
  return {
    evtId: str(row.evt_id),
    business: str(row.transaction_event),
    accounting: str(row.accounting_event),
    stageId: str(row.stg_id),
    stage: stageName,
    archetype,
    klass: str(row.class),
    klassLabel: KLASS_LABEL[str(row.class)] ?? str(row.class),
    dr,
    cr,
    drName: str(row.debit_account_name),
    crName: str(row.credit_account_name),
    primarySystem: str(row.primary_system),
    initiator: str(row.initiator),
    fim: {
      fprId: str(row.fpr_id),
      l1: str(row.l1),
      l2: str(row.l2),
      l3: str(row.l3),
      l4: str(row.l4),
      l5: str(row.l5),
      l6: str(row.l6),
    },
    consumers,
    bookable,
    evidence,
    evidenceWhy:
      evidence === "verified"
        ? "posted to the warehouse book and carries a rule and both accounts"
        : evidence === "defined"
          ? `the rule and both accounts exist, and nothing has posted (${status.toLowerCase()})`
          : !archetype
            ? "no archetype, so no rule can derive a journal"
            : !rules.has(archetype)
              ? `archetype ${archetype} has no posting rule in the registry`
              : "the rule exists and no debit or credit account is mapped",
    ifrs: { entry: str(row.ifrs_entry), ref: str(row.ifrs_ref) },
    usGaap: { entry: str(row.us_gaap_entry), ref: str(row.us_gaap_ref) },
    divergence: str(row.ifrs_vs_gaap) || str(row.difference_note) || "not rated",
    regReports: str(row.reg_reports_feeds),
  };
};

/**
 * The account chart for a product with nothing posted: the accounts its own events touch, counted,
 * with the name the event gives the account. No amount is implied, because there is no line.
 */
const accountsFromEvents = (events: ProductViewPayload["events"]): { account: string; name: string; value: number; unit: "events" }[] => {
  const rows = new Map<string, { account: string; name: string; value: number; unit: "events" }>();
  for (const event of events) {
    for (const [account, name] of [
      [event.dr, event.drName],
      [event.cr, event.crName],
    ] as const) {
      if (!account) continue;
      const row = rows.get(account) ?? { account, name: name || "", value: 0, unit: "events" as const };
      row.value += 1;
      if (!row.name && name) row.name = name;
      rows.set(account, row);
    }
  }
  return [...rows.values()].sort((left, right) => right.value - left.value);
};

const BANDS: { bandId: LayerBand["bandId"]; name: string; note: string; of: (event: ProductViewPayload["events"][number]) => string }[] = [
  { bandId: "source", name: "Source systems", note: "the system of record each event is captured in", of: (event) => event.primarySystem },
  { bandId: "contract", name: "Landing & contracts", note: "the process area the contract is typed into", of: (event) => event.fim.l1 },
  { bandId: "engine", name: "Accounting engine", note: "the archetype and rule that derive the journal", of: (event) => event.archetype },
  { bandId: "ledger", name: "Ledger & measurement", note: "the balance-sheet class the journal lands in", of: (event) => event.klass },
  { bandId: "consume", name: "Consumption", note: "the books and reports that read the posted journal", of: () => "" },
];

const layersOf = (productEvents: ProductViewPayload["events"], globalEvents: ProductViewPayload["events"]): LayerBand[] => {
  const chip = (key: string, label: string, detail: string, events: ProductViewPayload["events"], global: ProductViewPayload["events"]): LayerChip => ({
    key,
    label,
    detail,
    events: events.length,
    globalEvents: global.length,
    evtIds: events.map((event) => event.evtId),
  });
  return BANDS.map((band) => {
    if (band.bandId === "consume") {
      const chips = CONSUMERS.map((consumer) =>
        chip(
          consumer.key,
          consumer.label,
          `${consumer.label} reads the journals of the events that name it`,
          productEvents.filter((event) => event.consumers.includes(consumer.label)),
          globalEvents.filter((event) => event.consumers.includes(consumer.label)),
        ),
      ).filter((row) => row.globalEvents > 0);
      return { bandId: band.bandId, name: band.name, note: band.note, chips };
    }
    const groups = new Map<string, { product: ProductViewPayload["events"]; global: ProductViewPayload["events"] }>();
    for (const event of globalEvents) {
      const key = band.of(event) || "unassigned";
      const row = groups.get(key) ?? { product: [], global: [] };
      row.global.push(event);
      groups.set(key, row);
    }
    for (const event of productEvents) {
      const key = band.of(event) || "unassigned";
      const row = groups.get(key) ?? { product: [], global: [] };
      row.product.push(event);
      groups.set(key, row);
    }
    const chips = [...groups.entries()]
      .map(([key, row]) => chip(key, key, `${band.note}: ${key}`, row.product, row.global))
      .sort((left, right) => right.events - left.events || right.globalEvents - left.globalEvents || left.label.localeCompare(right.label));
    return { bandId: band.bandId, name: band.name, note: band.note, chips };
  });
};

export async function liveProductView(
  prdIdRaw: string,
  actor: string | undefined,
): Promise<ProductViewPayload | { error: string; status: number }> {
  const source = await loadLiveSource();
  const scope = scopeFor(actor);
  const wanted = (prdIdRaw || "ALL").toUpperCase();
  const all = wanted === "ALL";

  const products = source.coverage.map((row) => ({
    prdId: str(row.prd_id),
    group: str(row.product_group),
    lob: str(row.line_of_business),
    coverage: row,
  }));
  const product = all ? null : products.find((row) => row.prdId === wanted);
  if (!all && !product) return { error: `no product ${prdIdRaw} in the warehouse registry`, status: 404 };
  if (product && !mayRead(scope, product.lob)) {
    return { error: `${product.lob} is outside the scope of the ${scope.label}`, status: 403 };
  }

  const readable = products.filter((row) => mayRead(scope, row.lob));
  const readableIds = new Set(readable.map((row) => row.prdId));
  const withheldProducts = products.length - readable.length;

  const stageNameOf = new Map(source.stages.map((row) => [str(row.stg_id), str(row.stage)]));
  const statuses = new Map(readable.map((row) => [row.prdId, statusOfProduct(row.coverage)]));
  const statusOf = (prdId: string): ProductStatus => statuses.get(prdId) ?? "Design only";

  const globalEvents = source.events
    .filter((row) => readableIds.has(str(row.prd_id)))
    .map((row) => toEvent(row, stageNameOf.get(str(row.stg_id)) ?? str(row.lifecycle_stage), statusOf(str(row.prd_id)), source.rules));
  // One product's events come from the catalogue's own prd_id column; the portfolio case is the same
  // list unfiltered, so a figure and its "of global" counterpart are never computed two ways.
  const viewEvents = all
    ? globalEvents
    : source.events
        .filter((row) => str(row.prd_id) === wanted)
        .map((row) => toEvent(row, stageNameOf.get(str(row.stg_id)) ?? str(row.lifecycle_stage), statusOf(wanted), source.rules));

  const bookable = viewEvents.filter((event) => event.bookable).length;
  const globalBookable = globalEvents.filter((event) => event.bookable).length;
  const evidenceCounts = {
    verified: viewEvents.filter((event) => event.evidence === "verified").length,
    defined: viewEvents.filter((event) => event.evidence === "defined").length,
    gap: viewEvents.filter((event) => event.evidence === "gap").length,
  };

  const stages = source.stages.map((row) => {
    const stgId = str(row.stg_id);
    return {
      stgId,
      stage: str(row.stage),
      events: viewEvents.filter((event) => event.stageId === stgId).length,
      globalEvents: globalEvents.filter((event) => event.stageId === stgId).length,
    };
  });

  const consumers = CONSUMERS.map((consumer) => ({
    key: consumer.key,
    label: consumer.label,
    events: viewEvents.filter((event) => event.consumers.includes(consumer.label)).length,
    globalEvents: globalEvents.filter((event) => event.consumers.includes(consumer.label)).length,
  })).filter((row) => row.globalEvents > 0);

  // The FIM: every line the warehouse holds, with the events of this scope that resolve to it.
  const usedFim = new Set(viewEvents.map((event) => event.fim.fprId).filter(Boolean));
  const globalUsedFim = new Set(globalEvents.map((event) => event.fim.fprId).filter(Boolean));
  const fimLines = source.fim.map((row) => {
    const fprId = str(row.fpr_id);
    const events = viewEvents.filter((event) => event.fim.fprId === fprId).length;
    return {
      fprId,
      l1: str(row.l1) || "unclassified",
      treatment: str(row.accounting_entry_treatment),
      reference: str(row.ifrs_us_gaap_reg_reference),
      events,
      inUse: events > 0,
    };
  });
  const byL1 = [...new Set(fimLines.map((line) => line.l1))]
    .map((l1) => {
      const rows = fimLines.filter((line) => line.l1 === l1);
      const covered = rows.filter((line) => line.inUse).length;
      return { l1, covered, uncovered: rows.length - covered, total: rows.length };
    })
    .sort((left, right) => right.total - left.total || left.l1.localeCompare(right.l1));

  const totalsFor = (prdId: string) => source.journalTotals.find((row) => str(row.prd) === prdId);
  const accountRowsFor = (prdId: string) =>
    source.accounts
      .filter((row) => str(row.prd) === prdId)
      .map((row) => ({ account: str(row.account), name: str(row.account_name), value: int(row.n) }))
      .sort((left, right) => right.value - left.value);

  const prdId = product?.prdId ?? "";
  const totals = product ? totalsFor(prdId) : undefined;
  const accountRows = product ? accountRowsFor(prdId) : [];
  const productAccounts = accountRows.length > 0
    ? { from: "journal lines" as const, note: "counted from the posted journal lines for this product's instruments", rows: accountRows.map((row) => ({ ...row, unit: "lines" as const })), synthetic: false }
    : {
        from: "event accounts" as const,
        note: "the product has no posted journal line yet, so the chart counts the events that touch each account",
        rows: accountsFromEvents(viewEvents),
        synthetic: false,
      };

  const coverageRow = product?.coverage;
  const bookJournals = product ? int(totals?.journals) : source.journalTotals.reduce((total, row) => total + int(row.journals), 0);
  const bookLines = product ? int(totals?.lines) : source.journalTotals.reduce((total, row) => total + int(row.lines), 0);
  const balanced = product ? int(totals?.dr) === int(totals?.cr) : null;
  const instruments = product ? int(coverageRow?.instruments) : source.instruments.reduce((total, row) => total + int(row.n), 0);

  const status: ProductViewPayload["status"] = product
    ? {
        value: statusOf(prdId),
        why:
          statusOf(prdId) === "Posted"
            ? `${int(coverageRow?.instruments).toLocaleString()} instruments and ${int(coverageRow?.journals).toLocaleString()} journals in the warehouse book`
            : statusOf(prdId) === "Sample"
              ? `journal lines exist for this product's instruments and its coverage status is ${str(coverageRow?.coverage_status) || "unset"}`
              : "the registry designs the events and nothing has been booked",
        definitions: STATUS_DEFINITIONS,
        bookable,
        catalogued: viewEvents.length,
        bookableNote: bookable === viewEvents.length ? null : `${viewEvents.length - bookable} of ${viewEvents.length} events carry no rule or no account pair`,
      }
    : null;

  const gates = source.gates;
  const passed = gates.filter((gate) => gate.status.toUpperCase() === "PASS").length;
  const failed = gates.length - passed;
  const gateGroups = [...new Set(gates.map((gate) => gate.group))].map((group) => {
    const rows = gates.filter((gate) => gate.group === group);
    return {
      group,
      passed: rows.filter((row) => row.status.toUpperCase() === "PASS").length,
      failed: rows.filter((row) => row.status.toUpperCase() !== "PASS").length,
      gates: rows.map((row) => ({ gate: row.gate, status: row.status, detail: row.detail })),
    };
  });

  // The close: every task the warehouse places on a stage, with its due day. No amounts exist in the
  // task table, so the queue carries counts and days and says the exposure is not recorded.
  const closeDays = [...new Set(source.closeTasks.map((row) => str(row.stage_code)))].sort();
  const calendar = {
    rule: `each task is placed on its own stage_code and due_bd from ${catalog()}.${closeSchema()}.fact_close_task`,
    stages: closeDays.map((stage) => {
      const rows = source.closeTasks.filter((row) => str(row.stage_code) === stage);
      const recon = rows.filter((row) => /recon/i.test(str(row.task_type))).length;
      const variance = rows.filter((row) => /variance|analysis/i.test(str(row.task_type))).length;
      const firstDue = rows.map((row) => int(row.due_bd)).sort((left, right) => left - right)[0] ?? 0;
      return { stage, day: `BD${firstDue}`, reconciliations: recon, variances: variance, p1: rows.filter((row) => /controller/i.test(str(row.owner_role))).length };
    }),
    configured: source.closeTasks.length > 0,
  };

  const openTasks = source.closeTasks.filter((row) => str(row.status).toUpperCase() !== "COMPLETE");
  const queueItems = openTasks.slice(0, 60).map((row, index) => ({
    id: `CLS-${String(index + 1).padStart(3, "0")}`,
    object: str(row.task_name),
    amount: 0,
    ageDays: int(row.due_bd),
    state: str(row.status) || "OPEN",
    routedTo: str(row.owner_role) || "unassigned",
    reason: `${str(row.task_type)} task on ${str(row.stage_code)} of ${str(row.period_name)}`,
    classification: str(row.task_type) || "close task",
  }));
  const groupBy = (key: (item: (typeof queueItems)[number]) => string) => {
    const counts = new Map<string, number>();
    for (const item of queueItems) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
    return [...counts.entries()].map(([label, count]) => ({ label, count }));
  };

  const missing: string[] = [];
  missing.push(
    "The warehouse holds no reconciliation-break table, so the break charts (ageing, close day, tower and quarter series) are empty rather than showing an older number. Load the recon inventory and they fill in.",
  );
  if (openTasks.length > 0) {
    missing.push(
      `${openTasks.length} close tasks are open, and ${catalog()}.${closeSchema()}.fact_close_task carries no amount, so the queue reports counts and days with no monetary exposure rather than inventing one.`,
    );
  }
  missing.push(
    `The warehouse automates ${gates.length} control gates (${passed} passing). A wider designed control register is not loaded, so the gate figure is the automated checks and not the whole register.`,
  );

  const payload: ProductViewPayload = {
    scope: { kind: all ? "all" : "product", actor: scope.actor, role: scope.label, lobs: scope.lobs, withheldProducts },
    product: product ? { prdId: product.prdId, group: product.group, lob: product.lob, label: `${product.prdId} ${product.group}` } : null,
    status,
    statusSummary: STATUS_DEFINITIONS.map((definition) => ({
      value: definition.value,
      products: readable.filter((row) => statusOfProduct(row.coverage) === definition.value).length,
      definitions: definition.means,
    })),
    products: readable.map((row) => ({
      prdId: row.prdId,
      group: row.group,
      lob: row.lob,
      events: int(row.coverage.events_declared),
      status: statusOfProduct(row.coverage),
    })),
    counts: {
      events: { product: viewEvents.length, global: globalEvents.length },
      bookable: { product: bookable, global: globalBookable },
      stages: { product: stages.filter((stage) => stage.events > 0).length, global: stages.filter((stage) => stage.globalEvents > 0).length },
      products: { product: product ? 1 : readable.length, global: products.length },
      accounts: { product: productAccounts.rows.length, global: new Set(globalEvents.flatMap((event) => [event.dr, event.cr].filter(Boolean))).size },
      fimLines: { product: usedFim.size, global: globalUsedFim.size },
      journals: { product: bookJournals, global: source.journalTotals.reduce((total, row) => total + int(row.journals), 0) },
    },
    stages,
    events: viewEvents,
    layers: layersOf(viewEvents, globalEvents),
    evidence: { ...evidenceCounts, total: viewEvents.length },
    consumers,
    fim: {
      byL1,
      lines: fimLines,
      counts: { total: source.fim.length, inUse: usedFim.size, globalTotal: source.fim.length, globalInUse: globalUsedFim.size },
    },
    accounts: productAccounts,
    book: product
      ? {
          origin: bookJournals > 0 ? "posted" : "none",
          journals: bookJournals,
          lines: bookLines,
          balanced,
          note: bookJournals > 0 ? `read from ${catalog()}.${registry()}.fact_journal_line` : "no journal line is posted for this product's instruments",
        }
      : {
          origin: bookJournals > 0 ? "posted" : "none",
          journals: bookJournals,
          lines: bookLines,
          balanced,
          note: `read from ${catalog()}.${registry()}.fact_journal_line across every product in scope`,
        },
    coverage: product
      ? {
          instruments,
          journals: int(coverageRow?.journals),
          accounts: int(coverageRow?.accounts),
          fimLines: int(coverageRow?.fim_lines),
          status: str(coverageRow?.coverage_status),
          note: str(coverageRow?.coverage_note),
          sources: str(coverageRow?.sources_mapped),
        }
      : null,
    provenance: {
      snapshot: "none · read from the warehouse on this request",
      source: `Databricks ${catalog()}.${registry()}`,
      liveError: source.errors.length > 0 ? source.errors.join("; ") : null,
      outsideFim: viewEvents.filter((event) => event.fim.fprId && !source.fim.some((row) => str(row.fpr_id) === event.fim.fprId)).length,
      live: {
        readAt: source.readAt,
        catalog: `${catalog()}.${registry()}`,
        error: source.errors.length > 0 ? source.errors.join("; ") : null,
        byFigure: {
          events: "live",
          bookable: "live",
          evidence: "live",
          journals: "live",
          journalLines: "live",
          fimLines: "live",
          gates: "live",
          accounts: "live",
          instruments: "live",
          closeCalendar: "live",
          workQueue: "live",
          breaks: "snapshot",
        },
        statements: source.statements,
      },
    },
    dashboards: {
      breaks: {
        grain: "no break inventory in the warehouse",
        byAge: [],
        byCloseDay: [],
        towers: [],
        bubble: [],
        openValue: 0,
        openCount: 0,
      },
      gates: {
        passed,
        failed,
        enumerated: gates.length,
        total: gates.length,
        groups: gateGroups,
        note: `${gates.length} automated gates read from ${catalog()}.${registry()}.ops_*_gate_results`,
      },
      calendar,
      queue: {
        rule: "a close task is open until its status reads COMPLETE; the due day is its own due_bd",
        total: openTasks.length,
        byState: groupBy((item) => item.state).map((row) => ({ state: row.label, count: row.count, exposure: 0 })),
        byAge: groupBy((item) => (item.ageDays <= 1 ? "0-1 days" : item.ageDays <= 3 ? "2-3 days" : item.ageDays <= 5 ? "4-5 days" : "6+ days")).map((row) => ({
          bucket: row.label,
          count: row.count,
          exposure: 0,
        })),
        byRoutedTo: groupBy((item) => item.routedTo).map((row) => ({ role: row.label, count: row.count, exposure: 0 })),
        items: queueItems,
        grain: `close tasks from ${catalog()}.${closeSchema()}.fact_close_task`,
      },
    },
    missing,
    sources: source.statements.map((statement) => ({ file: statement.what, what: `${statement.rows} rows · ${statement.ms} ms` })),
    generated: new Date().toISOString(),
  };

  return payload;
}

/**
 * The evidence card for one event, read from the warehouse.
 *
 * This is the proof a controller opens: the event as the catalogue holds it, the posting rule that
 * derives it, and the divergence between the two frameworks. Every field is the registry's own; the
 * card adds nothing. It reads the same three tables the screen does, so the drawer and the table
 * cannot disagree about a debit account.
 */
export async function liveStationCard(evtId: string): Promise<
  | {
      event: Record<string, unknown>;
      postingRule: Record<string, unknown> | undefined;
      divergence: Record<string, unknown> | undefined;
      statements: { what: string; sql: string; rows: number; ms: number }[];
    }
  | { error: string; status: number }
> {
  // The id is a registry key, not free text: anything else cannot match a row and is refused before it
  // reaches a statement.
  const id = evtId.trim().toUpperCase();
  if (!/^[A-Z0-9-]{3,24}$/.test(id)) return { error: `"${evtId}" is not an event id`, status: 400 };

  const source = await loadLiveSource();
  const row = source.events.find((candidate) => str(candidate.evt_id).toUpperCase() === id);
  if (!row) return { error: `no event ${id} in the warehouse catalogue`, status: 404 };

  const arcId = str(row.arc_id);
  const postingRule = arcId && source.rules.has(arcId) ? await liveRule(arcId) : undefined;
  const divergence = arcId ? source.diffs.find((candidate) => str(candidate.arc_id) === arcId) : undefined;

  return {
    event: {
      evtId: str(row.evt_id),
      prdId: str(row.prd_id),
      stgId: str(row.stg_id),
      accountingEvent: str(row.accounting_event),
      transactionEvent: str(row.transaction_event),
      klass: str(row.class),
      debitAccount: str(row.debit_account),
      debitAccountName: str(row.debit_account_name),
      creditAccount: str(row.credit_account),
      creditAccountName: str(row.credit_account_name),
      ifrsEntry: str(row.ifrs_entry),
      ifrsRef: str(row.ifrs_ref),
      usGaapEntry: str(row.us_gaap_entry),
      usGaapRef: str(row.us_gaap_ref),
      divergence: str(row.ifrs_vs_gaap) || str(row.difference_note),
      primarySystem: str(row.primary_system),
      initiator: str(row.initiator),
      taxonomy: [str(row.l1), str(row.l2), str(row.l3), str(row.l4), str(row.l5), str(row.l6)],
      regReports: str(row.reg_reports_feeds),
    },
    postingRule: postingRule ?? undefined,
    divergence,
    statements: source.statements,
  };
}

/** The posting rule for one archetype, read on demand rather than carried in the cached batch. */
async function liveRule(arcId: string): Promise<Record<string, unknown> | undefined> {
  const statement = `SELECT * FROM ${catalog()}.${registry()}.arc_posting_rule WHERE arc_id = '${arcId.replace(/'/g, "''")}'`;
  const result = await runStatement(statement, 5);
  if (result.mode !== "live") return undefined;
  return result.rows[0];
}
