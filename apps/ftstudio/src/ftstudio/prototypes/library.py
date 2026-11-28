"""Prototype schema and library.

Prototypes are constrained, reviewable UI/workflow definitions built from
approved components and typed JSON. Raw model-generated code is never
executed in the browser or on the server. Every prototype is labeled
"prototype only".
"""
from __future__ import annotations

from typing import Any

ALLOWED_COMPONENTS = {
    "kpi_card", "table", "bar_chart", "time_series", "task_list",
    "aging_chart", "waterfall", "flow_steps", "evidence_panel", "banner",
}

REQUIRED_TOP = {"prototype_id", "title", "description", "components",
                "source_data", "assumptions", "prototype_only"}


class PrototypeError(Exception):
    pass


def validate_prototype(spec: dict[str, Any]) -> dict[str, Any]:
    missing = REQUIRED_TOP - spec.keys()
    if missing:
        raise PrototypeError(f"missing field(s): {sorted(missing)}")
    if spec.get("prototype_only") is not True:
        raise PrototypeError("prototype_only must be true - these are review "
                             "artifacts, not production screens")
    for comp in spec["components"]:
        if comp.get("component") not in ALLOWED_COMPONENTS:
            raise PrototypeError(
                f"component '{comp.get('component')}' not in allowlist "
                f"{sorted(ALLOWED_COMPONENTS)}")
    return spec


CONNECTOR_CATALOG = [
    {"capability": "ERP/GL", "product": "SAP S/4HANA",
     "role": "General ledger, AP/AR, asset accounting",
     "integration_pattern": "RFC/OData/BAPI via middleware",
     "direction": "inbound (demo)", "sample_objects": ["JournalEntry", "CostCenter", "Vendor"],
     "auth": "OAuth2/SAML (enterprise)", "status": "demo-mock"},
    {"capability": "ERP/GL", "product": "Oracle Fusion Cloud ERP",
     "role": "General ledger, payables, subledger accounting",
     "integration_pattern": "REST API / FBDI",
     "direction": "inbound (demo)", "sample_objects": ["GL_JE_LINES", "AP_INVOICES"],
     "auth": "OAuth2 (enterprise)", "status": "demo-mock"},
    {"capability": "ERP/GL", "product": "Microsoft Dynamics 365 Finance",
     "role": "GL, procurement, expense",
     "integration_pattern": "OData / Dataverse",
     "direction": "inbound (demo)", "sample_objects": ["GeneralJournalAccountEntry"],
     "auth": "Entra ID (enterprise)", "status": "demo-mock"},
    {"capability": "Subledger/accounting hub", "product": "FIS / Oracle FSAH-style accounting hub",
     "role": "Accounting event processing, multi-GAAP ledgers",
     "integration_pattern": "Event feed + accounting rules engine",
     "direction": "bidirectional (demo)", "sample_objects": ["BusinessEvent", "AccountingEvent"],
     "auth": "mTLS + service account (enterprise)", "status": "demo-mock"},
    {"capability": "EPM/planning", "product": "Oracle EPM Cloud / Anaplan / OneStream",
     "role": "Consolidation, planning, forecasting",
     "integration_pattern": "REST / flat-file exchange",
     "direction": "outbound (demo)", "sample_objects": ["Scenario", "Entity", "Plan"],
     "auth": "OAuth2 (enterprise)", "status": "demo-mock"},
    {"capability": "Close/reconciliation", "product": "BlackLine / Oracle ARCS",
     "role": "Reconciliation, task management, certification",
     "integration_pattern": "REST API / SFTP",
     "direction": "bidirectional (demo)", "sample_objects": ["ReconItem", "Task"],
     "auth": "OAuth2 (enterprise)", "status": "demo-mock"},
    {"capability": "HR/workforce", "product": "Workday / SAP SuccessFactors",
     "role": "Workforce costs, allocations",
     "integration_pattern": "RaaS / OData",
     "direction": "inbound (demo)", "sample_objects": ["Worker", "CostCenterAllocation"],
     "auth": "OAuth2 (enterprise)", "status": "demo-mock"},
    {"capability": "Procurement/expenses", "product": "SAP Ariba / Concur",
     "role": "Spend, invoices, expense",
     "integration_pattern": "REST / cXML",
     "direction": "inbound (demo)", "sample_objects": ["PurchaseOrder", "ExpenseReport"],
     "auth": "OAuth2 (enterprise)", "status": "demo-mock"},
    {"capability": "Data/analytics/AI", "product": "Databricks",
     "role": "Lakehouse analytics, model serving (optional integration)",
     "integration_pattern": "SQL warehouse + model serving endpoints",
     "direction": "inbound (optional, configured)",
     "sample_objects": ["fact_gl_balance", "fact_ecl_exposure"],
     "auth": "PAT/OAuth via env vars - never committed", "status": "documented-interface"},
    {"capability": "Data/analytics/AI", "product": "Snowflake / Microsoft Fabric / generic warehouse",
     "role": "Warehouse/lakehouse analytics",
     "integration_pattern": "SQL interface (read-only, allowlisted)",
     "direction": "inbound (demo)", "sample_objects": ["schema-agnostic tables"],
     "auth": "Key-pair / service principal (enterprise)", "status": "demo-mock"},
]

