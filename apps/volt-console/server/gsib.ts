/**
 * The GSIB master registry: the product-lifecycle accounting reference that backs the lifecycle
 * explorer. Loaded from the per-sheet CSVs exported from the master workbook (server/knowledge/gsib),
 * validated against the key registry's formats and foreign keys at load, and served read-only.
 *
 * Sheets that matter here: product master (26), lifecycle stages (10), event catalogue (394, the
 * spine: dual-GAAP entries, 9-dim COA strings, downstream consumption flags, vendor handoffs),
 * accounting archetypes (75) and posting rules (75, the Dr/Cr accounts), IFRS vs US GAAP diffs (49),
 * transient movements (43), inter-product/LOB (49), FP&A drivers (84) and the finance information
 * model (FIM, 152 L1-L6 taxonomy nodes with treatments, references and key controls).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "knowledge/gsib");

/** One CSV as a header + row grid: quoted fields, escaped quotes and CRLF handled; BOM dropped. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const pushField = () => ((row.push(field)), (field = ""));
  const pushRow = () => {
    pushField();
    if (row.length > 1 || row[0] !== "") rows.push(row);
    row = [];
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') ((field += '"'), i++);
        else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") pushField();
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      pushRow();
    } else field += ch;
  }
  if (field !== "" || row.length) pushRow();
  return rows;
}

/** The directory the next load reads from; tests point it at a fixture. */
let activeDir = DATA_DIR;

function sheet(name: string): { header: string[]; rows: string[][] } {
  const file = path.join(activeDir, name);
  if (!fs.existsSync(file)) throw new Error(`GSIB registry sheet missing: ${name}`);
  const grid = parseCsv(fs.readFileSync(file, "utf8"));
  if (grid.length < 2) throw new Error(`GSIB registry sheet empty: ${name}`);
  return { header: grid[0], rows: grid.slice(1) };
}

function records(name: string): Record<string, string>[] {
  const { header, rows } = sheet(name);
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""])));
}

const col = (r: Record<string, string>, key: string): string => (r[key] ?? "").trim();
const yes = (v: string): boolean => v.trim().toUpperCase() === "Y";

export interface GsibProduct {
  prdId: string;
  productCode: string;
  lobId: string;
  lineOfBusiness: string;
  productGroup: string;
  defaultBu: string;
  events: number;
  temenos: string;
  sap: string;
  tsys: string;
  murex: string;
}

export interface GsibStage {
  stgId: string;
  stage: string;
  events: number;
}

export interface GsibEvent {
  evtId: string;
  prdId: string;
  lobId: string;
  stgId: string;
  arcId: string;
  fprId: string;
  l3Id: string;
  lineOfBusiness: string;
  product: string;
  transactionEvent: string;
  lifecycleStage: string;
  initiator: string;
  accountingEvent: string;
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
}

export interface GsibArchetype {
  arcId: string;
  fprId: string;
  accountingEvent: string;
  klass: string;
  ifrsEntry: string;
  usGaapEntry: string;
  ifrsRef: string;
  usGaapRef: string;
  difference: string;
}

export interface GsibPostingRule {
  arcId: string;
  fprId: string;
  accountingEvent: string;
  klass: string;
  debitAccount: string;
  debitAccountName: string;
  creditAccount: string;
  creditAccountName: string;
  ifrsTreatment: string;
  usGaapTreatment: string;
  postingNote: string;
}

export interface GsibDiff {
  arcId: string;
  accountingEvent: string;
  difference: string;
  severity: string;
  ifrsEntry: string;
  usGaapEntry: string;
}

export interface GsibMovement {
  id: string;
  fprId: string;
  l3Id: string;
  event: string;
  from: string;
  to: string;
  accountingTreatment: string;
  ifrsRef: string;
  usGaapRef: string;
  control: string;
}

export interface GsibDriver {
  drvId: string;
  prdId: string;
  productGroup: string;
  driver: string;
  formula: string;
  plBsLine: string;
  sourceArcIds: string[];
  frequency: string;
}

