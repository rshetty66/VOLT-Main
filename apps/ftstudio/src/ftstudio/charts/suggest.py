"""Chart and prototype suggestions for chat answers.

Suggestions reference allowlisted chart specs and prototype ids only; the
renderer validates every spec before display.
"""
from __future__ import annotations

CHART_HINTS = [
    (["late", "close", "task", "aging"], "time_series", "close_readiness"),
    (["recon", "break", "reconciliation"], "stacked_bar", "reconciliation_summary"),
    (["variance", "budget", "actual", "forecast"], "waterfall", "variance_bridge"),
    (["profit", "margin", "product"], "bar", "product_profitability"),
    (["cash", "liquidity", "forecast"], "time_series", "cash_position"),
    (["ecl", "impairment", "allowance", "credit loss"], "stacked_bar", "ecl_summary"),
    (["nii", "interest income", "interest expense"], "time_series", "nii"),
]

CHART_BUILDERS = {
    "close_readiness": "domain.metrics.close_readiness",
    "reconciliation_summary": "domain.metrics.reconciliation_summary",
    "variance_bridge": "domain.metrics.variance_bridge",
    "product_profitability": "domain.metrics.product_profitability",
    "cash_position": "domain.metrics.cash_position",
    "ecl_summary": "domain.metrics.ecl_summary",
    "nii": "domain.metrics.nii",
}

PROTOTYPE_HINTS = [
    (["close", "cockpit", "calendar"], "close-cockpit"),
    (["recon", "reconciliation", "break"], "reconciliation-workbench"),
    (["journal", "posting", "approval"], "journal-review"),
    (["variance", "budget", "flux"], "variance-analysis"),
    (["lineage", "trace", "event"], "finance-data-lineage"),
]


def suggest_chart(question: str) -> dict | None:
    q = question.lower()
    best = None
    for keywords, chart_type, data_source in CHART_HINTS:
        score = sum(1 for kw in keywords if kw in q)
        if score and (best is None or score > best[0]):
            best = (score, chart_type, data_source)
    if best is None:
        return None
    _, chart_type, data_source = best
    return {
        "chart_type": chart_type,
        "data_source": data_source,
        "note": "Suggested chart; the backend builds the spec from the "
                "deterministic query result before rendering.",
    }


def suggest_prototype(question: str) -> str | None:
    q = question.lower()
    best = None
    for keywords, proto_id in PROTOTYPE_HINTS:
        score = sum(1 for kw in keywords if kw in q)
        if score and (best is None or score > best[0]):
            best = (score, proto_id)
    return best[1] if best else None
