"""Finance information model: lineage from GL balance to instrument, and adjustments at both levels."""
from __future__ import annotations

import sqlite3

import pytest

from volt_ledger import fim
from volt_ledger.fim import FimError
from volt_ledger.mapping import record_review_decision
from volt_ledger.ontology import load_ontology
from volt_ledger.store import Store


@pytest.fixture(scope="module")
def model() -> Store:
    """One loaded model for the whole module: the synthetic FSDM build costs tens of seconds."""
    s = Store(":memory:")
    load_ontology(s)
    s.first_load = fim.load_information_model(s)
    return s


def mortgage_in_stage3(s: Store) -> dict:
    t = fim.trace_gl_balance(s, "1030", {"product": "MRTG", "credit_stage": "3"})
    return t["instruments"][0]


def test_loading_is_idempotent_and_recorded(model):
    a = model.first_load
    b = fim.load_information_model(model)
    assert a["created"] and not b["created"] and a["dataset_id"] == b["dataset_id"]
    assert a["contracts"] == 5146 and model.count("fim_dataset") == 1
    with pytest.raises(FimError, match="unknown_dataset"):
        fim.load_information_model(model, "client.xlsx")


def test_tools_refuse_before_the_model_is_loaded(store):
    with pytest.raises(FimError, match="no_dataset"):
        fim.trace_gl_balance(store, "1030")


def test_every_instrument_backed_and_ifrs17_balance_ties_to_the_cent(model):
    r = fim.reconcile(model)
    assert r["balances_checked"] == 186 and r["ties"] == 186 and r["breaks"] == []


def test_a_loan_balance_traces_to_its_contracts(model):
    t = fim.trace_gl_balance(model, "1030", {"business_line": "BL01"})
    assert t["backing"] == "instrument" and t["status"] == "ties"
    assert t["gl_minor"] == t["from_instruments_minor"] == sum(c["amount_minor"] for c in
                                                                fim.trace_gl_balance(model, "1030", {"business_line": "BL01"}, top=10_000)["instruments"])
    assert t["untraced_minor"] == 0 and len(t["instruments"]) == 20 and t["instrument_count"] == 1050
    assert all(c["via"] == ["position CARRYING x 1"] for c in t["instruments"])


def test_insurance_liabilities_trace_to_ifrs17_groups(model):
    t = fim.trace_gl_balance(model, "2040")
    assert t["backing"] == "ifrs17_group" and t["status"] == "ties" and t["untraced_minor"] == 0
    assert t["instruments"][0]["via"] == ["IFRS 17 group (GMM) LRC + LIC"]
    with pytest.raises(FimError, match="bad_filter"):
        fim.trace_gl_balance(model, "2040", {"business_line": "BL01"})


def test_income_traces_through_journals_and_the_rest_is_shown_not_hidden(model):
    t = fim.trace_gl_balance(model, "4540")
    assert t["backing"] == "journal" and t["status"] == "ties"
    assert t["from_instruments_minor"] != 0 and t["gl_minor"] == t["from_instruments_minor"] + t["untraced_minor"]
    assert "journal MTM" in t["instruments"][0]["via"]
    # The opening plug to retained earnings is traced to its OPEN_BALANCE journals, not hidden.
    re_ = fim.trace_gl_balance(model, "3020")
    assert re_["backing"] == "journal" and re_["status"] == "ties" and re_["untraced_minor"] == 0
    assert "journal OPEN_BALANCE" in re_["instruments"][0]["via"]


def test_bad_requests_are_refused(model):
    for account, filters, code in [("99999", {}, "unknown_account"), ("4000", {}, "not_posting"),
                                   ("1030", {"cost_centre": "IT01"}, "bad_filter")]:
        with pytest.raises(FimError, match=code):
            fim.trace_gl_balance(model, account, filters)


def test_reversal_restores_balances_once(model):
    inst = mortgage_in_stage3(model)
    a = fim.propose_adjustment(model, "instrument", "2026-12", "ecl_overlay", "overlay", [
        {"account": "4520", "instrument_id": inst["instrument_id"], "debit_minor": 250_00},
        {"account": "1037", "instrument_id": inst["instrument_id"], "credit_minor": 250_00}], "model")
    r = fim.reverse_adjustment(model, a["adj_id"], "no longer needed", "model")
    t = fim.trace_gl_balance(model, "1037", {"product": "MRTG"})
    assert t["adjusted_gl_minor"] == t["gl_minor"] and len(t["adjustments"]) == 2
    with pytest.raises(FimError, match="already_reversed"):
        fim.reverse_adjustment(model, a["adj_id"], "again", "model")
    with pytest.raises(FimError, match="is_reversal"):
        fim.reverse_adjustment(model, r["adj_id"], "undo the undo", "model")


