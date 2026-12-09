/**
 * Who can see what, and who can do what.
 *
 * A role carries two things: the lines of business it may read, and the workflow actions it may
 * take. Both are enforced on the server. The browser is never sent a row the caller may not see,
 * so hiding a column in the client is not what makes this work.
 *
 * Agents are actors too, and deliberately weaker than people: an agent may propose and comment,
 * never approve, resolve or post. That is the segregation of duties this build was missing.
 *
 * `knowledge/access/roles.json` is the configuration. A user with no row falls to
 * `default_role`, which is the narrowest role, not the widest: an unknown caller gets less, not
 * more, and the conversation about who they are happens afterwards.
 *
 *   GET /api/access/me   the caller's role, the lines of business it may read, its actions
 */
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { fileURLToPath } from "node:url";

const DATA_FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "knowledge/access/roles.json",
);

export type Action = "propose" | "comment" | "approve" | "resolve" | "escalate";

export type RoleConfig = { label: string; lobs: string[]; can: Action[] };
export type AgentConfig = { label: string; can: Action[] };

export type AccessConfig = {
  note: string;
  default_role: string;
  roles: Record<string, RoleConfig>;
  users: Record<string, string>;
  agents: Record<string, AgentConfig>;
};

export type Scope = {
  actor: string;
  role: string;
  label: string;
  kind: "person" | "agent";
  lobs: string[];
  can: Action[];
  /** True when the caller fell to the default role rather than being recognised. */
  unrecognised: boolean;
};

let config: AccessConfig | null = null;

function load(): AccessConfig {
  if (config) return config;
  try {
    config = JSON.parse(fs.readFileSync(DATA_FILE, "utf8")) as AccessConfig;
  } catch (failure) {
    console.warn(`[access] roles not loaded (${(failure as Error).message}); falling back to no access`);
    config = {
      note: "roles.json could not be read: every caller gets the narrowest role",
      default_role: "none",
      roles: { none: { label: "No role", lobs: [], can: [] } },
      users: {},
      agents: {},
    };
  }
  return config;
}

/** The scope a named actor works under. Agents resolve through the agents table. */
export function scopeFor(actor: string | undefined): Scope {
  const data = load();
  const name = (actor ?? "").trim();

  if (name.startsWith("agent:")) {
    const agent = data.agents[name];
    return {
      actor: name,
      role: "agent",
      label: agent?.label ?? `Unregistered agent ${name}`,
      kind: "agent",
      lobs: [],
      can: agent?.can ?? ["propose"],
      unrecognised: !agent,
    };
  }

  const roleKey = data.users[name] ?? data.default_role;
  const role = data.roles[roleKey] ?? data.roles[data.default_role];
  if (!role) {
    return { actor: name || "anonymous", role: "none", label: "No role", kind: "person", lobs: [], can: [], unrecognised: true };
  }
  return {
    actor: name || "anonymous",
    role: roleKey,
    label: role.label,
    kind: "person",
    lobs: role.lobs,
    can: role.can,
    unrecognised: !data.users[name],
  };
}

export const can = (scope: Scope, action: Action): boolean => scope.can.includes(action);

/**
 * The actor a write is recorded and checked under. A signed-in session always wins: a name in the request body or the
 * X-Volt-Actor header is only a claim, and a claim may not override who signed in (otherwise an analyst could approve
 * as the CFO). With no session (shared-token mode) the claim is all there is, and the screen labels it as a claim.
 */
export function actorFor(locals: Record<string, unknown>, claimed?: unknown): string {
  if (locals.actorSource === "session") return String(locals.actor ?? "").trim();
  return String(claimed ?? locals.actor ?? "").trim();
}

/** May this scope read a row in that line of business? */
export const mayRead = (scope: Scope, lob: string | undefined): boolean => {
  if (!lob) return true;
  if (scope.lobs.includes("*")) return true;
  return scope.lobs.includes(lob);
};

/** Filter rows to what the scope may read. The count that comes back is the honest one. */
export function scoped<T extends { lob?: string }>(scope: Scope, rows: T[]): T[] {
  return rows.filter((row) => mayRead(scope, row.lob));
}

export const accessConfig = (): AccessConfig => load();

export const accessRouter = () => {
  const router = express.Router();
  router.get("/me", (req, res) => {
    const actor = (res.locals.actor as string | undefined) ?? (req.headers["x-volt-actor"] as string | undefined);
    const source = (res.locals.actorSource as string | undefined) ?? (actor ? "claimed" : "none");
    const scope = scopeFor(actor);
    const data = load();
    res.json({
      ...scope,
      identity: source,
      note: load().note,
      actors: [
        ...Object.keys(data.users).map((name) => ({ id: name, label: `${name} · ${data.roles[data.users[name]]?.label ?? "unmapped role"}`, kind: "person" })),
        ...Object.keys(data.agents).map((name) => ({ id: name, label: `${data.agents[name].label}`, kind: "agent" })),
      ],
      availableRoles: Object.entries(load().roles).map(([key, role]) => ({
        key,
        label: role.label,
        lobs: role.lobs,
        can: role.can,
      })),
    });
  });
  return router;
};
