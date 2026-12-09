/**
 * Where a role lands, and the product measures a business partner reads.
 *
 * The Experience layer named two gaps: every role landed on the same layout with only the data
 * narrowed, and there was no embedded analytics for a business partner. Both are decided here rather
 * than drawn in the client, because a layout is a policy and a policy belongs where it can be
 * checked.
 *
 * What this module will not do is widen anyone's reach. The order comes from a policy file, but the
 * rows come from the same scope resolution the rest of the API uses: a role that may read one line of
 * business gets one line of business here too, and the response says how many rows it withheld.
 *
 *   GET /api/experience/landing?actor=   the order, the anchor and the reason, for the caller's role
 *   GET /api/experience/partner?actor=   product measures, scope-filtered, with their provenance
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { accessConfig, mayRead, scopeFor } from "./access.js";
import { productBooks, type SampleBook } from "./productBooks.js";
import { financeSnapshot } from "./finance.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const POLICY_FILE = path.join(HERE, "knowledge/experience/landing.json");

/**
 * The sections this screen actually has. A policy that names anything else is refused at load rather
 * than silently ignored, because a policy that drifts is a layout nobody gets.
 */
export const KNOWN_SECTIONS = [
  "pv-reference",
  "pv-layers",
  "pv-orchestration",
  "pv-book",
  "pv-sample",
  "pv-processes",
  "pv-taxonomy",
  "pv-activity",
  "pv-governance",
] as const;

export type SectionId = (typeof KNOWN_SECTIONS)[number];

type SectionMeta = { label: string; title: string; is: string };

type RolePolicy = { lands_on: string; why: string; order: string[]; hidden: string[] };

type StripMeasure = { id: string; label: string; from: string; kind: string };

export type LandingPolicy = {
  note: string;
  version: string;
  no_screen_roles: string[];
  no_screen_note: string;
  sections: Record<string, SectionMeta>;
  roles: Record<string, RolePolicy>;
  partner_strip: { audience: string; shown_for: string[]; note: string; measures: StripMeasure[] };
};

let policy: LandingPolicy | null = null;
let attempted = false;
let loadError = "";

function load(): LandingPolicy | null {
  if (attempted) return policy;
  attempted = true;
  try {
    policy = JSON.parse(fs.readFileSync(POLICY_FILE, "utf8")) as LandingPolicy;
  } catch (failure) {
    loadError = (failure as Error).message;
    console.warn(`[experience] landing policy not loaded (${loadError}); every role falls back to the default order.`);
  }
  return policy;
}

export const landingPolicyError = (): string => loadError;

export type Landing = {
  role: string;
  label: string;
  actor: string;
  identity: string;
  unrecognised: boolean;
  /** Null when the actor has no screen at all, which is the case for an agent. */
  lands_on: string | null;
  why: string;
  has_screen: boolean;
  order: { id: string; label: string; title: string; is: string; hidden: boolean }[];
  hidden: string[];
  policy_version: string | null;
  fallback: boolean;
  audit: { ok: boolean; problems: string[] };
  partner_strip: { shown: boolean; audience: string; note: string; measures: StripMeasure[] };
};