/** One finance information model node: a finance process mapped L1-L6 with its accounting treatment. */
export interface GsibFim {
  fprId: string;
  l3Id: string;
  taxonomy: [string, string, string, string, string, string];
  arcId: string;
  treatment: string;
  reference: string;
  consumption: { gl: boolean; consol: boolean; stat: boolean; mgt: boolean; reg: boolean; fpa: boolean; analytics: boolean; ops: boolean };
  keyControl: string;
}

export interface GsibRegistry {
  products: readonly GsibProduct[];
  stages: readonly GsibStage[];
  events: readonly GsibEvent[];
  archetypes: readonly GsibArchetype[];
  postingRules: readonly GsibPostingRule[];
  diffs: readonly GsibDiff[];
  transients: readonly GsibMovement[];
  interProduct: readonly GsibMovement[];
  drivers: readonly GsibDriver[];
  fim: readonly GsibFim[];
  warnings: readonly string[];
}

let cached: GsibRegistry | undefined;

/** Loads and validates the registry once per process (a custom dir is loaded fresh for tests). */
export function loadGsibRegistry(dir?: string): GsibRegistry {
  if (!dir) {
    if (!cached) cached = loadValidated();
    return cached;
  }
  const restore = activeDir;
  activeDir = dir;
  try {
    return loadValidated();
  } finally {
    activeDir = restore;
  }
}

