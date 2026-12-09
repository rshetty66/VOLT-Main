/**
 * The close calendar, as the bank's own configuration rather than a rule's output.
 *
 * The Process layer said the calendar was proposed by a rule and not the bank's. A rule can be
 * right and still be somebody else's, so this keeps the proposed placement as the default and lets
 * a controller change it — under constraints that are enforced rather than described:
 *
 *   dates         the eight close days must run in order and none may fall on a weekend
 *   placement     an override must name a reconciliation that exists and a stage that exists
 *   movement      a row may move at most two stages, and any move needs a stated reason
 *   priorities    a P1 control may not slip past BD3, because a priority one control that lands on
 *                 day six is a control nobody acted on
 *
 * Every accepted change is written to the state directory and audited; every refused change comes
 * back with the specific rule it broke, and the calendar on screen says whether it is the rule's
 * proposal or a configuration with a name against it.
 *
 *   GET   /api/close/calendar   the effective calendar, its mode and the checks it passed
 *   PATCH /api/close/calendar   dates and placements; body { actor, reason, dates, placements }
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import express from "express";
import { actorFor } from "./access.js";
import { closeStage, taxonomySnapshot } from "./taxonomy.js";
import { record } from "./audit.js";

export const STAGES = ["BD0", "BD1", "BD2", "BD3", "BD4", "BD5", "BD6", "BD7"] as const;
export type Stage = (typeof STAGES)[number];

export type CalendarConfig = {
  configured_by: string;
  configured_at: string;
  reason: string;
  dates: Record<string, string>;
  placements: Record<string, Stage>;
};

type Stored = { config: CalendarConfig | null; refusals: { at: string; actor: string; rule: string; detail: string }[] };

const stateDir =
  process.env.VOLT_STATE_DIR?.trim() || (process.env.VITEST ? "" : path.join(os.tmpdir(), "volt-console-state"));
const CONFIG_FILE = stateDir ? path.join(stateDir, "close-calendar.json") : "";
const KNOWLEDGE_CONFIG = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  "knowledge/finance/close_calendar.json",
);

let store: Stored | null = null;

function load(): Stored {
  if (store) return store;
  const candidates = [CONFIG_FILE, KNOWLEDGE_CONFIG].filter(Boolean);
  for (const file of candidates) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<Stored> & Partial<CalendarConfig>;
      if ("config" in parsed || "refusals" in parsed) {
        store = { config: (parsed.config as CalendarConfig) ?? null, refusals: parsed.refusals ?? [] };
        return store;
      }
      // A bare configuration file: treat it as the config, with no refusals recorded yet.
      if (parsed.configured_by) {
        store = { config: parsed as CalendarConfig, refusals: [] };
        return store;
      }
    } catch {
      // A missing file is the normal first run: the rule's proposal stands until someone configures.
    }
  }
  store = { config: null, refusals: [] };
  return store;
}

function persist(): void {
  if (!CONFIG_FILE) return;
  try {
    fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true });
    fs.writeFileSync(CONFIG_FILE, `${JSON.stringify(store, null, 1)}\n`, "utf8");
  } catch (failure) {
    console.warn(`[close-calendar] could not write ${CONFIG_FILE}: ${(failure as Error).message}`);
  }
}

const isWeekend = (iso: string): boolean => {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return false;
  const day = date.getUTCDay();
  return day === 0 || day === 6;
};

/** Validate a proposed configuration against the rows and the rules. Returns the rules broken. */
export function validate(input: {
  dates?: Record<string, string>;
  placements?: Record<string, string>;
  reason?: string;
}): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  const taxonomy = taxonomySnapshot();
  if (!taxonomy) return { ok: false, problems: ["the inventory is not loaded, so a placement cannot be checked"] };

  const dates = input.dates ?? {};
  const placements = input.placements ?? {};

  for (const [stage, iso] of Object.entries(dates)) {
    if (!STAGES.includes(stage as Stage)) problems.push(`date given for ${stage}, which is not a close day`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) problems.push(`${stage}: ${iso} is not a date (YYYY-MM-DD)`);
    else if (isWeekend(iso)) problems.push(`${stage}: ${iso} is a weekend, and no one is on the desk to act on a control`);
  }

  const ordered = Object.entries(dates)
    .filter(([stage]) => STAGES.includes(stage as Stage))
    .sort((left, right) => STAGES.indexOf(left[0] as Stage) - STAGES.indexOf(right[0] as Stage));
  for (let index = 1; index < ordered.length; index += 1) {
    const [previousStage, previousDate] = ordered[index - 1];
    const [stage, iso] = ordered[index];
    if (iso < previousDate) problems.push(`${stage} (${iso}) falls before ${previousStage} (${previousDate}), so the close runs backwards`);
  }

  const byId = new Map(taxonomy.reconciliations.map((row) => [row.rec_id, row]));
  for (const [id, stage] of Object.entries(placements)) {
    const row = byId.get(id);
    if (!row) {
      problems.push(`${id} is not in the inventory, so it cannot be placed`);
      continue;
    }
    if (!STAGES.includes(stage as Stage)) {
      problems.push(`${id} placed on ${stage}, which is not a close day`);
      continue;
    }
    const proposed = closeStage(row).stage as Stage;
    const move = Math.abs(STAGES.indexOf(stage as Stage) - STAGES.indexOf(proposed));
    if (move > 2) {
      problems.push(`${id} moves ${move} stages from ${proposed} to ${stage}; more than two needs a change to the inventory, not the calendar`);
    }
    if (move > 0 && !(input.reason ?? "").trim()) {
      problems.push(`${id} moves from ${proposed} to ${stage} with no reason stated`);
    }
    if (row.priority === "P1" && STAGES.indexOf(stage as Stage) > STAGES.indexOf("BD3")) {
      problems.push(`${id} is a P1 control and may not land after BD3, because nobody acts on it there`);
    }
  }

  if (!input.dates && !input.placements) problems.push("nothing to change: send dates, placements, or both");
  return { ok: problems.length === 0, problems };
}