/** Check the policy against the sections that exist and the roles that exist. */
export function auditPolicy(row: LandingPolicy): string[] {
  const problems: string[] = [];
  const roles = accessConfig().roles;

  for (const id of Object.keys(row.sections)) {
    if (!KNOWN_SECTIONS.includes(id as SectionId)) problems.push(`the policy describes ${id}, which this screen does not have`);
  }

  const noScreen = new Set(row.no_screen_roles ?? []);
  // "agent" is the role every registered agent resolves to, so it is a legitimate no-screen actor
  // even though it has no row of its own in the role table.
  const agentActors = Object.keys(accessConfig().agents ?? {});
  for (const id of noScreen) {
    const known = id in roles || (id === "agent" && agentActors.length > 0);
    if (!known) problems.push(`${id} is declared to have no screen, and it is neither a role nor an agent`);
    if (row.roles[id]) problems.push(`${id} is declared to have no screen and also has a landing policy`);
  }

  for (const role of Object.keys(roles)) {
    if (noScreen.has(role)) continue;
    const entry = row.roles[role];
    if (!entry) {
      problems.push(`the ${role} has no landing policy, so it would fall back to the default order`);
      continue;
    }
    if (!KNOWN_SECTIONS.includes(entry.lands_on as SectionId)) {
      problems.push(`${role} lands on ${entry.lands_on}, which is not a section`);
    }
    if (!entry.order.includes(entry.lands_on)) {
      problems.push(`${role} lands on ${entry.lands_on}, which is not in its own order`);
    }
    const seen = new Set<string>();
    for (const id of entry.order) {
      if (!KNOWN_SECTIONS.includes(id as SectionId)) problems.push(`${role}'s order names ${id}, which is not a section`);
      if (seen.has(id)) problems.push(`${role}'s order lists ${id} twice`);
      if (entry.hidden.includes(id)) problems.push(`${role} both orders and hides ${id}`);
      seen.add(id);
    }
    for (const id of entry.hidden) {
      if (!KNOWN_SECTIONS.includes(id as SectionId)) problems.push(`${role} hides ${id}, which is not a section`);
    }
    const missing = KNOWN_SECTIONS.filter((id) => !entry.order.includes(id) && !entry.hidden.includes(id));
    if (missing.length > 0) problems.push(`${role}'s policy leaves ${missing.join(", ")} neither ordered nor hidden`);
    if (!entry.why.trim()) problems.push(`${role} has no reason stated for landing where it does`);
  }

  for (const id of Object.keys(row.roles)) {
    if (!(id in roles)) problems.push(`the policy describes a role ${id} that access control does not have`);
  }

  if (row.partner_strip?.measures?.length === 0) problems.push("the partner strip lists no measures");
  for (const role of row.partner_strip?.shown_for ?? []) {
    if (!(role in roles)) problems.push(`the partner strip is shown to ${role}, which is not a role`);
  }
  return problems;
}

export function landingFor(actor: string | undefined, identity = "claimed"): Landing {
  const scope = scopeFor(actor);
  const row = load();
  const problems = row ? auditPolicy(row) : ["the landing policy has not been built"];
  const fallback = !row || problems.length > 0;

  const noScreen = new Set(row?.no_screen_roles ?? []);
  if (!fallback && noScreen.has(scope.role)) {
    // An agent has no screen: saying so is more honest than giving it somebody else's layout.
    return {
      role: scope.role,
      label: scope.label,
      actor: scope.actor,
      identity,
      unrecognised: scope.unrecognised,
      lands_on: null,
      why: row!.no_screen_note || "This actor has no screen of its own.",
      has_screen: false,
      order: [],
      hidden: [],
      policy_version: row!.version ?? null,
      fallback: false,
      audit: { ok: problems.length === 0, problems },
      partner_strip: {
        shown: false,
        audience: row!.partner_strip.audience,
        note: row!.partner_strip.note,
        measures: row!.partner_strip.measures,
      },
    };
  }

  const order = fallback
    ? KNOWN_SECTIONS.map((id) => id)
    : (row!.roles[scope.role]?.order ?? KNOWN_SECTIONS.map((id) => id));
  const hidden = fallback ? [] : (row!.roles[scope.role]?.hidden ?? []);
  const landsOn = fallback ? (order[0] ?? "pv-book") : row!.roles[scope.role].lands_on;

  return {
    role: scope.role,
    label: scope.label,
    actor: scope.actor,
    identity,
    unrecognised: scope.unrecognised,
    lands_on: landsOn,
    has_screen: true,
    why: fallback
      ? "No landing policy is in force, so every role gets the default order rather than a reason."
      : row!.roles[scope.role].why,
    order: order.map((id) => ({
      id,
      label: row?.sections[id]?.label ?? id,
      title: row?.sections[id]?.title ?? id,
      is: row?.sections[id]?.is ?? "",
      hidden: hidden.includes(id),
    })),
    hidden,
    policy_version: row?.version ?? null,
    fallback,
    audit: { ok: problems.length === 0, problems },
    partner_strip: {
      shown: !fallback && (row!.partner_strip.shown_for ?? []).includes(scope.role),
      audience: row?.partner_strip.audience ?? "the business partner",
      note: row?.partner_strip.note ?? "",
      measures: row?.partner_strip.measures ?? [],
    },
  };
}