PROTOTYPES: dict[str, dict] = {
    "close-cockpit": {
        "prototype_id": "close-cockpit",
        "title": "Close Cockpit",
        "description": "Review close status, task aging, and late journals for a period before integration work begins.",
        "components": [
            {"component": "banner", "text": "Prototype only - synthetic demonstration data"},
            {"component": "kpi_card", "metric": "late_close_tasks"},
            {"component": "task_list", "source": "close_task"},
            {"component": "bar_chart", "metric": "avg_delay_by_period"},
        ],
        "source_data": ["close_task", "fact_journal_header"],
        "assumptions": ["Due-day offsets are illustrative", "Single legal entity view first"],
        "prototype_only": True,
    },
    "reconciliation-workbench": {
        "prototype_id": "reconciliation-workbench",
        "title": "Reconciliation Workbench",
        "description": "Prioritize recon breaks by age and root cause with evidence status.",
        "components": [
            {"component": "banner", "text": "Prototype only - synthetic demonstration data"},
            {"component": "aging_chart", "source": "fact_recon_item"},
            {"component": "table", "source": "fact_recon_item"},
            {"component": "evidence_panel", "source": "control_item"},
        ],
        "source_data": ["fact_recon_item", "control_item"],
        "assumptions": ["Aging measured in days from break detection"],
        "prototype_only": True,
    },
    "journal-review": {
        "prototype_id": "journal-review",
        "title": "Journal Review",
        "description": "Preparer/reviewer journal queue with policy checks and drill-through to lines.",
        "components": [
            {"component": "banner", "text": "Prototype only - synthetic demonstration data"},
            {"component": "table", "source": "fact_journal_header"},
            {"component": "evidence_panel", "source": "fact_journal_line"},
        ],
        "source_data": ["fact_journal_header", "fact_journal_line"],
        "assumptions": ["Approval workflow simulated", "No posting from the prototype"],
        "prototype_only": True,
    },
    "variance-analysis": {
        "prototype_id": "variance-analysis",
        "title": "Variance Analysis",
        "description": "Actual vs budget/forecast bridge by BU and product.",
        "components": [
            {"component": "banner", "text": "Prototype only - synthetic demonstration data"},
            {"component": "waterfall", "source": "fact_budget"},
            {"component": "table", "source": "fact_budget"},
        ],
        "source_data": ["fact_budget"],
        "assumptions": ["Currency CAD", "Forecast present for last 3 periods only"],
        "prototype_only": True,
    },
    "finance-data-lineage": {
        "prototype_id": "finance-data-lineage",
        "title": "Finance Data Lineage",
        "description": "Trace a business event to its accounting event, rule, journal preview, and reporting destination.",
        "components": [
            {"component": "banner", "text": "Prototype only - synthetic demonstration data"},
            {"component": "flow_steps", "source": "fact_business_event -> fact_accounting_event -> rule -> journal preview"},
            {"component": "evidence_panel", "source": "knowledge_item"},
        ],
        "source_data": ["fact_business_event", "fact_accounting_event", "knowledge_item"],
        "assumptions": ["Demo rule set v1", "Reporting destinations illustrative"],
        "prototype_only": True,
    },
}