def test_instrument_adjustment_flows_to_gl_and_still_ties(model):
    inst = mortgage_in_stage3(model)
    before = fim.trace_gl_balance(model, "1037", {"product": "MRTG"})
    a = fim.propose_adjustment(model, "instrument", "2026-12", "ecl_overlay", "rate shock overlay", [
        {"account": "4520", "instrument_id": inst["instrument_id"], "debit_minor": 1_000_000_00},
        {"account": "1037", "instrument_id": inst["instrument_id"], "credit_minor": 1_000_000_00}], "model")
    assert a["lines"][1]["credit_stage"] == "3" and a["lines"][1]["business_line"] == inst["business_line"]
    after = fim.trace_gl_balance(model, "1037", {"product": "MRTG"})
    assert after["adjusted_gl_minor"] == before["gl_minor"] - 1_000_000_00
    assert after["instrument_adjustments_minor"] == -1_000_000_00 and after["status"] == "ties"
    assert any(x["adj_id"] == a["adj_id"] and x["review"] == "awaiting_review" for x in after["adjustments"])
    assert a["adj_id"] in {x["adj_id"] for x in fim.instrument_summary(model, inst["instrument_id"])["adjustments"]}
    assert fim.reconcile(model)["breaks"] == []


def test_gl_adjustment_is_owned_at_gl_level(model):
    a = fim.propose_adjustment(model, "gl", "2026-12", "top_side", "bonus accrual", [
        {"account": "5010", "debit_minor": 500_00, "segments": {"business_line": "BL01"}},
        {"account": "3020", "credit_minor": 500_00}], "model")
    t = fim.trace_gl_balance(model, "3020")
    assert t["gl_adjustments_minor"] == -500_00 and t["adjusted_gl_minor"] == t["gl_minor"] - 500_00
    record_review_decision(model, a["review_item_id"], "engagement_lead", "reject", "user:lead")
    assert fim.trace_gl_balance(model, "3020")["gl_adjustments_minor"] == 0


def test_reversal_restores_balances_once(model):
    inst = mortgage_in_stage3(model)
    a = fim.propose_adjustment(model, "instrument", "2026-12", "ecl_overlay", "overlay", [
        {"account": "4520", "instrument_id": inst["instrument_id"], "debit_minor": 250_00},
        {"account": "1037", "instrument_id": inst["instrument_id"], "credit_minor": 250_00}], "model")
    r = fim.reverse_adjustment(model, a["adj_id"], "no longer needed", "model")
    t = fim.trace_gl_balance(model, "1037", {"product": "MRTG"})
    assert t["adjusted_gl_minor"] == t["gl_minor"] and len(t["adjustments"]) == 2
    with pytest.raises(FimError, match="already_reversed"):
        fim.reverse_adjustment(model, a["adj_id"], "again", "model")
    with pytest.raises(FimError, match="is_reversal"):
        fim.reverse_adjustment(model, r["adj_id"], "undo the undo", "model")


@pytest.mark.parametrize("level, lines, message", [
    ("gl", [{"account": "5010", "debit_minor": 100}, {"account": "3020", "credit_minor": 99}], "unbalanced"),
    ("gl", [{"account": "4000", "debit_minor": 100}, {"account": "3020", "credit_minor": 100}], "roll-up"),
    ("gl", [{"account": "5010", "debit_minor": 100, "credit_minor": 100}, {"account": "3020", "credit_minor": 100}],
     "exactly one"),
    ("gl", [{"account": "5010", "debit_minor": 100, "segments": {"business_line": "BL99"}},
            {"account": "3020", "credit_minor": 100}], "not a member"),
    ("gl", [{"account": "5010", "debit_minor": 100, "instrument_id": "01-000001"},
            {"account": "3020", "credit_minor": 100}], "names no instrument"),
    ("instrument", [{"account": "4520", "debit_minor": 100}, {"account": "1037", "credit_minor": 100}],
     "not found"),
])
def test_invalid_adjustments_are_refused(model, level, lines, message):
    n = model.count("adjustment")  # the module model carries earlier tests' awaiting adjustments
    with pytest.raises(FimError, match=message):
        fim.propose_adjustment(model, level, "2026-12", "other", "test", lines, "model")
    assert model.count("adjustment") == n


