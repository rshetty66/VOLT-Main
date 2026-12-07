"""Adjustment requests and their approval chain.

The brain does not post to a client's ledger. What it can do is carry an
adjustment through a chain that a reviewer can audit:

    DRAFT -> SUBMITTED -> APPROVED -> RELEASED
                       \\-> REJECTED

    RELEASED -> (reversal request, itself DRAFT, itself approved)

Rules, all enforced here rather than in a UI:

  * four eyes: the person who approved is never the person who prepared, and
    the person who releases for the last time is never the preparer either
  * content is immutable once submitted. A wrong draft is rejected and replaced;
    a wrong posted entry is reversed. Editing an approved entry in place is how
    audit trails die
  * only a balanced request can be submitted, and only a request with at least
    two lines
  * release is the single write path outward, it happens once, and it refuses a
    locked period
  * every transition writes an evidence record in the same transaction as the
    state change, so a missing record means a missing change

The outward write is injected (`publish`), so the chain is testable without a
warehouse and the service cannot claim a release it did not perform.
"""
from __future__ import annotations

import re
import sqlite3
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Callable, Sequence

from .evidence import write_evidence

STATUSES = ("DRAFT", "SUBMITTED", "APPROVED", "REJECTED", "RELEASED")
PERIOD = re.compile(r"[0-9]{4}-(0[1-9]|1[0-2])")
ACCOUNT = re.compile(r"[0-9]{6}")
PRODUCT = re.compile(r"(PRD-[0-9]{2}|GL)")
REASON_CODES = ("INSTRUMENT_VALUATION", "ACCRUAL", "RECLASS", "ECL_MOVEMENT", "FX_REVALUATION",
                "GAAP_DELTA", "ERROR_CORRECTION", "CUTOFF", "OTHER")

MIN_REJECT_REASON = 10


class AdjustError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(f"{code}: {message}")
        self.code = code


@dataclass(frozen=True)
class AdjLine:
    account: str
    entity: str
    segment: str
    product: str
    debit_minor: int = 0
    credit_minor: int = 0

    @property
    def amount(self) -> int:
        return self.debit_minor or self.credit_minor


@dataclass(frozen=True)
class AdjRequest:
    adj_id: str
    level: str
    period: str
    product: str
    instrument_id: str | None
    arc_id: str | None
    reason_code: str
    rationale: str
    currency: str
    prepared_by: str
    status: str
    approved_by: str | None
    reverses: str | None
    journal_ref: str | None
    lines: Sequence[AdjLine]


SCHEMA_STATEMENTS = (
    """CREATE TABLE IF NOT EXISTS adj_request (
  adj_id TEXT PRIMARY KEY,
  level TEXT NOT NULL CHECK (level IN ('instrument','gl')),
  period TEXT NOT NULL,
  product TEXT NOT NULL,
  instrument_id TEXT,
  arc_id TEXT,
  reason_code TEXT NOT NULL,
  rationale TEXT NOT NULL,
  currency TEXT NOT NULL,
  prepared_by TEXT NOT NULL,
  status TEXT NOT NULL,
  approved_by TEXT,
  approved_at TEXT,
  reverses TEXT,
  journal_ref TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);""",
    """CREATE TABLE IF NOT EXISTS adj_request_line (
  adj_id TEXT NOT NULL,
  line_no INTEGER NOT NULL,
  account TEXT NOT NULL,
  entity TEXT NOT NULL,
  segment TEXT NOT NULL,
  product TEXT NOT NULL,
  debit_minor INTEGER NOT NULL CHECK (debit_minor >= 0),
  credit_minor INTEGER NOT NULL CHECK (credit_minor >= 0),
  CHECK ((debit_minor > 0) <> (credit_minor > 0)),
  PRIMARY KEY (adj_id, line_no)
);""",
    """CREATE TABLE IF NOT EXISTS adj_rebuild_pending (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  adj_id TEXT NOT NULL,
  at TEXT NOT NULL
);""",
    """CREATE TABLE IF NOT EXISTS adj_transition (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  adj_id TEXT NOT NULL,
  from_status TEXT NOT NULL,
  to_status TEXT NOT NULL,
  actor TEXT NOT NULL,
  note TEXT,
  evidence_id TEXT NOT NULL,
  at TEXT NOT NULL
);""",
)



