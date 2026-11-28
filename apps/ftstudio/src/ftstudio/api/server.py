"""FastAPI application factory and routes.

Boundaries: routes validate input and shape responses; domain/analytics
logic stays deterministic; model calls go through the router; every chat
turn is audited. The server keeps all keys server-side and never returns
them.
"""
from __future__ import annotations

import hmac
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from ftstudio import __version__
from ftstudio.agents.gateway import AgentGateway
from ftstudio.agents.orchestrator import Orchestrator
from ftstudio.agents.registry import list_agents
from ftstudio.analytics.retrieval_facade import RetrievalFacade
from ftstudio.analytics.sql_guard import QUERY_TEMPLATES, SqlGuardError
from ftstudio.audit import log as audit
from ftstudio.charts.builder import build_chart
from ftstudio.config import get_settings
from ftstudio.domain import metrics
from ftstudio.prototypes.library import CONNECTOR_CATALOG, PROTOTYPES, validate_prototype
from ftstudio.providers.anthropic_adapter import AnthropicProvider
from ftstudio.providers.demo_provider import DemoProvider
from ftstudio.providers.mistral_adapter import MistralProvider
from ftstudio.providers.openai_compatible import OpenAICompatibleProvider
from ftstudio.providers.router import Router
from ftstudio.seed.store import seed_database


class ChatQuestion(BaseModel):
    question: str = Field(min_length=3, max_length=2000)
    data_classification: str = Field(default="demo", pattern="^(demo|internal)$")


class TemplateQuery(BaseModel):
    template: str
    params: list[str | int | float] = Field(default_factory=list)
    row_limit: int = Field(default=200, ge=1, le=2000)


class AppState:
    def __init__(self):
        self.settings = get_settings()
        if not Path(self.settings.db_path).exists():
            seed_database(self.settings.db_path)
        self.retrieval = RetrievalFacade(self.settings.db_path)
        providers: list = [DemoProvider()]
        if self.settings.mistral_api_key:
            providers.append(MistralProvider(self.settings.mistral_api_key,
                                             self.settings.mistral_chat_model))
        if self.settings.openai_base_url and self.settings.openai_api_key:
            providers.append(OpenAICompatibleProvider(
                self.settings.openai_base_url, self.settings.openai_api_key,
                self.settings.openai_model))
        if self.settings.anthropic_api_key:
            providers.append(AnthropicProvider(
                self.settings.anthropic_api_key,
                self.settings.anthropic_orchestrator_model))
        self.router = Router(providers, self.settings)
        self.gateway = AgentGateway(self.retrieval, self.router.providers,
                                    default_provider=self.settings.preferred_provider)
        self.orchestrator = Orchestrator(self.router, self.gateway)


