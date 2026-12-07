"""The live dashboard, tested without a warehouse.

The console's Finance Studio reads exactly this payload, so what matters is the
shape it promises: the flow rows keep their posting rule (`rule_dr` → `rule_cr`),
counts coerce from whatever the driver returned, and a gate set that cannot be
read becomes a FAIL gate instead of a missing section. The cache is tested for
the two things a caller relies on: it reuses the last read, and a refresh
always rebuilds.
"""
from __future__ import annotations

import pytest

from volt_ledger import dashboard
from volt_ledger.release import Statement


COVERAGE_ROWS = [
    ("PRD-01", "Lending", "Retail", 12, "Temenos", 1400, 2200, 9, 6, "POSTED", "posts"),
    ("PRD-14", "Payments", "Corporate", 4, "", 0, 0, 0, 0, "NO_INSTRUMENTS", "not in this book"),
]
FLOW_ROWS = [
    ("Murex MX.3", "DER_SETTLE", "Derivative settlement / VM", "110140", "130110",
     "FPR-A043", "Product Control & Valuation", "Trading & Derivatives", "Settlement",
     "110140", "Due from banks - nostro", "Cash & balances with banks", "corporate", "PRD-21", 130, 356654.0),
    ("Murex MX.3", "DER_SETTLE", "Derivative settlement / VM", "110140", "130110",
     "FPR-A043", "Product Control & Valuation", "Trading & Derivatives", "Settlement",
     "130110", "Derivative assets - trading", "Trading & derivative assets", None, None, 130, 0.0),
]
TOTAL_ROW = [(8731, 16317, 900, 64, 315, 83, 12)]
GATE_ROWS = [("a gate", "PASS", "holds")]


class FakeExecutor:
    """Answers each statement by the table it names, and can fail on demand."""

    def __init__(self, *, fail: set[str] | None = None) -> None:
        self.calls: list[str] = []
        self.fail = fail or set()

    def __call__(self, statement: Statement) -> list[tuple]:
        sql = statement.sql if hasattr(statement, "sql") else str(statement)
        for marker, rows in (
            ("prd_coverage", COVERAGE_ROWS),
            ("ops_ledger_category_gaps", []),
            ("journal_entry_line l", FLOW_ROWS),
            ("(SELECT count(*) FROM workspace.registry_r2r.journal_entry) journals", TOTAL_ROW),
            ("registry_gaap.fact_gaap_delta", [(28, 28)]),
            ("fact_consolidation_run", []),
            ("fact_close_task", []),
        ):
            if marker in sql:
                if marker in self.fail:
                    raise RuntimeError("statement failed")
                self.calls.append(marker)
                return rows
        if "gate_results" in sql:
            for name in self.fail:
                if name in sql:
                    raise RuntimeError("statement failed")
            self.calls.append("gates")
            return GATE_ROWS
        self.calls.append("other")
        return []


def test_flows_keep_the_posting_rule_the_graph_draws():
    payload = dashboard.build(FakeExecutor())
    flows = payload["lineage"]["flows"]
    assert len(flows) == 2
    assert flows[0]["rule_dr"] == "110140" and flows[0]["rule_cr"] == "130110"
    # The five lineage columns come straight through; nothing is renamed scene-side.
    assert flows[0]["src"] == "Murex MX.3"
    assert flows[0]["arc"] == "DER_SETTLE"
    assert flows[0]["fpr"] == "FPR-A043"
    assert flows[0]["account"] == "110140"
    assert flows[0]["fs_line"] == "Cash & balances with banks"
    # A null segment or product is labelled, not dropped: the console filters on it.
    assert flows[1]["segment"] == "unassigned" and flows[1]["product"] == "unassigned"
    assert flows[1]["journals"] == 130 and flows[1]["dr"] == 0.0


def test_counts_and_domains_come_from_the_row_itself():
    payload = dashboard.build(FakeExecutor())
    assert payload["source"] == "warehouse"
    assert payload["coverage"]["products_total"] == 2
    assert payload["coverage"]["posted"] == 1
    assert payload["coverage"]["uninstantiated"] == 1
    assert payload["lineage"]["journals"] == 8731
    assert payload["lineage"]["accounts"] == 83
    assert payload["lineage"]["domains"] == ["Product Control & Valuation"]
    assert payload["gaap"]["totals"] == {"rules": 28, "material_rules": 28}


def test_an_unreadable_gate_set_is_a_failing_gate():
    failing = FakeExecutor(fail={"ops_r2r_gate_results", "prd_coverage"})
    with pytest.raises(RuntimeError):
        dashboard.build(failing)

    payload = dashboard.build(FakeExecutor(fail={"ops_r2r_gate_results"}))
    gates = payload["r2r"]["gates"]
    assert gates == [{"gate": "gate results not available", "status": "FAIL", "detail": "RuntimeError"}]
    # Every other gate set still read.
    assert payload["close"]["gates"][0]["status"] == "PASS"


def test_an_unreadable_gaap_total_says_so_instead_of_zeroing_silently():
    payload = dashboard.build(FakeExecutor(fail={"registry_gaap.fact_gaap_delta"}))
    assert payload["gaap"]["totals"]["rules"] == 0
    assert payload["gaap"]["totals"]["error"] == "statement failed"


def test_the_cache_reuses_a_read_and_refresh_always_rebuilds():
    executor = FakeExecutor()
    cache = dashboard.Cache(ttl_seconds=30)

    first, built = cache.get(executor)
    assert built is True and first["source"] == "warehouse"
    assert "build_seconds" in first

    second, built_again = cache.get(executor)
    assert built_again is False and second is first
    assert len([c for c in executor.calls if c == "prd_coverage"]) == 1

    third, forced = cache.get(executor, refresh=True)
    assert forced is True and third is not first
    assert len([c for c in executor.calls if c == "prd_coverage"]) == 2


def test_a_zero_ttl_never_serves_a_stale_read():
    executor = FakeExecutor()
    cache = dashboard.Cache(ttl_seconds=0)
    cache.get(executor)
    _, built = cache.get(executor)
    assert built is True