def _cursor(target) -> sqlite3.Cursor:
    """Accepts a Store or a cursor: the API holds a Store, the tests hold a cursor."""
    return target if hasattr(target, "execute") else target.conn


def ensure_schema(cur) -> None:
    """One statement at a time: executescript would commit the caller's transaction."""
    cur = _cursor(cur)
    for statement in SCHEMA_STATEMENTS:
        cur.execute(statement)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _next_id(cur: sqlite3.Cursor) -> str:
    row = cur.execute("SELECT count(*) FROM adj_request").fetchone()
    return f"ADJ-{row[0] + 1:05d}"


def _transition(cur: sqlite3.Cursor, adj_id: str, frm: str, to: str, actor: str,
                note: str | None) -> str:
    evidence = write_evidence(
        cur, "adjustment_transition",
        {"adj_id": adj_id, "from": frm, "to": to, "actor": actor, "note": note},
        {"status": to}, [], actor)
    cur.execute(
        "INSERT INTO adj_transition (adj_id, from_status, to_status, actor, note, evidence_id, at) "
        "VALUES (?,?,?,?,?,?,?)", (adj_id, frm, to, actor, note, evidence.evidence_id, _now()))
    return evidence.evidence_id


def _period_locked(cur: sqlite3.Cursor, period: str) -> bool:
    row = cur.execute(
        "SELECT action FROM period_lock_event WHERE period = ? ORDER BY seq DESC LIMIT 1",
        (period,)).fetchone()
    return bool(row) and row[0] == "lock"


def _load(cur: sqlite3.Cursor, adj_id: str) -> AdjRequest:
    row = cur.execute(
        "SELECT adj_id, level, period, product, instrument_id, arc_id, reason_code, rationale, "
        "currency, prepared_by, status, approved_by, reverses, journal_ref "
        "FROM adj_request WHERE adj_id = ?",
        (adj_id,)).fetchone()
    if not row:
        raise AdjustError("not_found", f"no adjustment {adj_id}")
    lines = [AdjLine(r[0], r[1], r[2], r[3], int(r[4]), int(r[5])) for r in cur.execute(
        "SELECT account, entity, segment, product, debit_minor, credit_minor "
        "FROM adj_request_line WHERE adj_id = ? ORDER BY line_no", (adj_id,))]
    return AdjRequest(*row[:14], lines=lines)


def get(cur, adj_id: str) -> AdjRequest:
    return _load(_cursor(cur), adj_id)


def pending_rebuilds(cur) -> list[dict]:
    """Releases that changed the ledger since the last reconcile."""
    cur = _cursor(cur)
    return [{"adj_id": r[0], "at": r[1]} for r in cur.execute(
        "SELECT adj_id, at FROM adj_rebuild_pending ORDER BY seq")]


def clear_rebuilds(cur) -> int:
    cur = _cursor(cur)
    pending = cur.execute("SELECT count(*) FROM adj_rebuild_pending").fetchone()[0]
    cur.execute("DELETE FROM adj_rebuild_pending")
    return int(pending)


def list_requests(cur, status: str | None = None) -> list[dict]:
    cur = _cursor(cur)
    sql = ("SELECT adj_id, level, period, product, reason_code, rationale, prepared_by, status, "
           "reverses, journal_ref, updated_at FROM adj_request")
    args: tuple = ()
    if status:
        sql += " WHERE status = ?"
        args = (status,)
    sql += " ORDER BY adj_id"
    keys = ("adj_id", "level", "period", "product", "reason_code", "rationale",
            "prepared_by", "status", "reverses", "journal_ref", "updated_at")
    return [dict(zip(keys, r)) for r in cur.execute(sql, args)]


def transitions(cur, adj_id: str) -> list[dict]:
    cur = _cursor(cur)
    keys = ("adj_id", "from_status", "to_status", "actor", "note", "evidence_id", "at")
    return [dict(zip(keys, r)) for r in cur.execute(
        "SELECT adj_id, from_status, to_status, actor, note, evidence_id, at "
        "FROM adj_transition WHERE adj_id = ? ORDER BY seq", (adj_id,))]


