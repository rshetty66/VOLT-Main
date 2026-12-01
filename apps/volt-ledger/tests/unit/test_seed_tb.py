"""Seeding the demo trial balance from the loaded information model: the CoA workflow runs without a file upload."""
from __future__ import annotations

import json

import pytest

from volt_ledger.fim import FimError, load_information_model
from volt_ledger.ingest import IngestError, seed_trial_balance_from_model
from volt_ledger.ontology import load_ontology
from volt_ledger.store import Store


@pytest.fixture(scope="module")
def model() -> Store:
    """One loaded model for the whole module: the synthetic FSDM build costs tens of seconds."""
    s = Store(":memory:")
    load_ontology(s)
    load_information_model(s)
    return s


def test_seed_copies_the_model_gl_balances_into_tb_rows(model):
    r = seed_trial_balance_from_model(model)
    assert r.created and r.rejected == []
    assert r.stored == r.data_rows and r.stored > 0
    # The seeded totals are the model's own USD GL balances, to the cent (cents per row, integer sums).
    from volt_ledger.fim import _fim, cents
    con = _fim(model)
    dr = cr = 0
    for (bal,) in con.execute(
            "SELECT b.n_balance FROM fct_gl_balance b WHERE b.v_ledger = 'IFRS' AND b.v_ccy_code = 'USD' "
            "AND b.fic_mis_date = (SELECT MAX(fic_mis_date) FROM fct_gl_balance WHERE v_ledger = 'IFRS' AND v_ccy_code = 'USD')"):
        v = cents(bal)
        dr += max(v, 0)
        cr += max(-v, 0)
    assert (r.total_debit, r.total_credit) == (dr, cr)
    assert r.balanced == (r.total_debit == r.total_credit)
    # Rows carry their model segments as dimensions and cite the model as their source.
    # tb_row/element live in the main store; only fct_gl_balance sits in the FIM side-db.
    row = model.conn.execute("SELECT account_code, dimensions FROM tb_row WHERE doc_id = ? LIMIT 1", (r.doc_id,)).fetchone()
    assert row[0]
    dims = json.loads(row[1])
    assert isinstance(dims, dict)
    assert set(dims) <= {"Entity", "CostCentre", "BusinessLine", "Product", "CreditStage", "Intercompany"}
    assert any(k in dims for k in ("Entity", "CostCentre", "Product", "CreditStage"))
    prov = model.conn.execute("SELECT provenance FROM element WHERE element_id LIKE 'acct:SYNBANK:%' LIMIT 1").fetchone()[0]
    assert "fim_model" in prov


def test_diagnose_runs_on_the_seeded_trial_balance(model):
    r = seed_trial_balance_from_model(model)
    from volt_ledger.coa import diagnose_coa
    d = diagnose_coa(model, r.doc_id)
    assert d["stats"]["accounts"] > 0
    assert isinstance(d["findings"], list)


def test_seeding_is_idempotent(model):
    a = seed_trial_balance_from_model(model)
    b = seed_trial_balance_from_model(model)
    # Both calls return the same document (an earlier test in this module may have seeded first,
    # so a.created can already be False); the row count never grows.
    assert a.doc_id == b.doc_id
    n = model.conn.execute("SELECT COUNT(*) FROM tb_row WHERE doc_id = ?", (a.doc_id,)).fetchone()[0]
    assert n == a.stored  # the second seed inserted nothing


def test_seed_refuses_an_unloaded_model_and_a_bad_ledger(model):
    s = Store(":memory:")
    load_ontology(s)
    with pytest.raises(FimError, match="no_dataset"):
        seed_trial_balance_from_model(s)
    with pytest.raises(IngestError, match="no IFRS balances in XXX|available"):
        seed_trial_balance_from_model(model, currency="XXX")
