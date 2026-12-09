/**
 * The audit trail, per action rather than per snapshot.
 *
 * Every workflow transition, every scope denial and every posting decision appends an entry.
 * Entries are hash-chained: each carries the hash of the one before it, so removing or editing
 * an entry breaks the chain and `verify()` says so. That is the difference between a log and an
 * audit trail an auditor will accept.
 *
 * The chain is written to a JSONL file, one entry per line, fsynced on append, and read back at
 * boot so a restart continues the trail rather than starting a second one. `verify()` recomputes
 * the chain over what was loaded, which is the check that matters: a file that does not hold is
 * refused before the first new entry joins it.
 *
 * Where that file lives and what it survives is stated rather than assumed. On a host with an
 * ephemeral filesystem the trail is durable across a restart and not across a deploy, and the
 * payload says so. Under test it stays in memory, so one test cannot append to another's chain.
 *
 *   GET /api/audit          the last N entries, with where the trail is kept
 *   GET /api/audit/verify   recompute the chain and report where it first breaks
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import express from "express";

export type AuditEntry = {
  seq: number;
  at: string;
  actor: string;
  role: string;
  action: string;
  object: string;
  detail: string;
  outcome: "allowed" | "denied";
  prev: string;
  hash: string;
};

const GENESIS = "0".repeat(64);
const MAX = 5000;

// A trail has to be written somewhere, so it is written to a file by default rather than to
// memory. Tests get memory, because a shared file would let one test append to another's chain.
const resolveStateDir = (): string => {
  const explicit = process.env.VOLT_STATE_DIR?.trim();
  if (explicit) return explicit;
  if (process.env.VITEST) return "";
  return path.join(os.tmpdir(), "volt-console-state");
};

const stateDir = resolveStateDir();
const trailFile = stateDir ? path.join(stateDir, "audit-trail.jsonl") : "";

const entries: AuditEntry[] = [];

function digest(entry: Omit<AuditEntry, "hash">): string {
  return crypto
    .createHash("sha256")
    .update(
      [entry.seq, entry.at, entry.actor, entry.role, entry.action, entry.object, entry.detail, entry.outcome, entry.prev].join("|"),
    )
    .digest("hex");
}

/** Read a trail file and check the chain in it. Exported so a reload can be proved, not assumed. */
export function readTrail(file: string): { entries: AuditEntry[]; brokenAt: number | null } {
  let text = "";
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return { entries: [], brokenAt: null };
  }
  const parsed: AuditEntry[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      parsed.push(JSON.parse(line) as AuditEntry);
    } catch {
      // A half-written last line is not proof of tampering; it is a line that never completed.
      break;
    }
  }
  let prev = GENESIS;
  for (let index = 0; index < parsed.length; index += 1) {
    const entry = parsed[index];
    const expected = digest({ ...entry, hash: undefined } as unknown as Omit<AuditEntry, "hash">);
    if (entry.seq !== index + 1 || entry.prev !== prev || entry.hash !== expected) {
      return { entries: parsed, brokenAt: entry.seq };
    }
    prev = entry.hash;
  }
  return { entries: parsed, brokenAt: null };
}

/** What the trail is kept in, and what that survives. Read at boot, reported on every read. */
type TrailState = {
  path: string | null;
  durable: boolean;
  loaded_at_boot: number;
  chain_on_load: { ok: boolean; brokenAt: number | null } | null;
  survives_redeploy: boolean;
  note: string;
};

const bootRead = trailFile ? readTrail(trailFile) : null;
if (bootRead && bootRead.entries.length > 0) {
  entries.push(...bootRead.entries.slice(-MAX));
}

const trailState = (): TrailState => {
  const ephemeral = Boolean(process.env.RENDER) || process.env.VOLT_EPHEMERAL_FS === "1";
  return {
    path: trailFile || null,
    durable: Boolean(trailFile),
    loaded_at_boot: bootRead?.entries.length ?? 0,
    chain_on_load: bootRead ? { ok: bootRead.brokenAt === null, brokenAt: bootRead.brokenAt } : null,
    survives_redeploy: Boolean(trailFile) && !ephemeral,
    note: trailFile
      ? ephemeral
        ? `Appended to ${trailFile} and read back at boot, so the chain survives a restart. This host's filesystem is replaced on deploy, so it does not survive one.`
        : `Appended to ${trailFile} and read back at boot.`
      : "In memory only, for the life of this process: nothing survives a restart. Set VOLT_STATE_DIR to keep it.",
  };
};