def _validate(level: str, period: str, product: str, reason_code: str, rationale: str,
              instrument_id: str | None, lines: Sequence[AdjLine]) -> None:
    if level not in ("instrument", "gl"):
        raise AdjustError("bad_level", "level must be instrument or gl")
    if not PERIOD.fullmatch(period or ""):
        raise AdjustError("bad_period", "period must be YYYY-MM")
    if not PRODUCT.fullmatch(product or ""):
        raise AdjustError("bad_product", "product must be PRD-NN or GL")
    if reason_code not in REASON_CODES:
        raise AdjustError("bad_reason", f"reason_code must be one of {', '.join(REASON_CODES)}")
    if len((rationale or "").strip()) < 12:
        raise AdjustError("weak_rationale", "rationale must say why, in at least 12 characters")
    if level == "instrument" and not instrument_id:
        raise AdjustError("no_instrument", "an instrument-level adjustment names its instrument")
    if len(lines) < 2:
        raise AdjustError("too_few_lines", "an adjustment needs at least two lines")
    for line in lines:
        if not ACCOUNT.fullmatch(line.account):
            raise AdjustError("bad_account", f"account {line.account} is not a six-digit code")
        if (line.debit_minor > 0) == (line.credit_minor > 0):
            raise AdjustError("bad_line", "each line is either a debit or a credit, not both or neither")
        if line.debit_minor < 0 or line.credit_minor < 0:
            raise AdjustError("bad_line", "amounts are positive; the side carries the sign")
    debit = sum(l.debit_minor for l in lines)
    credit = sum(l.credit_minor for l in lines)
    if debit != credit:
        raise AdjustError("unbalanced", f"debits {debit} do not equal credits {credit}")
    if debit == 0:
        raise AdjustError("zero", "an adjustment of zero changes nothing")


def prepare(cur, *, level: str, period: str, product: str, reason_code: str,
            rationale: str, actor: str, instrument_id: str | None = None,
            arc_id: str | None = None, currency: str = "CAD",
            lines: Sequence[AdjLine], reverses: str | None = None) -> AdjRequest:
    cur = _cursor(cur)
    if not actor:
        raise AdjustError("no_actor", "an adjustment names the person who prepared it")
    _validate(level, period, product, reason_code, rationale, instrument_id, lines)
    if _period_locked(cur, period):
        raise AdjustError("period_locked", f"period {period} is locked")
    adj_id = _next_id(cur)
    now = _now()
    cur.execute(
        "INSERT INTO adj_request (adj_id, level, period, product, instrument_id, arc_id, reason_code, "
        "rationale, currency, prepared_by, status, approved_by, approved_at, reverses, journal_ref, "
        "created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (adj_id, level, period, product, instrument_id, arc_id, reason_code, rationale.strip(),
         currency, actor, "DRAFT", None, None, reverses, None, now, now))
    for number, line in enumerate(lines, start=1):
        cur.execute(
            "INSERT INTO adj_request_line (adj_id, line_no, account, entity, segment, product, "
            "debit_minor, credit_minor) VALUES (?,?,?,?,?,?,?,?)",
            (adj_id, number, line.account, line.entity, line.segment, line.product,
             line.debit_minor, line.credit_minor))
    _transition(cur, adj_id, "NONE", "DRAFT", actor, None)
    return _load(cur, adj_id)


def submit(cur, adj_id: str, actor: str, note: str | None = None) -> AdjRequest:
    cur = _cursor(cur)
    request = _load(cur, adj_id)
    if request.status != "DRAFT":
        raise AdjustError("bad_status", f"{adj_id} is {request.status}, not DRAFT")
    if _period_locked(cur, request.period):
        raise AdjustError("period_locked", f"period {request.period} is locked")
    cur.execute("UPDATE adj_request SET status='SUBMITTED', updated_at=? WHERE adj_id=?",
                (_now(), adj_id))
    _transition(cur, adj_id, "DRAFT", "SUBMITTED", actor, note)
    return _load(cur, adj_id)


