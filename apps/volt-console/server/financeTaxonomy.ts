/**
 * Client taxonomy import for the Diagram Builder's finance views (PR 3). A client's own L1-L4 process taxonomy, as
 * JSON, Excel or CSV, replaces the illustrative one. The agents, capabilities and evidence are rebuilt so that every
 * link still resolves, and a file that does not fit is rejected with a message that names the row or item.
 *
 * Excel or CSV: one row per L4 activity, with columns L1, L2, L3 and L4, plus optional PCF (the L3 process's APQC
 * id) and Impact (high, moderate or low). JSON: a list of TaxonomySpec objects ({l1, pcf?, groups:[{name, pcf?,
 * processes:[{name, pcf?, activities:[name | {name, impact}]}]}]}), or {"taxonomy":[...]}.
 */
import ExcelJS from "exceljs";
import { findPcfElement } from "./pcf.js";
import { validateFinanceModel, type Capability, type Evidence, type FinanceModel } from "../shared/financeReference.js";
import type { Impact, TaxGroup, TaxonomySpec } from "../shared/views.js";

export class TaxonomyError extends Error {}

export const TAXONOMY_LIMITS = { l1: 8, l2: 12, l3: 10, l4: 12, total: 400 };
const fail = (msg: string): never => {
  throw new TaxonomyError(msg);
};
const name = (v: unknown, max = 80): string => (typeof v === "string" || typeof v === "number" ? String(v).replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max) : "");
const impactOf = (v: unknown): Impact | undefined => {
  const x = name(v).toLowerCase();
  if (!x) return undefined;
  if (x === "h" || x.startsWith("high")) return "high";
  if (x === "m" || x.startsWith("mod") || x.startsWith("med")) return "moderate";
  if (x === "l" || x.startsWith("low")) return "low";
  return fail(`Impact "${name(v, 30)}" is not high, moderate or low`);
};

/** An activity read from a file; rated is true when the file gave the impact. */
interface Row { l1: string; l2: string; l3: string; pcf: string; l4: string; impact?: Impact }

/** Rows of cells (the first row with L1, L2, L3 and L4 headers is the header) into activity rows. */
export function rowsToActivities(cells: string[][]): Row[] {
  const at = cells.findIndex((r) => ["1", "2", "3", "4"].every((n) => r.some((c) => new RegExp(`^(l|level\\s*)${n}\\b`, "i").test(c.trim()))));
  if (at < 0) fail("No header row found. Name the columns L1, L2, L3 and L4 (PCF and Impact are optional).");
  const head = cells[at].map((c) => c.trim());
  const col = (re: RegExp) => head.findIndex((c) => re.test(c));
  const [c1, c2, c3, c4] = ["1", "2", "3", "4"].map((n) => col(new RegExp(`^(l|level\\s*)${n}\\b`, "i")));
  const cp = col(/pcf|apqc/i), ci = col(/impact|genai|rating/i);
  const rows: Row[] = [];
  let last = { l1: "", l2: "", l3: "", pcf: "" };
  cells.slice(at + 1).forEach((r, i) => {
    const get = (c: number) => (c >= 0 ? name(r[c]) : "");
    if (!r.some((c) => c.trim())) return;
    // A blank L1, L2 or L3 repeats the one above, as in a merged-cell sheet.
    const l1 = get(c1) || last.l1, l2 = get(c2) || (get(c1) ? "" : last.l2), l3 = get(c3) || (get(c1) || get(c2) ? "" : last.l3);
    const pcf = cp >= 0 ? name(r[cp], 24) || (get(c3) ? "" : last.pcf) : "";
    const l4 = get(c4);
    if (!l1 || !l2 || !l3 || !l4) fail(`Row ${at + i + 2} needs an L1, L2, L3 and L4 name`);
    let impact: Impact | undefined;
    try {
      impact = ci >= 0 ? impactOf(r[ci]) : undefined;
    } catch (e) {
      fail(`Row ${at + i + 2}: ${(e as Error).message}`);
    }
    rows.push({ l1, l2, l3, pcf, l4, impact });
    last = { l1, l2, l3, pcf };
  });
  if (!rows.length) fail("The file has a header row but no activities under it.");
  return rows;
}

/** Activity rows into a taxonomy, keeping the file's order. */
function rowsToSpecs(rows: Row[]): { specs: TaxonomySpec[]; rated: Set<string> } {
  const specs: TaxonomySpec[] = [], rated = new Set<string>();
  for (const r of rows) {
    let t = specs.find((x) => x.l1 === r.l1);
    if (!t) specs.push((t = { title: r.l1, l1: r.l1, groups: [] }));
    let g = t.groups.find((x) => x.name === r.l2);
    if (!g) t.groups.push((g = { name: r.l2, processes: [] }));
    let p = g.processes.find((x) => x.name === r.l3);
    if (!p) g.processes.push((p = { name: r.l3, ...(r.pcf && { pcf: r.pcf }), activities: [] }));
    p.activities.push({ name: r.l4, impact: r.impact ?? "low" });
    if (r.impact) rated.add(r.l4);
  }
  return { specs, rated };
}