export type PartnerRow = {
  product: string;
  group: string;
  lob: string;
  status: string;
  journals: number;
  instruments: number;
  events: number;
  accounts: number;
  fim_lines: number;
  posting_value: number | null;
  posting_value_basis: string;
  balanced: boolean | null;
};

export type PartnerView = {
  audience: string;
  measures: StripMeasure[];
  rows: PartnerRow[];
  totals: Record<string, number | null>;
  counts: { products: number; withheld: number; with_value: number };
  scoped_to: string[];
  note: string;
  sources: string[];
};

/** Sum the debit legs of a book's journals, and check the credits match as it goes. */
function bookValue(book: SampleBook | undefined): { value: number | null; balanced: boolean | null } {
  const journals = book?.journals ?? [];
  if (journals.length === 0) return { value: null, balanced: null };
  let debits = 0;
  let credits = 0;
  for (const journal of journals) {
    for (const line of journal.lines ?? []) {
      debits += Number(line.dr ?? 0);
      credits += Number(line.cr ?? 0);
    }
  }
  return { value: debits, balanced: Math.abs(debits - credits) < 0.5 };
}

export function partnerMeasures(actor: string | undefined): PartnerView {
  const scope = scopeFor(actor);
  const row = load();
  const coverage = financeSnapshot();
  const books = productBooks();

  const rows: PartnerRow[] = [];
  let withheld = 0;

  for (const product of coverage?.coverage.rows ?? []) {
    if (!mayRead(scope, product.lob)) {
      withheld += 1;
      continue;
    }
    const book = books?.books?.[product.product];
    const { value, balanced } = bookValue(book);
    rows.push({
      product: product.product,
      group: product.group,
      lob: product.lob,
      status: product.status,
      journals: product.journals,
      instruments: product.instruments,
      events: product.events,
      accounts: product.accounts,
      fim_lines: product.fim_lines,
      posting_value: value,
      posting_value_basis: value === null ? "no book in this snapshot" : "sum of the debit legs of the sample book",
      balanced,
    });
  }

  rows.sort((left, right) => right.journals - left.journals || left.product.localeCompare(right.product));

  const total = (key: "journals" | "instruments" | "events" | "accounts" | "fim_lines") =>
    rows.reduce((sum, item) => sum + item[key], 0);
  const withValue = rows.filter((item) => item.posting_value !== null);

  return {
    audience: row?.partner_strip.audience ?? "the business partner",
    measures: row?.partner_strip.measures ?? [],
    rows,
    totals: {
      journals: total("journals"),
      instruments: total("instruments"),
      events: total("events"),
      accounts: total("accounts"),
      fim_lines: total("fim_lines"),
      posting_value: withValue.length > 0 ? withValue.reduce((sum, item) => sum + (item.posting_value ?? 0), 0) : null,
    },
    counts: { products: rows.length, withheld, with_value: withValue.length },
    scoped_to: scope.lobs,
    note:
      `Counts are the warehouse coverage in this snapshot. Value is the sum of the debit legs of the ` +
      `${withValue.length} sample books that exist, and is null for products with no book rather than zero. ` +
      (withheld > 0 ? `${withheld} product(s) are outside your scope and are not shown.` : "No products were withheld from your scope."),
    sources: [
      "apps/volt-console/server/knowledge/finance/finance.json → coverage.rows",
      "apps/volt-console/server/knowledge/gsib/product_books.json → books",
    ],
  };
}

export const resetExperience = (): void => {
  policy = null;
  attempted = false;
  loadError = "";
};

export const experienceRouter = () => {
  const router = express.Router();

  router.get("/landing", (req, res) => {
    const actor = typeof req.query.actor === "string" && req.query.actor.trim() ? req.query.actor.trim() : (res.locals.actor as string | undefined);
    res.json(landingFor(actor, String(res.locals.actorSource ?? "none")));
  });

  router.get("/partner", (req, res) => {
    const actor = typeof req.query.actor === "string" && req.query.actor.trim() ? req.query.actor.trim() : (res.locals.actor as string | undefined);
    res.json(partnerMeasures(actor));
  });

  return router;
};
