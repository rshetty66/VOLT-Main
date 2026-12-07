"""The approval chain, tested where it can actually be broken.

Each test is a control a reviewer would ask about: can the preparer approve
their own work, can an unapproved entry be released, can a released entry be
posted twice, can a wrong entry be edited in place instead of reversed.
"""
from __future__ import annotations

import pytest

from volt_ledger import adjustments as adj
from volt_ledger.adjustments import AdjLine, AdjustError
from volt_ledger.release import Statement, plan, release_to_databricks
from volt_ledger.store import Store


PREPARER = "user:priya"
APPROVER = "user:daniel"

LINES = [
    AdjLine("150210", "E001", "retail", "PRD-05", debit_minor=125_000_00),
    AdjLine("510100", "E001", "retail", "PRD-05", credit_minor=125_000_00),
]


@pytest.fixture()
def cur():
    store = Store()
    with store.transaction() as c:
        adj.ensure_schema(c)
        yield c


def draft(cur, **overrides):
    args = dict(level="instrument", period="2026-03", product="PRD-05",
                reason_code="ECL_MOVEMENT", rationale="Stage 2 migration on the March book",
                actor=PREPARER, instrument_id="PRD-05-00001", arc_id="ECL_BUILD",
                lines=LINES)
    args.update(overrides)
    return adj.prepare(cur, **args)


def test_prepare_creates_a_balanced_draft(cur):
    request = draft(cur)
    assert request.status == "DRAFT"
    assert len(request.lines) == 2
    assert sum(l.debit_minor for l in request.lines) == sum(l.credit_minor for l in request.lines)


def test_an_unbalanced_request_is_refused(cur):
    with pytest.raises(AdjustError) as error:
        draft(cur, lines=[AdjLine("150210", "E001", "retail", "PRD-05", debit_minor=100),
                          AdjLine("510100", "E001", "retail", "PRD-05", credit_minor=90)])
    assert error.value.code == "unbalanced"


def test_a_one_line_or_zero_request_is_refused(cur):
    with pytest.raises(AdjustError):
        draft(cur, lines=[AdjLine("150210", "E001", "retail", "PRD-05", debit_minor=100)])
    with pytest.raises(AdjustError):
        draft(cur, lines=[AdjLine("150210", "E001", "retail", "PRD-05"),
                          AdjLine("510100", "E001", "retail", "PRD-05")])


def test_the_preparer_cannot_approve_their_own_adjustment(cur):
    request = draft(cur)
    adj.submit(cur, request.adj_id, PREPARER)
    with pytest.raises(AdjustError) as error:
        adj.approve(cur, request.adj_id, PREPARER)
    assert error.value.code == "four_eyes"
    assert adj.get(cur, request.adj_id).status == "SUBMITTED"


def test_a_second_person_approves_and_is_recorded(cur):
    request = draft(cur)
    adj.submit(cur, request.adj_id, PREPARER)
    approved = adj.approve(cur, request.adj_id, APPROVER, "stage evidence attached")
    assert approved.status == "APPROVED"
    assert approved.approved_by == APPROVER
    trail = adj.transitions(cur, request.adj_id)
    assert [t["to_status"] for t in trail] == ["DRAFT", "SUBMITTED", "APPROVED"]
    assert all(t["evidence_id"] for t in trail)


def test_an_unapproved_request_cannot_be_released(cur):
    request = draft(cur)
    with pytest.raises(AdjustError) as error:
        adj.release(cur, request.adj_id, APPROVER, publish=lambda r: "JE-1")
    assert error.value.code == "bad_status"


def test_release_requires_a_writer_so_it_cannot_claim_a_posting(cur):
    request = draft(cur)
    adj.submit(cur, request.adj_id, PREPARER)
    adj.approve(cur, request.adj_id, APPROVER)
    with pytest.raises(AdjustError) as error:
        adj.release(cur, request.adj_id, APPROVER)
    assert error.value.code == "no_publisher"


def test_the_preparer_cannot_release_their_own_adjustment(cur):
    request = draft(cur)
    adj.submit(cur, request.adj_id, PREPARER)
    adj.approve(cur, request.adj_id, APPROVER)
    with pytest.raises(AdjustError) as error:
        adj.release(cur, request.adj_id, PREPARER, publish=lambda r: "JE-9")
    assert error.value.code == "four_eyes"


def test_a_released_adjustment_records_its_journal_once(cur):
    request = draft(cur)
    adj.submit(cur, request.adj_id, PREPARER)
    adj.approve(cur, request.adj_id, APPROVER)
    released = adj.release(cur, request.adj_id, APPROVER, publish=lambda r: "JE-4821")
    assert released.status == "RELEASED"
    assert released.journal_ref == "JE-4821"
    with pytest.raises(AdjustError) as error:
        adj.release(cur, request.adj_id, APPROVER, publish=lambda r: "JE-9999")
    assert error.value.code == "bad_status"