/** A JSON taxonomy into specs, with a message naming the first item that does not fit. */
export function jsonToSpecs(text: string): { specs: TaxonomySpec[]; rated: Set<string> } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail("That JSON could not be read. Check for a missing comma or bracket.");
  }
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as { taxonomy?: unknown }).taxonomy) ? (raw as { taxonomy: unknown[] }).taxonomy : raw && typeof raw === "object" && "l1" in raw ? [raw] : fail('Send a list of L1 processes, or {"taxonomy": [...]}.');
  const rated = new Set<string>();
  const specs = list.map((t, i): TaxonomySpec => {
    const o = (t ?? {}) as Record<string, unknown>;
    const l1 = name(o.l1) || fail(`L1 number ${i + 1} has no "l1" name`);
    const groups = (Array.isArray(o.groups) ? o.groups : fail(`${l1} has no "groups" list`)).map((g, j): TaxGroup => {
      const go = (g ?? {}) as Record<string, unknown>;
      const gn = name(go.name) || fail(`${l1}: L2 number ${j + 1} has no name`);
      const processes = (Array.isArray(go.processes) ? go.processes : fail(`${l1} > ${gn} has no "processes" list`)).map((p, k) => {
        const po = (p ?? {}) as Record<string, unknown>;
        const pn = name(po.name) || fail(`${l1} > ${gn}: L3 number ${k + 1} has no name`);
        const acts = (Array.isArray(po.activities) ? po.activities : fail(`${l1} > ${gn} > ${pn} has no "activities" list`)).map((a, n) => {
          const ao = typeof a === "string" ? { name: a } : ((a ?? {}) as Record<string, unknown>);
          const an = name(ao.name) || fail(`${l1} > ${gn} > ${pn}: L4 number ${n + 1} has no name`);
          let impact: Impact | undefined;
          try {
            impact = impactOf(ao.impact);
          } catch (e) {
            fail(`${an}: ${(e as Error).message}`);
          }
          if (impact) rated.add(an);
          return { name: an, impact: impact ?? "low" };
        });
        return { name: pn, ...(name(po.pcf, 24) && { pcf: name(po.pcf, 24) }), activities: acts };
      });
      return { name: gn, ...(name(go.pcf, 24) && { pcf: name(go.pcf, 24) }), processes };
    });
    return { title: name(o.title, 140) || l1, l1, ...(name(o.pcf, 24) && { pcf: name(o.pcf, 24) }), groups };
  });
  return { specs, rated };
}

/** Simple CSV: commas, double-quoted fields with "" escapes. */
export function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") row.push(cell), (cell = "");
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell), rows.push(row), (row = []), (cell = "");
    } else cell += ch;
  }
  if (cell || row.length) row.push(cell), rows.push(row);
  return rows;
}

async function xlsxRows(bytes: Uint8Array): Promise<string[][]> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(bytes as unknown as ArrayBuffer);
  } catch {
    return fail("That workbook could not be opened. Save it as .xlsx and try again.");
  }
  // The first sheet with an L1-L4 header row.
  for (const ws of wb.worksheets) {
    const rows: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (r) => {
      const cells: string[] = [];
      for (let c = 1; c <= r.cellCount; c++) cells.push(String(r.getCell(c).text ?? ""));
      rows.push(cells);
    });
    try {
      rowsToActivities(rows);
      return rows;
    } catch {
      /* try the next sheet */
    }
  }
  return fail("No sheet has columns named L1, L2, L3 and L4 (PCF and Impact are optional).");
}

function checkLimits(specs: TaxonomySpec[]) {
  const L = TAXONOMY_LIMITS;
  if (!specs.length) fail("The taxonomy has no L1 processes.");
  if (specs.length > L.l1) fail(`The taxonomy has ${specs.length} L1 processes; the views show up to ${L.l1}. Load one part at a time.`);
  for (const t of specs) {
    if (!t.groups.length) fail(`${t.l1} has no L2 groups`);
    if (t.groups.length > L.l2) fail(`${t.l1} has ${t.groups.length} L2 groups; the limit is ${L.l2}`);
    for (const g of t.groups) {
      if (!g.processes.length) fail(`${t.l1} > ${g.name} has no L3 processes`);
      if (g.processes.length > L.l3) fail(`${t.l1} > ${g.name} has ${g.processes.length} L3 processes; the limit is ${L.l3}`);
      for (const p of g.processes) {
        if (!p.activities.length) fail(`${t.l1} > ${g.name} > ${p.name} has no L4 activities`);
        if (p.activities.length > L.l4) fail(`${t.l1} > ${g.name} > ${p.name} has ${p.activities.length} L4 activities; the limit is ${L.l4}`);
      }
    }
  }
  const total = specs.flatMap((t) => t.groups.flatMap((g) => g.processes.flatMap((p) => p.activities))).length;
  if (total > L.total) fail(`The taxonomy has ${total} L4 activities; the views show up to ${L.total}. Load one part at a time.`);
}