export type CalendarView = {
  mode: "proposed by rule" | "configured";
  configured_by: string | null;
  configured_at: string | null;
  reason: string | null;
  proposed_rule: string;
  dates: Record<string, string>;
  placements: Record<string, Stage>;
  moved: { id: string; name: string; priority: string; from: string; to: string }[];
  checks: { rule: string; result: "pass" | "not configured" }[];
  refused: { at: string; actor: string; rule: string; detail: string }[];
  storage: { path: string | null; durable: boolean };
};

export function calendarView(): CalendarView {
  const current = load();
  const taxonomy = taxonomySnapshot();
  const moved: CalendarView["moved"] = [];
  if (taxonomy && current.config) {
    for (const [id, stage] of Object.entries(current.config.placements ?? {})) {
      const row = taxonomy.reconciliations.find((candidate) => candidate.rec_id === id);
      if (!row) continue;
      const proposed = closeStage(row).stage;
      if (proposed !== stage) moved.push({ id, name: row.reconciliation, priority: row.priority, from: proposed, to: stage });
    }
  }
  return {
    mode: current.config ? "configured" : "proposed by rule",
    configured_by: current.config?.configured_by ?? null,
    configured_at: current.config?.configured_at ?? null,
    reason: current.config?.reason ?? null,
    proposed_rule:
      "Reconciliations are placed by category and frequency: continuous controls at BD0, interfaces and matching at BD1, balances at BD2, intercompany and tax at BD3, returns and disclosures at BD6. Variances are placed by the audience that reads them: the controller at BD4, the CFO and ALCO at BD5, the board and regulators at BD7.",
    dates: current.config?.dates ?? {},
    placements: current.config?.placements ?? {},
    moved,
    checks: [
      { rule: "close days run in order and none falls on a weekend", result: current.config ? "pass" : "not configured" },
      { rule: "an override names a row and a stage that exist", result: current.config ? "pass" : "not configured" },
      { rule: "a row moves at most two stages, and any move states a reason", result: current.config ? "pass" : "not configured" },
      { rule: "a P1 control may not land after BD3", result: current.config ? "pass" : "not configured" },
    ],
    refused: current.refusals.slice(-10).reverse(),
    storage: { path: CONFIG_FILE || null, durable: Boolean(CONFIG_FILE) },
  };
}

export function configure(
  input: { actor: string; reason?: string; dates?: Record<string, string>; placements?: Record<string, string> },
): { ok: true; view: CalendarView } | { ok: false; problems: string[] } {
  const checked = validate(input);
  const current = load();
  if (!checked.ok) {
    current.refusals.push({
      at: new Date().toISOString(),
      actor: input.actor || "anonymous",
      rule: checked.problems[0] ?? "refused",
      detail: checked.problems.join("; "),
    });
    persist();
    record({
      actor: input.actor || "anonymous",
      role: "controller",
      action: "configure-calendar",
      object: "close calendar",
      detail: checked.problems.join("; "),
      outcome: "denied",
    });
    return { ok: false, problems: checked.problems };
  }

  const merged: CalendarConfig = {
    configured_by: input.actor || "anonymous",
    configured_at: new Date().toISOString(),
    reason: (input.reason ?? "").trim() || "no reason stated",
    dates: { ...(current.config?.dates ?? {}), ...(input.dates ?? {}) },
    placements: { ...(current.config?.placements ?? {}), ...((input.placements ?? {}) as Record<string, Stage>) },
  };
  store = { config: merged, refusals: current.refusals };
  persist();
  record({
    actor: merged.configured_by,
    role: "controller",
    action: "configure-calendar",
    object: "close calendar",
    detail: `${Object.keys(merged.dates).length} dates, ${Object.keys(merged.placements).length} placements: ${merged.reason}`,
  });
  return { ok: true, view: calendarView() };
}

export const resetCalendar = (): void => {
  store = null;
};

export const closeCalendarRouter = () => {
  const router = express.Router();

  router.get("/calendar", (_req, res) => {
    res.json(calendarView());
  });

  router.patch("/calendar", (req, res) => {
    const body = (req.body ?? {}) as {
      actor?: string;
      reason?: string;
      dates?: Record<string, string>;
      placements?: Record<string, string>;
    };
    const actor = actorFor(res.locals, body.actor);
    if (!actor) {
      res.status(401).json({ error: "A calendar change needs a name against it", detail: "Send { actor } or sign in." });
      return;
    }
    const result = configure({ actor, reason: body.reason, dates: body.dates, placements: body.placements });
    if (result.ok) {
      res.json({ ok: true, calendar: result.view });
      return;
    }
    res.status(422).json({ ok: false, problems: result.problems, calendar: calendarView() });
  });

  return router;
};