def test_rejection_needs_a_reason_and_ends_the_request(cur):
    request = draft(cur)
    adj.submit(cur, request.adj_id, PREPARER)
    with pytest.raises(AdjustError) as error:
        adj.reject(cur, request.adj_id, APPROVER, "no")
    assert error.value.code == "weak_reason"
    rejected = adj.reject(cur, request.adj_id, APPROVER, "evidence pack is missing the stage report")
    assert rejected.status == "REJECTED"
    with pytest.raises(AdjustError):
        adj.approve(cur, request.adj_id, APPROVER)


def test_a_locked_period_refuses_new_releases(cur):
    request = draft(cur)
    adj.submit(cur, request.adj_id, PREPARER)
    adj.approve(cur, request.adj_id, APPROVER)
    cur.execute("INSERT INTO period_lock_event (period, action, actor, reason, evidence_id) "
                "VALUES ('2026-03', 'lock', 'user:controller', 'close signed off', 'E000001')")
    with pytest.raises(AdjustError) as error:
        adj.release(cur, request.adj_id, APPROVER, publish=lambda r: "JE-1")
    assert error.value.code == "period_locked"


def test_a_reversal_is_a_new_request_through_the_chain(cur):
    request = draft(cur)
    adj.submit(cur, request.adj_id, PREPARER)
    adj.approve(cur, request.adj_id, APPROVER)
    adj.release(cur, request.adj_id, APPROVER, publish=lambda r: "JE-77")

    reversal = adj.reverse(cur, request.adj_id, PREPARER, "stage reassessed to stage 1")
    assert reversal.status == "DRAFT"
    assert reversal.reverses == request.adj_id
    sides = [(l.debit_minor, l.credit_minor) for l in reversal.lines]
    assert sides == [(0, 125_000_00), (125_000_00, 0)]
    with pytest.raises(AdjustError) as error:
        adj.reverse(cur, request.adj_id, PREPARER, "trying to reverse twice")
    assert error.value.code == "already_reversed"


def test_an_unreleased_adjustment_cannot_be_reversed(cur):
    request = draft(cur)
    with pytest.raises(AdjustError) as error:
        adj.reverse(cur, request.adj_id, PREPARER, "nothing to reverse yet")
    assert error.value.code == "bad_status"


def test_the_plan_carries_the_adjustment_id_and_rebuilds_the_trial_balance(cur):
    request = draft(cur)
    adj.submit(cur, request.adj_id, PREPARER)
    adj.approve(cur, request.adj_id, APPROVER)
    request = adj.get(cur, request.adj_id)

    statements = plan(request, period_id=3, period_end="2026-03-31", entity_ids={"E001": 5},
                      journal_id=9001, first_line_id=18001)
    journal_insert, line_a, line_b, fact_insert, rebuild = statements
    assert "journal_entry" in journal_insert.sql
    assert request.adj_id in journal_insert.params  # idempotency key rides on the entry
    assert request.approved_by in fact_insert.params
    assert line_a.params[3] == "150210" and line_b.params[3] == "510100"
    assert "trial_balance" in rebuild.sql


def test_the_writer_is_idempotent_on_a_second_call(cur):
    request = draft(cur)
    adj.submit(cur, request.adj_id, PREPARER)
    adj.approve(cur, request.adj_id, APPROVER)
    request = adj.get(cur, request.adj_id)

    executed: list[Statement] = []

    def executor(statement: Statement):
        executed.append(statement)
        if "WHERE subledger_transaction_reference" in statement.sql:
            return [("4821",)] if executed.count(statement) > 1 else []
        if "accounting_period WHERE period_name" in statement.sql:
            return [("2026-03", 3, "2026-03-31")]
        if "legal_entity WHERE legal_entity_code" in statement.sql:
            return [("E001", 5)]
        if "max(journal_entry_id)" in statement.sql:
            return [(4840,)]
        if "max(journal_entry_line_id)" in statement.sql:
            return [(17200,)]
        return []

    reference = release_to_databricks(request, executor)
    assert reference == "JE-4841"
    assert any("INSERT INTO" in s.sql and "journal_entry " in s.sql for s in executed)
    assert any("trial_balance" in s.sql for s in executed)

    # Second call finds the entry it already wrote and writes nothing else.
    writes_before = len([s for s in executed if s.sql.strip().startswith("INSERT")])
    again = release_to_databricks(request, executor)
    writes_after = len([s for s in executed if s.sql.strip().startswith("INSERT")])
    assert again == "JE-4821"
    assert writes_after == writes_before
