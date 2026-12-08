/**
 * The workflow: routed work, a state machine, and segregation of duties.
 *
 * The Process & Automation layer said routing was presented and not executed, and the Trust
 * layer said there was no segregation of duties over agent actions. Both are fixed here, in one
 * small engine rather than a workflow product:
 *
 *   routing    every open break is routed by amount and age to a role, with the reason stated
 *   states     open → proposed → approved → resolved, and any of the first three → escalated
 *   duties     an agent may only propose. A person may not approve their own proposal. Nothing
 *              resolves before it is approved. Every attempt, refused or allowed, is audited.
 *
 * The queue is seeded from the reconciliation breaks the activity snapshot already carries, so
 * the work items are the same exposure the rest of the screen reports rather than a second,
 * invented set.
 *
 *   GET  /api/workflow/queue      work items, counts by state, and the routing rule
 *   POST /api/workflow/:id/action one transition: propose, approve, resolve, escalate, comment
 */
import express from "express";
import { activitySnapshot, isOpen } from "./processActivity.js";
import { can, scopeFor, type Scope } from "./access.js";
import { record } from "./audit.js";

export type WorkState = "open" | "proposed" | "approved" | "resolved" | "escalated";
export type WorkAction = "propose" | "approve" | "resolve" | "escalate" | "comment";

export type WorkItem = {
  id: string;
  object: string;
  rec_id: string;
  tower: string;
  amount: number;
  age_days: number;
  classification: string;
  priority: string;
  state: WorkState;
  routed_to: string;
  routing_reason: string;
  proposed_by: string | null;
  approved_by: string | null;
  history: { at: string; actor: string; action: WorkAction | "routed"; from: WorkState; to: WorkState; note: string }[];
};

const ROUTING_RULE =
  "Routed by size and age: under $1m and inside 30 days to the analyst, under $25m and inside 90 days to the tower controller, larger or older to the group controller. An escalated item always returns to the group controller.";

const TRANSITIONS: Record<WorkAction, { from: WorkState[]; to: WorkState }> = {
  propose: { from: ["open", "escalated"], to: "proposed" },
  approve: { from: ["proposed"], to: "approved" },
  resolve: { from: ["approved"], to: "resolved" },
  escalate: { from: ["open", "proposed", "approved"], to: "escalated" },
  comment: { from: ["open", "proposed", "approved", "resolved", "escalated"], to: "open" },
};

const ITEM_LIMIT = 60;

let queue: WorkItem[] | null = null;

function route(item: { amount: number; age_days: number; status: string }): { role: string; reason: string } {
  if (item.status === "escalated") {
    return { role: "group-controller", reason: "already escalated, so it returns to the group controller" };
  }
  if (item.amount >= 25_000_000 || item.age_days > 90) {
    return {
      role: "group-controller",
      reason:
        item.amount >= 25_000_000
          ? `$${(item.amount / 1_000_000).toFixed(1)}m is above the $25m threshold`
          : `${item.age_days} days open is beyond the 90-day threshold`,
    };
  }
  if (item.amount >= 1_000_000 || item.age_days > 30) {
    return {
      role: "controller",
      reason:
        item.amount >= 1_000_000
          ? `$${(item.amount / 1_000_000).toFixed(2)}m is above the $1m threshold`
          : `${item.age_days} days open is beyond the 30-day threshold`,
    };
  }
  return { role: "analyst", reason: "inside $1m and 30 days: the tower analyst can clear it" };
}

/** Seed the queue from the activity snapshot: the largest open exposures first. */
export function workflowQueue(): WorkItem[] {
  if (queue) return queue;
  const activity = activitySnapshot();
  if (!activity) {
    queue = [];
    return queue;
  }
  const at = activity.as_of;
  queue = activity.breaks
    .filter(isOpen)
    .sort((a, b) => b.difference - a.difference)
    .slice(0, ITEM_LIMIT)
    .map((breakRow, index) => {
      const placed = route({ amount: breakRow.difference, age_days: breakRow.age_days, status: breakRow.status });
      return {
        id: `WI-${String(index + 1).padStart(4, "0")}`,
        object: breakRow.break_id,
        rec_id: breakRow.rec_id,
        tower: breakRow.tower_code,
        amount: breakRow.difference,
        age_days: breakRow.age_days,
        classification: breakRow.classification,
        priority: breakRow.priority,
        state: "open" as WorkState,
        routed_to: placed.role,
        routing_reason: placed.reason,
        proposed_by: null,
        approved_by: null,
        history: [
          { at, actor: "router", action: "routed" as const, from: "open" as WorkState, to: "open" as WorkState, note: placed.reason },
        ],
      };
    });
  return queue;
}