def create_app() -> FastAPI:
    app = FastAPI(title="Finance Transformation Intelligence Studio",
                  version=__version__,
                  description="Backend API for a governed finance "
                              "transformation workbench and AI assistant on "
                              "synthetic financial-services data. NOT a system "
                              "of record, accounting engine, or filing system. "
                              "Integrate your own GUI/chat frontend against "
                              "these endpoints; interactive OpenAPI docs at /docs.")
    # VOLT runs this as a private service. When FTSTUDIO_TOKEN is set, every route except /api/health needs
    # "Authorization: Bearer <token>". Outside local-demo a token of 32+ characters is required to start.
    token = os.environ.get("FTSTUDIO_TOKEN", "").strip()
    env = os.environ.get("FTSTUDIO_ENV", "local-demo").strip()
    if env != "local-demo" and len(token) < 32:
        raise RuntimeError("FTSTUDIO_TOKEN (32+ characters) is required outside local-demo")

    @app.middleware("http")
    async def require_token(request: Request, call_next):
        if token and request.url.path != "/api/health" and request.method != "OPTIONS":
            sent = request.headers.get("authorization", "")
            if not hmac.compare_digest(sent.encode(), f"Bearer {token}".encode()):
                return JSONResponse({"detail": "unauthorized"}, status_code=401)
        return await call_next(request)

    # CORS is off unless FTSTUDIO_CORS_ORIGINS lists origins (use * only for local dev).
    origins = [o.strip() for o in os.environ.get(
        "FTSTUDIO_CORS_ORIGINS", "").split(",") if o.strip()]
    if origins:
        app.add_middleware(CORSMiddleware,
                           allow_origins=origins,
                           allow_methods=["GET", "POST", "OPTIONS"],
                           allow_headers=["*"])
    state = AppState()
    app.state.ftstudio = state

    # ---- health & status --------------------------------------------
    @app.get("/api/health")
    def health():
        return {"status": "ok", "version": __version__,
                "dataset": "Synthetic demonstration data"}

    @app.get("/api/status")
    def status():
        s = state.settings
        return {
            "app": {"version": __version__, "env": s.env,
                    "disclaimer": "Decision-support prototype. Not a system of "
                                  "record, accounting engine, or regulatory "
                                  "filing system."},
            "models": state.router.status(),
            "databricks": s.databricks_status(),
            "agents": list_agents(),
            "dataset_label": "Synthetic demonstration data",
        }

    # ---- chat --------------------------------------------------------
    @app.post("/api/chat")
    def chat(q: ChatQuestion):
        try:
            answer = state.orchestrator.answer(
                q.question, q.data_classification)
            return answer.model_dump()
        except Exception as exc:  # keep errors actionable, never leak keys
            raise HTTPException(status_code=502,
                                detail=f"assistant unavailable: {type(exc).__name__}") from exc

    # ---- metrics & charts ---------------------------------------------
    METRIC_HANDLERS = {
        "close_late_tasks": lambda c, p: _period_rows(metrics.close_readiness(c, p)),
        "late_journals": lambda c, p: [{"period_id": r["period_id"],
                                        "late_journals": r["lj"]} for r in
                                       c.execute(
                                           "SELECT period_id, SUM(late_flag) lj FROM "
                                           "fact_journal_header {} GROUP BY period_id "
                                           "ORDER BY period_id".format(
                                               "WHERE period_id=?" if p else ""),
                                           (p,) if p else ()).fetchall()],
        "recon_breaks": lambda c, p: metrics.reconciliation_summary(c, p)["by_type"] and [
            {"recon_type": k, **v} for k, v in
            metrics.reconciliation_summary(c, p)["by_type"].items()],
        "actual_vs_budget_revenue": lambda c, p: metrics.variance_bridge(c, p),
        "product_profitability": lambda c, p: metrics.product_profitability(c, p),
        "cash_position": lambda c, p: metrics.cash_position(c, p),
        "ecl_allowance": lambda c, p: metrics.ecl_summary(c, p)["by_stage"] and [
            {"stage": k, **v} for k, v in
            metrics.ecl_summary(c, p)["by_stage"].items()],
        "nii": lambda c, p: metrics.nii(c, p),
    }

    @app.get("/api/metrics/{metric}")
    def get_metric(metric: str, period: str | None = Query(default=None)):
        handler = METRIC_HANDLERS.get(metric)
        if handler is None:
            raise HTTPException(404, f"unknown metric '{metric}'. "
                                     f"Known: {sorted(METRIC_HANDLERS)}")
        conn = state.retrieval._conn()
        rows = handler(conn, period)
        chart_type = _chart_type_for(metric)
        return build_chart(metric, rows, title=metric.replace("_", " ").title(),
                           chart_type=chart_type,
                           x=_x_for(metric), y=_y_for(metric))

    # ---- bounded query (drill-through) ---------------------------------
    @app.post("/api/query")
    def run_query(q: TemplateQuery):
        try:
            return state.retrieval.run_template(q.template, q.params, q.row_limit)
        except SqlGuardError as exc:
            raise HTTPException(400, f"query rejected: {exc.reason}") from exc

    @app.get("/api/query/templates")
    def query_templates():
        return {"templates": sorted(QUERY_TEMPLATES),
                "note": "Named, allowlisted, parameterized, read-only."}

    # ---- prototypes ------------------------------------------------------
    @app.get("/api/prototypes")
    def prototypes():
        return {"prototypes": [validate_prototype(p) for p in PROTOTYPES.values()]}

    @app.get("/api/prototypes/{prototype_id}")
    def prototype(prototype_id: str):
        p = PROTOTYPES.get(prototype_id)
        if p is None:
            raise HTTPException(404, f"unknown prototype '{prototype_id}'")
        return validate_prototype(p)

    # ---- catalogs ---------------------------------------------------------
    @app.get("/api/catalog/connectors")
    def connectors():
        return {"connectors": CONNECTOR_CATALOG,
                "note": "Landscape catalogue, not vendor certification. "
                        "Write-capable operations are disabled by default."}

    @app.get("/api/catalog/knowledge")
    def knowledge():
        return state.retrieval.run_template("knowledge_search", ["%", "%"], 200)

    @app.get("/api/catalog/controls")
    def controls():
        return state.retrieval.run_template("controls_by_process", ["%"], 100)

    # ---- admin --------------------------------------------------------------
    @app.post("/api/admin/seed")
    def admin_seed():
        result = seed_database(state.settings.db_path)
        state.retrieval.queries.close()
        audit.record("admin_seed", rows=result["row_counts"])
        return result

    @app.get("/api/audit/recent")
    def audit_recent(limit: int = 50, event_type: str | None = None):
        return {"events": audit.recent(min(limit, 500), event_type)}

    return app


def _chart_type_for(metric: str) -> str:
    return {
        "close_late_tasks": "stacked_bar", "late_journals": "bar",
        "recon_breaks": "bar", "actual_vs_budget_revenue": "waterfall",
        "product_profitability": "bar", "cash_position": "time_series",
        "ecl_allowance": "stacked_bar", "nii": "time_series",
    }.get(metric, "bar")


def _x_for(metric: str) -> str:
    return {"cash_position": "period_id", "nii": "period_id",
            "late_journals": "period_id", "product_profitability": "product_name"}.get(metric)


def _y_for(metric: str) -> str:
    return {"cash_position": "cash_actual", "nii": "nii",
            "late_journals": "late_journals", "product_profitability": "profit"}.get(metric)


def _period_rows(data: dict) -> list[dict]:
    return [{"period_id": k, **v} for k, v in data.items()]
