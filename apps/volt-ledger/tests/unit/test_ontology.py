from pathlib import Path

from volt_ledger.ontology import calculation_children, dimension_members, load_ontology, presentation_children


def test_loaded_once(store):
    again = load_ontology(store)
    assert again.created is False


def test_presentation_children_of_income_statement(store):
    kids = presentation_children(store, "stmt:IFRS:IS", "ifrs")
    ids = [k["element_id"] for k in kids]
    assert ids[0] == "canon:InterestIncome"
    assert "canon:FeeAndCommissionIncome" in ids and "canon:ProfitAfterTax" in ids
    assert [k["ord"] for k in kids] == sorted(k["ord"] for k in kids)
    # same concept, presented under both GAAPs
    us = [k["element_id"] for k in presentation_children(store, "stmt:USGAAP:IS", "us-gaap")]
    assert "canon:FeeAndCommissionIncome" in us


def test_calculation_children(store):
    kids = {k["element_id"] for k in calculation_children(store, "canon:NetInterestIncome")}
    assert kids == {"canon:InterestIncome", "canon:InterestExpense"}


def test_dimensions(store):
    assert dimension_members(store, "CreditStage") == ["Stage1", "Stage2", "Stage3", "POCI"]


def test_every_concept_has_one_canonical_node_per_xbrl_name(store):
    for col in ("xbrl_ifrs", "xbrl_usgaap"):
        dupes = store.conn.execute(
            f"SELECT {col}, COUNT(*) FROM element WHERE {col} IS NOT NULL GROUP BY {col} HAVING COUNT(*) > 1").fetchall()
        assert dupes == []


def test_reset_db_files_removes_db_wal_and_shm(tmp_path):
    from volt_ledger.api import reset_db_files

    db = tmp_path / "ledger.db"
    for suffix in ("", "-wal", "-shm"):
        Path(str(db) + suffix).write_bytes(b"x")

    removed = reset_db_files(str(db))
    assert len(removed) == 3
    assert not any(Path(str(db) + s).exists() for s in ("", "-wal", "-shm"))


def test_mismatch_message_names_the_recovery(tmp_path):
    """A bundled pack that changed under the same version id must tell the operator how to recover."""
    import json

    import pytest

    from volt_ledger.ontology import DEFAULT_ONTOLOGY, OntologyError, load_ontology
    from volt_ledger.store import Store

    db = tmp_path / "stale.db"
    s = Store(str(db), check_same_thread=False)
    load_ontology(s)

    doc = json.loads(DEFAULT_ONTOLOGY.read_bytes())
    doc["note"] = "changed content, same version id"
    changed = tmp_path / "mvg-bank-v1.json"
    changed.write_text(json.dumps(doc), encoding="utf-8")

    s2 = Store(str(db), check_same_thread=False)
    with pytest.raises(OntologyError, match="VOLT_LEDGER_RESET_DB"):
        load_ontology(s2, changed)