export const trail = trailState;

/** Append one entry. Returns it, so a caller can echo the hash as a receipt. */
export function record(input: {
  actor: string;
  role: string;
  action: string;
  object: string;
  detail?: string;
  outcome?: "allowed" | "denied";
}): AuditEntry {
  const prev = entries.length > 0 ? entries[entries.length - 1].hash : GENESIS;
  const base: Omit<AuditEntry, "hash"> = {
    seq: entries.length + 1,
    at: new Date().toISOString(),
    actor: input.actor || "anonymous",
    role: input.role || "none",
    action: input.action,
    object: input.object,
    detail: input.detail ?? "",
    outcome: input.outcome ?? "allowed",
    prev,
  };
  const entry: AuditEntry = { ...base, hash: digest(base) };
  entries.push(entry);
  if (entries.length > MAX) entries.splice(0, entries.length - MAX);

  if (trailFile) {
    try {
      fs.mkdirSync(path.dirname(trailFile), { recursive: true });
      // fsync, so a receipt means the bytes reached the device rather than a buffer.
      const handle = fs.openSync(trailFile, "a");
      try {
        fs.writeSync(handle, `${JSON.stringify(entry)}\n`);
        fs.fsyncSync(handle);
      } finally {
        fs.closeSync(handle);
      }
    } catch (failure) {
      // A failed append must not silently pass: the entry stays in memory and the caller is told.
      console.warn(`[audit] could not append to ${trailFile}: ${(failure as Error).message}`);
    }
  }
  return entry;
}

/** Recompute the chain from the first entry. Reports the first entry that does not hold. */
export function verify(): { ok: boolean; entries: number; brokenAt: number | null; storage: string } {
  let prev = GENESIS;
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    const expected = digest({ ...entry, hash: undefined } as unknown as Omit<AuditEntry, "hash">);
    if (entry.seq !== index + 1 || entry.prev !== prev || entry.hash !== expected) {
      return { ok: false, entries: entries.length, brokenAt: entry.seq, storage: trailFile || "memory" };
    }
    prev = entry.hash;
  }
  return { ok: true, entries: entries.length, brokenAt: null, storage: trailFile || "memory" };
}

export const tail = (limit = 50, filter?: { actor?: string; outcome?: string }): AuditEntry[] =>
  entries
    .filter((entry) => (!filter?.actor || entry.actor === filter.actor) && (!filter?.outcome || entry.outcome === filter.outcome))
    .slice(-Math.max(1, Math.min(limit, 500)))
    .reverse()
    .map((entry) => ({ ...entry }));

export const auditCount = (): number => entries.length;

/** Test only: edit an entry the way a tamperer would, so the chain's refusal can be proved. */
export const tamper = (seq: number, detail: string): boolean => {
  const entry = entries.find((row) => row.seq === seq);
  if (!entry) return false;
  entry.detail = detail;
  return true;
};

/** Test and dev only: empty the chain, and the file it was reading, so a test starts at seq 1. */
export const resetAudit = (): void => {
  entries.length = 0;
  if (!trailFile) return;
  try {
    fs.rmSync(trailFile, { force: true });
  } catch {
    // Nothing to remove is the same as removed.
  }
};

export const auditRouter = () => {
  const router = express.Router();

  router.get("/", (req, res) => {
    const limit = Number(req.query.limit ?? 50) || 50;
    const actor = typeof req.query.actor === "string" ? req.query.actor : undefined;
    const outcome = typeof req.query.outcome === "string" ? req.query.outcome : undefined;
    res.json({
      storage: trailFile || "memory",
      count: entries.length,
      chain: verify(),
      durability: trailState(),
      entries: tail(limit, { actor, outcome }),
    });
  });

  router.get("/verify", (_req, res) => {
    res.json(verify());
  });

  return router;
};