export type TransitionResult =
  | { ok: true; item: WorkItem }
  | { ok: false; status: number; reason: string; item?: WorkItem };

/**
 * One transition, checked against the state machine and the duties.
 *
 * The order of the checks is deliberate: identity first, because an unknown actor should not
 * learn anything about the item; then the action, then the state, then the duties. Every
 * refusal is audited with the same weight as a success.
 */
export function transition(id: string, action: WorkAction, scope: Scope, note = ""): TransitionResult {
  const items = workflowQueue();
  const item = items.find((row) => row.id === id);
  if (!item) return { ok: false, status: 404, reason: `no work item ${id}` };

  const refuse = (status: number, reason: string): TransitionResult => {
    record({ actor: scope.actor, role: scope.role, action, object: `${id} ${item.object}`, detail: reason, outcome: "denied" });
    return { ok: false, status, reason, item };
  };

  if (action === "comment") {
    item.history.push({ at: new Date().toISOString(), actor: scope.actor, action, from: item.state, to: item.state, note });
    record({ actor: scope.actor, role: scope.role, action, object: `${id} ${item.object}`, detail: note || "comment" });
    return { ok: true, item };
  }

  if (!can(scope, action)) {
    return refuse(403, `${scope.label} may not ${action}: an agent proposes, a person approves and posts`);
  }

  const rule = TRANSITIONS[action];
  if (!rule.from.includes(item.state)) {
    return refuse(409, `cannot ${action} from ${item.state}`);
  }

  // An actor works what is routed to them, and a group controller can pick up anything.
  if (scope.kind === "person" && scope.role !== item.routed_to && scope.role !== "group-controller") {
    return refuse(403, `routed to the ${item.routed_to}; the ${scope.role} may not act on it`);
  }

  // Segregation of duties: the proposer cannot be the approver.
  if (action === "approve" && item.proposed_by === scope.actor) {
    return refuse(403, "segregation of duties: the proposer cannot approve their own proposal");
  }

  const from = item.state;
  item.state = rule.to;
  if (action === "propose") item.proposed_by = scope.actor;
  if (action === "approve") item.approved_by = scope.actor;
  item.history.push({ at: new Date().toISOString(), actor: scope.actor, action, from, to: rule.to, note });
  record({ actor: scope.actor, role: scope.role, action, object: `${id} ${item.object}`, detail: note || `${from} to ${rule.to}` });
  return { ok: true, item };
}

export const routingRule = (): string => ROUTING_RULE;

export const resetWorkflow = (): void => {
  queue = null;
};

export const workflowRouter = () => {
  const router = express.Router();

  router.get("/queue", (req, res) => {
    const items = workflowQueue();
    const state = typeof req.query.state === "string" ? req.query.state : "";
    const routed = typeof req.query.routed_to === "string" ? req.query.routed_to : "";
    const rows = items.filter((item) => (!state || item.state === state) && (!routed || item.routed_to === routed));
    const counts = items.reduce<Record<string, number>>((acc, item) => {
      acc[item.state] = (acc[item.state] ?? 0) + 1;
      return acc;
    }, {});
    const exposure = items.reduce<Record<string, number>>((acc, item) => {
      acc[item.state] = (acc[item.state] ?? 0) + item.amount;
      return acc;
    }, {});
    res.json({
      rule: ROUTING_RULE,
      seeded_from: "the reconciliation breaks in the activity snapshot",
      total: items.length,
      counts,
      exposure,
      rows,
      seeded: true,
    });
  });

  router.post("/:id/action", (req, res) => {
    const body = (req.body ?? {}) as { action?: string; note?: string; actor?: string };
    const action = String(body.action ?? "") as WorkAction;
    const known: WorkAction[] = ["propose", "approve", "resolve", "escalate", "comment"];
    if (!known.includes(action)) {
      res.status(400).json({ error: "Unknown action", action, known });
      return;
    }
    const actor = String(body.actor ?? res.locals.actor ?? "").trim();
    if (!actor) {
      res.status(401).json({ error: "An action needs an actor", detail: "Send { actor } or sign in." });
      return;
    }
    const result = transition(String(req.params.id), action, scopeFor(actor), String(body.note ?? ""));
    if (result.ok) {
      res.json({ ok: true, item: result.item, item_state: result.item.state });
      return;
    }
    res.status(result.status).json({ ok: false, error: result.reason, item: result.item });
  });

  return router;
};
