"""Chart spec builder: deterministic specs from query results.

The LLM may propose a chart type; the backend builds the spec from the
deterministic result and validates it against the allowlist before the UI
renders it. Model output never becomes executable code.
"""
from __future__ import annotations

from typing import Any

from ftstudio.charts.spec import validate_chart_spec
from ftstudio.domain.metrics import METRIC_CATALOG


def build_chart(metric: str, rows: list[dict], title: str,
                chart_type: str, x: str | None = None,
                y: str | None = None, extra: dict | None = None) -> dict:
    definition = METRIC_CATALOG.get(metric, {
        "definition": "Derived from the demo data pack",
        "grain": "see rows", "currency": "CAD", "source_table": "see rows",
        "logic": "see data-packs documentation",
    })
    spec: dict[str, Any] = {
        "chart_type": chart_type,
        "title": title,
        "metric": metric,
        "data": rows,
        "x": x,
        "y": y,
        "source_query": metric,
        "metric_definition": definition,
        "synthetic_label": "Synthetic demonstration data",
        "drill_through": {
            "template": _drill_template(metric),
            "note": "Use POST /api/query with the template and period to "
                    "fetch underlying synthetic records.",
        },
    }
    if extra:
        spec.update(extra)
    return validate_chart_spec(spec)


_DRILL = {
    "close_late_tasks": "journals_by_period",
    "late_journals": "journals_by_period",
    "recon_breaks": "recon_breaks_by_period",
    "recon_aging_over_30d": "recon_breaks_by_period",
    "actual_vs_budget_revenue": "variance_by_period",
    "ecl_allowance": "ecl_by_period",
    "nii": "gl_balance_by_period",
}


def _drill_template(metric: str) -> str | None:
    return _DRILL.get(metric)