const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

export interface TaxonomyImport { model: FinanceModel; summary: string[] }

/**
 * Reads a client taxonomy file and rebuilds the model on it: capabilities kept by L2 name (new ones start unmapped at
 * maturity 1), agent activities that no longer exist dropped, evidence kept only where its target still exists. An
 * impact rating the file gives is recorded as sourced from the file; an unknown APQC PCF id is dropped and reported.
 */
export async function importTaxonomy(model: FinanceModel, fileName: string, bytes: Uint8Array): Promise<TaxonomyImport> {
  const file = name(fileName, 120) || "taxonomy";
  const ext = file.toLowerCase().split(".").pop();
  const text = () => new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "");
  const parsed = ext === "json" ? jsonToSpecs(text()) : ext === "csv" ? rowsToSpecs(rowsToActivities(csvRows(text()))) : ext === "xlsx" ? rowsToSpecs(rowsToActivities(await xlsxRows(bytes))) : fail("Load the taxonomy as .json, .xlsx or .csv.");
  const { specs, rated } = parsed;
  checkLimits(specs);

  const dropped: string[] = [];
  const pcf = (id?: string) => {
    if (!id) return undefined;
    if (findPcfElement(id)) return id;
    dropped.push(id);
    return undefined;
  };
  const taxonomy: TaxonomySpec[] = specs.map((t) => ({
    ...t,
    pcf: pcf(t.pcf),
    groups: t.groups.map((g) => ({ ...g, pcf: pcf(g.pcf), processes: g.processes.map((p) => ({ ...p, pcf: pcf(p.pcf) })) })),
    source: `Client taxonomy: ${file}`,
  }));

  const l2s = [...new Set(taxonomy.flatMap((t) => t.groups.map((g) => g.name)))];
  const acts = new Set(taxonomy.flatMap((t) => t.groups.flatMap((g) => g.processes.flatMap((p) => p.activities.map((a) => a.name)))));
  const capabilities: Capability[] = l2s.map((n) => model.capabilities.find((c) => c.name === n) ?? { name: n, components: [], today: 1, target: 1 });
  const agents = model.agents.map((a) => ({ ...a, activities: a.activities.filter((n) => acts.has(n)) }));
  const next: FinanceModel = { ...model, taxonomy, capabilities, agents, evidence: {} };
  const evidence: Record<string, Evidence> = {};
  for (const [k, e] of Object.entries(model.evidence ?? {})) evidence[k] = e;
  for (const n of rated) evidence[`l4:${n}`] = { status: "source", source: file, note: "GenAI rating from the client taxonomy" };
  next.evidence = Object.fromEntries(
    Object.entries(evidence).filter(([k]) => {
      const i = k.indexOf(":"), kind = k.slice(0, i), id = k.slice(i + 1);
      return kind === "l4" ? acts.has(id) : kind === "cap" ? l2s.includes(id) : true;
    }),
  );

  const errs = validateFinanceModel(next, (id) => !!findPcfElement(id));
  if (errs.length) fail(`The taxonomy could not be linked to the views: ${errs.slice(0, 3).join("; ")}`);
  const newCaps = l2s.filter((n) => !model.capabilities.some((c) => c.name === n)).length;
  const lostLinks = model.agents.reduce((s, a) => s + a.activities.filter((n) => !acts.has(n)).length, 0);
  return {
    model: next,
    summary: [
      `Loaded ${n(taxonomy.length, "L1 process", "L1 processes")}, ${n(l2s.length, "capability", "capabilities")} and ${n(acts.size, "activity", "activities")} from ${file}`,
      ...(newCaps ? [`${n(newCaps, "new capability starts", "new capabilities start")} unmapped at maturity 1; map them in the chat`] : []),
      ...(lostLinks ? [`${n(lostLinks, "agent activity link was", "agent activity links were")} dropped because the activity is not in the new taxonomy`] : []),
      ...(rated.size ? [`${n(rated.size, "GenAI rating comes", "GenAI ratings come")} from the file and ${rated.size === 1 ? "is" : "are"} marked as sourced`] : ["The file gives no GenAI ratings, so every activity starts low (a hypothesis)"]),
      ...(dropped.length ? [`Unknown APQC PCF ids dropped: ${[...new Set(dropped)].slice(0, 6).join(", ")}`] : []),
    ],
  };
}
