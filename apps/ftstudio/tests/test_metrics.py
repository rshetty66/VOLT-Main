from ftstudio.seed.store import connect
from ftstudio.domain import metrics


def test_metrics_return_expected_shapes(demo_db):
    conn = connect(demo_db)
    recon = metrics.reconciliation_summary(conn)
    assert recon["matched"] + recon["break"] > 0
    assert set(recon["root_causes"]) <= {"timing", "missing-mapping", "rate-stale",
                                         "duplicate", "manual-error"}
    assert len(metrics.variance_bridge(conn)) > 0
    assert len(metrics.cash_position(conn)) > 0
    assert len(metrics.nii(conn)) > 0
    conn.close()


def test_variance_math_is_exact(demo_db):
    """Deterministic expected value computed from raw rows, not from the
    function under test's SQL alone."""
    conn = connect(demo_db)
    rows = conn.execute(
        "SELECT bu_id, period_id, scenario, SUM(revenue) rev "
        "FROM fact_budget WHERE period_id='2025-06' GROUP BY bu_id, period_id, scenario"
    ).fetchall()
    actual = {r["bu_id"]: r["rev"] for r in rows if r["scenario"] == "actual"}
    budget = {r["bu_id"]: r["rev"] for r in rows if r["scenario"] == "budget"}
    bridge = {b["bu_id"]: b["revenue_variance"]
              for b in metrics.variance_bridge(conn, "2025-06")}
    for bu in actual:
        assert bridge[bu] == round(actual[bu] - budget[bu], 2)
    conn.close()


def test_ecl_total_matches_stage_sum(demo_db):
    conn = connect(demo_db)
    summary = metrics.ecl_summary(conn)
    stage_total = round(sum(v["total"] for v in summary["by_stage"].values()), 2)
    assert summary["total_allowance"] == stage_total
    assert "Illustrative" in summary["model_note"]
    conn.close()


def test_period_filter_narrows_results(demo_db):
    conn = connect(demo_db)
    all_cash = metrics.cash_position(conn)
    one = metrics.cash_position(conn, "2025-06")
    assert len(one) < len(all_cash)
    assert all(r["period_id"] == "2025-06" for r in one)
    conn.close()


def test_metric_catalog_is_documented():
    for name, meta in metrics.METRIC_CATALOG.items():
        for field in ("definition", "grain", "currency", "source_table", "logic"):
            assert meta.get(field), f"metric {name} missing {field}"