def approve(cur, adj_id: str, actor: str, note: str | None = None) -> AdjRequest:
    cur = _cursor(cur)
    request = _load(cur, adj_id)
    if request.status != "SUBMITTED":
        raise AdjustError("bad_status", f"{adj_id} is {request.status}, not SUBMITTED")
    if actor == request.prepared_by:
        raise AdjustError("four_eyes", "the preparer cannot approve their own adjustment")
    now = _now()
    cur.execute("UPDATE adj_request SET status='APPROVED', approved_by=?, approved_at=?, "
                "updated_at=? WHERE adj_id=?", (actor, now, now, adj_id))
    _transition(cur, adj_id, "SUBMITTED", "APPROVED", actor, note)
    return _load(cur, adj_id)


def reject(cur, adj_id: str, actor: str, reason: str) -> AdjRequest:
    cur = _cursor(cur)
    request = _load(cur, adj_id)
    if request.status not in ("DRAFT", "SUBMITTED"):
        raise AdjustError("bad_status", f"{adj_id} is {request.status}; only a draft or submission is rejected")
    if len((reason or "").strip()) < MIN_REJECT_REASON:
        raise AdjustError("weak_reason", f"a rejection says why, in at least {MIN_REJECT_REASON} characters")
    cur.execute("UPDATE adj_request SET status='REJECTED', updated_at=? WHERE adj_id=?",
                (_now(), adj_id))
    _transition(cur, adj_id, request.status, "REJECTED", actor, reason.strip())
    return _load(cur, adj_id)


def release(cur, adj_id: str, actor: str,
            publish: Callable[[AdjRequest], str] | None = None) -> AdjRequest:
    cur = _cursor(cur)
    """The one outward write. `publish` returns the journal reference it created."""
    request = _load(cur, adj_id)
    if request.status != "APPROVED":
        raise AdjustError("bad_status", f"{adj_id} is {request.status}; only an approved request is released")
    if actor == request.prepared_by:
        raise AdjustError("four_eyes", "the preparer cannot release their own adjustment")
    if _period_locked(cur, request.period):
        raise AdjustError("period_locked", f"period {request.period} is locked")
    if not request.approved_by:
        raise AdjustError("no_approver", f"{adj_id} carries no approver, so it cannot be released")
    if publish is None:
        raise AdjustError("no_publisher", "no outward writer is configured, so nothing is released")
    reference = publish(request)
    if not reference:
        raise AdjustError("no_reference", "the writer returned no journal reference; nothing is released")
    now = _now()
    cur.execute("UPDATE adj_request SET status='RELEASED', journal_ref=?, updated_at=? WHERE adj_id=?",
                (reference, now, adj_id))
    cur.execute("INSERT INTO adj_rebuild_pending (adj_id, at) VALUES (?, ?)", (adj_id, now))
    _transition(cur, adj_id, "APPROVED", "RELEASED", actor, reference)
    return _load(cur, adj_id)


def reverse(cur, adj_id: str, actor: str, reason: str) -> AdjRequest:
    cur = _cursor(cur)
    """A reversal is a new request with negated lines: it goes through the chain too."""
    original = _load(cur, adj_id)
    if original.status != "RELEASED":
        raise AdjustError("bad_status", f"{adj_id} is {original.status}; only a released entry is reversed")
    if len((reason or "").strip()) < MIN_REJECT_REASON:
        raise AdjustError("weak_reason", "a reversal says why, in at least 10 characters")
    already = cur.execute("SELECT adj_id FROM adj_request WHERE reverses = ?", (adj_id,)).fetchone()
    if already:
        raise AdjustError("already_reversed", f"{adj_id} is already reversed by {already[0]}")
    mirrored = [AdjLine(l.account, l.entity, l.segment, l.product, l.credit_minor, l.debit_minor)
                for l in original.lines]
    return prepare(cur, level=original.level, period=original.period, product=original.product,
                   reason_code="ERROR_CORRECTION",
                   rationale=f"Reversal of {adj_id}: {reason.strip()}", actor=actor,
                   instrument_id=original.instrument_id, arc_id=original.arc_id,
                   currency=original.currency, lines=mirrored, reverses=adj_id)