function loadValidated(): GsibRegistry {
  const warnings: string[] = [];

  const productRows: GsibProduct[] = records("23_Product_Master.csv").map((r) => ({
    prdId: col(r, "PRD_ID"),
    productCode: col(r, "Product Code"),
    lobId: col(r, "LOB_ID"),
    lineOfBusiness: col(r, "Line of Business"),
    productGroup: col(r, "Product Group"),
    defaultBu: col(r, "Default BU"),
    events: Number(col(r, "Events")) || 0,
    temenos: col(r, "Temenos Transact"),
    sap: col(r, "SAP (S/4HANA / FPSL / TB)"),
    tsys: col(r, "TSYS"),
    murex: col(r, "Murex MX.3"),
  }));
  const stageRows: GsibStage[] = records("24_Lifecycle_Stages.csv").map((r) => ({
    stgId: col(r, "STG_ID"),
    stage: col(r, "Stage"),
    events: Number(col(r, "Events")) || 0,
  }));
  const eventRows: GsibEvent[] = records("25_Event_Catalogue.csv").map((r) => ({
    evtId: col(r, "EVT_ID"),
    prdId: col(r, "PRD_ID"),
    lobId: col(r, "LOB_ID"),
    stgId: col(r, "STG_ID"),
    arcId: col(r, "ARC_ID"),
    fprId: col(r, "FPR_ID"),
    l3Id: col(r, "L3_ID"),
    lineOfBusiness: col(r, "Line of Business"),
    product: col(r, "Product"),
    transactionEvent: col(r, "Transaction Event"),
    lifecycleStage: col(r, "Lifecycle Stage"),
    initiator: col(r, "Initiator"),
    accountingEvent: col(r, "Accounting Event"),
    klass: col(r, "Class"),
    ifrsEntry: col(r, "IFRS Entry"),
    usGaapEntry: col(r, "US GAAP Entry"),
    ifrsRef: col(r, "IFRS Ref"),
    usGaapRef: col(r, "US GAAP Ref"),
    ifrsVsGaap: col(r, "IFRS vs GAAP"),
    differenceNote: col(r, "Difference Note"),
    taxonomy: [col(r, "L1"), col(r, "L2"), col(r, "L3"), col(r, "L4"), col(r, "L5"), col(r, "L6")],
    debitAccount: col(r, "Debit Account"),
    debitAccountName: col(r, "Debit Account Name"),
    creditAccount: col(r, "Credit Account"),
    creditAccountName: col(r, "Credit Account Name"),
    drCoa: col(r, "Sample Dr COA String (9 dims)"),
    crCoa: col(r, "Sample Cr COA String (9 dims)"),
    consumption: {
      gl: yes(col(r, "GL")),
      consol: yes(col(r, "Consol")),
      stat: yes(col(r, "Stat")),
      mgt: yes(col(r, "Mgt")),
      reg: yes(col(r, "Reg")),
      fpa: yes(col(r, "FP&A")),
      analytics: yes(col(r, "Analytics")),
      ops: yes(col(r, "Ops")),
    },
    regReports: col(r, "Reg Reports / Feeds"),
    temenos: col(r, "Temenos Transact"),
    sap: col(r, "SAP (S/4HANA / FPSL / TB)"),
    tsys: col(r, "TSYS (issuer/card)"),
    murex: col(r, "Murex MX.3"),
    primarySystem: col(r, "Primary System"),
  }));
  const archetypeRows: GsibArchetype[] = records("28_Accounting_Archetypes.csv").map((r) => ({
    arcId: col(r, "ARC_ID"),
    fprId: col(r, "FPR_ID"),
    accountingEvent: col(r, "Accounting Event"),
    klass: col(r, "Class"),
    ifrsEntry: col(r, "IFRS Entry"),
    usGaapEntry: col(r, "US GAAP Entry"),
    ifrsRef: col(r, "IFRS Ref"),
    usGaapRef: col(r, "US GAAP Ref"),
    difference: col(r, "Difference"),
  }));
  const postingRows: GsibPostingRule[] = records("18_Posting_Rules_ARC_to_COA.csv").map((r) => ({
    arcId: col(r, "ARC_ID"),
    fprId: col(r, "FPR_ID"),
    accountingEvent: col(r, "Accounting Event"),
    klass: col(r, "Class"),
    debitAccount: col(r, "Debit Account"),
    debitAccountName: col(r, "Debit Account Name"),
    creditAccount: col(r, "Credit Account"),
    creditAccountName: col(r, "Credit Account Name"),
    ifrsTreatment: col(r, "IFRS Treatment"),
    usGaapTreatment: col(r, "US GAAP Treatment"),
    postingNote: col(r, "Posting Note"),
  }));
  const diffRows: GsibDiff[] = records("29_IFRS_vs_US_GAAP_Diffs.csv").map((r) => ({
    arcId: col(r, "ARC_ID"),
    accountingEvent: col(r, "Accounting Event"),
    difference: col(r, "Difference"),
    severity: col(r, "Severity"),
    ifrsEntry: col(r, "IFRS Entry"),
    usGaapEntry: col(r, "US GAAP Entry"),
  }));
  const movement = (idKey: string) => (r: Record<string, string>): GsibMovement => ({
    id: col(r, idKey),
    fprId: col(r, "FPR_ID"),
    l3Id: col(r, "L3_ID"),
    event: col(r, "Event"),
    from: col(r, "From"),
    to: col(r, "To"),
    accountingTreatment: col(r, "Accounting Treatment"),
    ifrsRef: col(r, "IFRS Ref"),
    usGaapRef: col(r, "US GAAP Ref"),
    control: col(r, "Control / Metric"),
  });
  const transientRows: GsibMovement[] = records("31_Transient_Movements.csv").map(movement("TRN_ID"));
  const interProductRows: GsibMovement[] = records("32_Inter_Product_LOB.csv").map(movement("XPL_ID"));
  const driverRows: GsibDriver[] = records("33_FP_A_Drivers.csv").map((r) => ({
    drvId: col(r, "DRV_ID"),
    prdId: col(r, "PRD_ID"),
    productGroup: col(r, "Product Group"),
    driver: col(r, "Driver"),
    formula: col(r, "Formula / Logic"),
    plBsLine: col(r, "P&L / BS Line"),
    sourceArcIds: col(r, "Source ARC_IDs")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    frequency: col(r, "Frequency"),
  }));
  const fimRows: GsibFim[] = records("30_Finance_Taxonomy_L1_L6.csv").map((r) => ({
    fprId: col(r, "FPR_ID"),
    l3Id: col(r, "L3_ID"),
    taxonomy: [col(r, "L1"), col(r, "L2"), col(r, "L3"), col(r, "L4"), col(r, "L5"), col(r, "L6")],
    arcId: col(r, "ARC_ID (if transaction-derived)"),
    treatment: col(r, "Accounting Entry / Treatment"),
    reference: col(r, "IFRS / US GAAP / Reg Reference"),
    consumption: {
      gl: yes(col(r, "GL")),
      consol: yes(col(r, "Consol")),
      stat: yes(col(r, "Stat")),
      mgt: yes(col(r, "Mgt")),
      reg: yes(col(r, "Reg")),
      fpa: yes(col(r, "FP&A")),
      analytics: yes(col(r, "Analytics")),
      ops: yes(col(r, "Ops")),
    },
    keyControl: col(r, "Key Control"),
  }));

  // Fail-fast integrity: id formats and the joins every screen depends on.
  const formatChecks: Array<[string, string[], RegExp]> = [
    ["PRD", productRows.map((p) => p.prdId), /^PRD-\d{2}$/],
    ["STG", stageRows.map((s) => s.stgId), /^STG-\d{2}$/],
    ["EVT", eventRows.map((e) => e.evtId), /^EVT-\d{4}$/],
    ["TRN", transientRows.map((t) => t.id), /^TRN-\d{3}$/],
    ["XPL", interProductRows.map((x) => x.id), /^XPL-\d{3}$/],
    ["DRV", driverRows.map((d) => d.drvId), /^DRV-\d{3}$/],
    ["FPR", fimRows.map((f) => f.fprId), /^FPR-[A-Z]\d{3}$/],
  ];
  for (const [tag, ids, re] of formatChecks) {
    const bad = ids.find((id) => id && !re.test(id));
    if (bad) throw new Error(`GSIB registry: malformed ${tag} id ${bad}`);
  }
  const fimIds = fimRows.map((f) => f.fprId);
  const duplicateFim = fimIds.find((id, i) => fimIds.indexOf(id) !== i);
  if (duplicateFim) throw new Error(`GSIB registry: duplicate FIM node ${duplicateFim}`);
  const productIds = new Set(productRows.map((p) => p.prdId));
  const stageIds = new Set(stageRows.map((s) => s.stgId));
  const fimIdSet = new Set(fimIds);
  const archetypeIds = new Set(archetypeRows.map((a) => a.arcId));
  for (const e of eventRows) {
    if (!productIds.has(e.prdId)) throw new Error(`GSIB registry: ${e.evtId} references unknown product ${e.prdId}`);
    if (!stageIds.has(e.stgId)) throw new Error(`GSIB registry: ${e.evtId} references unknown stage ${e.stgId}`);
    if (!fimIdSet.has(e.fprId)) throw new Error(`GSIB registry: ${e.evtId} references unknown FIM node ${e.fprId}`);
  }
  for (const f of fimRows) {
    if (f.arcId && !archetypeIds.has(f.arcId)) throw new Error(`GSIB registry: FIM node ${f.fprId} references unknown archetype ${f.arcId}`);
  }
  if (eventRows.length < 300) throw new Error(`GSIB registry: event catalogue implausibly small (${eventRows.length} rows)`);
  if (fimRows.length < 100) throw new Error(`GSIB registry: finance information model implausibly small (${fimRows.length} rows)`);
  // The workbook marks events with no primary system of record as "None" (or leaves it blank);
  // it flags these itself, so the warning carries them instead of hiding the gap.
  const unassigned = eventRows.filter((e) => !e.primarySystem || e.primarySystem.toLowerCase() === "none").length;
  if (unassigned) warnings.push(`${unassigned} events have no primary system of record (the workbook's own check flags these)`);

  return Object.freeze({
    products: Object.freeze(productRows),
    stages: Object.freeze(stageRows),
    events: Object.freeze(eventRows),
    archetypes: Object.freeze(archetypeRows),
    postingRules: Object.freeze(postingRows),
    diffs: Object.freeze(diffRows),
    transients: Object.freeze(transientRows),
    interProduct: Object.freeze(interProductRows),
    drivers: Object.freeze(driverRows),
    fim: Object.freeze(fimRows),
    warnings: Object.freeze(warnings),
  });
}