def test_instrument_segments_cannot_be_overridden(model):
    inst = mortgage_in_stage3(model)
    other = "BL01" if inst["business_line"] != "BL01" else "BL02"   # a business line that is not the instrument's own
    with pytest.raises(FimError, match="differ from instrument"):
        fim.propose_adjustment(model, "instrument", "2026-12", "ecl_overlay", "x", [
            {"account": "4520", "instrument_id": inst["instrument_id"], "debit_minor": 100,
             "segments": {"business_line": other}},
            {"account": "1037", "instrument_id": inst["instrument_id"], "credit_minor": 100}], "model")


def test_adjustments_are_append_only(model):
    fim.propose_adjustment(model, "gl", "2026-12", "top_side", "x", [
        {"account": "5010", "debit_minor": 100}, {"account": "3020", "credit_minor": 100}], "model")
    for t in ("adjustment", "adjustment_line", "fim_dataset"):
        with pytest.raises(sqlite3.DatabaseError, match="append-only"):
            model.conn.execute(f"DELETE FROM {t}")


def test_amounts_keep_exact_cents(model):
    assert fim.cents("741867.68") == 74186768 and fim.cents(None) == 0
    with pytest.raises(FimError, match="precision"):
        fim.cents("1.005")


def test_model_schema_inventories_every_table_with_columns_and_counts(model):
    d = fim.model_schema(model)
    names = [t["name"] for t in d["tables"]]
    for must in ("fct_gl_balance", "fct_journal", "dim_gl_map_rule", "fsi_d_contract"):
        assert must in names
    gl = next(t for t in d["tables"] if t["name"] == "fct_gl_balance")
    assert gl["layer"] == "fact" and gl["rows"] > 0 and gl["grain"]
    cols = {c["name"] for c in gl["columns"]}
    assert {"n_gl_account_sk", "n_balance"} <= cols and all(c["type"] for c in gl["columns"])
    j = next(t for t in d["tables"] if t["name"] == "fct_journal")
    refs = {r["table"] for r in j["references"]}
    assert {"fct_event", "dim_gl_account"} <= refs
    assert {"dimension", "master", "fact", "governance", "connector"} <= {t["layer"] for t in d["tables"]}
    assert d["dataset"] and d["dataset"]["as_of"]
    with pytest.raises(FimError, match="no_dataset"):
        fim.model_schema(Store(":memory:"))


def test_dataset_preview_drills_into_one_table(model):
    d = fim.dataset_preview(model, "fct_gl_balance")
    assert d["table"] == "fct_gl_balance" and d["layer"] == "fact" and d["rows"] > 0
    names = {c["name"] for c in d["columns"]}
    assert {"n_gl_account_sk", "n_balance"} <= names
    assert 1 <= len(d["sample"]) <= 20
    assert set(d["sample"][0]) == names
    assert d["dataset"] and d["dataset"]["as_of"]
    # limit is honoured and clamped
    small = fim.dataset_preview(model, "fct_gl_balance", limit=2)
    assert len(small["sample"]) == 2
    with pytest.raises(FimError, match="unknown_table"):
        fim.dataset_preview(model, "not_a_table")
    with pytest.raises(FimError, match="no_dataset"):
        fim.dataset_preview(Store(":memory:"), "fct_gl_balance")


def test_replace_rebuilds_when_the_generator_changes(model, monkeypatch):
    """The deployed-recovery path: a ledger whose registered build predates a generator change refuses
    a plain load (dataset_exists) and keeps serving the old model; replace rebuilds it. The generator's
    build is cached, so the change is simulated by re-hashing the cache."""
    real = fim._SYNTHETIC_CACHE
    monkeypatch.setattr(fim, "_SYNTHETIC_CACHE", (real[0], real[1], "stale-build"))
    with pytest.raises(FimError, match="dataset_exists"):
        fim.load_information_model(model)
    monkeypatch.setattr(fim, "_SYNTHETIC_CACHE", (real[0], real[1], "rebuilt-sha"))
    reloaded = fim.load_information_model(model, replace=True)
    assert reloaded["created"] and reloaded["contracts"] == 5146
    assert fim.dataset(model)["sha256"] == "rebuilt-sha"
    assert model.count("fim_dataset") == 2, "the old registration stays; the new build appends"
    assert fim.dataset(model)["dataset_id"] == reloaded["dataset_id"], "the latest registration wins"
    # The rebuilt model actually serves reads again.
    assert fim.model_schema(model)["dataset"]["as_of"]
