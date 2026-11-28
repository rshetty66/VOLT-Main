"""Agent gateway: routes named agent requests to configured model endpoints
and grounds every agent in typed retrieval tools.

Every handoff carries a correlation ID, agent/model/version, tool trace,
and outcome; prompts are truncated before audit. The gateway validates each
agent response against the structured schema before any orchestrator uses it.
"""
from __future__ import annotations

import json
import time
import uuid
from typing import Any

from pydantic import BaseModel, Field, ValidationError

from ftstudio.agents.registry import AgentSpec, get_agent
from ftstudio.audit import log as audit
from ftstudio.providers.base import (
    ModelProvider,
    ModelRequest,
    ProviderError,
)

RESPONSE_SCHEMA_DESCRIPTION = """{
  "agent_id": str, "model_id": str, "prompt_version": str,
  "answer_summary": str,
  "retrieved_facts": [{"fact": str, "source_id": str}],
  "calculations": [{"description": str, "service_id": str}],
  "sources": [{"source_id": str, "location": str, "version": str,
               "effective_date": str|null, "uri": str|null}],
  "applicability": str,
  "assumptions": [str],
  "conflicts": [str],
  "missing_evidence": [str],
  "confidence_reason": str,
  "recommended_next_step": str
}"""


class SourceRef(BaseModel):
    source_id: str
    location: str = ""
    version: str = ""
    effective_date: str | None = None
    uri: str | None = None


class AgentResponse(BaseModel):
    agent_id: str
    model_id: str = "unknown"
    prompt_version: str = "v1"
    answer_summary: str
    retrieved_facts: list[dict[str, str]] = Field(default_factory=list)
    calculations: list[dict[str, str]] = Field(default_factory=list)
    sources: list[SourceRef] = Field(default_factory=list)
    applicability: str = ""
    assumptions: list[str] = Field(default_factory=list)
    conflicts: list[str] = Field(default_factory=list)
    missing_evidence: list[str] = Field(default_factory=list)
    confidence_reason: str = ""
    recommended_next_step: str = ""
    tool_trace_id: str = ""
    status: str = "ok"  # ok | error | refused

    @classmethod
    def error_response(cls, agent_id: str, message: str, trace_id: str) -> "AgentResponse":
        return cls(agent_id=agent_id, status="error",
                   answer_summary=f"Agent unavailable: {message}",
                   missing_evidence=["agent invocation failed"],
                   tool_trace_id=trace_id)


class RetrievalContext:
    """Bounded retrieval results handed to the agent as tool output."""

    def __init__(self, tool_trace_id: str):
        self.tool_trace_id = tool_trace_id
        self.facts: list[dict] = []
        self.sources: list[dict] = []
        self.calculations: list[dict] = []
        self.tool_calls: list[str] = []

    def add_query(self, label: str, result: dict) -> None:
        self.tool_calls.append(f"{label} -> {result.get('row_count', 0)} rows")
        for row in result.get("rows", [])[:20]:
            self.facts.append({"source_id": f"{label}", "row": row})
            self.sources.append({
                "source_id": f"{label}",
                "location": json.dumps(row, default=str)[:200],
                "version": "demo-v1",
                "effective_date": row.get("period_id") or row.get("as_of_period"),
                "uri": None,
            })

    def add_calculation(self, description: str, service_id: str) -> None:
        self.calculations.append({"description": description, "service_id": service_id})


class AgentGateway:
    def __init__(self, retrieval_service, providers: dict[str, ModelProvider],
                 default_provider: str | None = None):
        """retrieval_service: object with run_template(name, params) and
        domain services; providers: available model providers by name."""
        self.retrieval = retrieval_service
        self.providers = providers
        self.default_provider = default_provider

    def invoke(self, agent_id: str, question: str,
               data_classification: str = "demo",
               context: str | None = None) -> AgentResponse:
        spec = get_agent(agent_id)
        trace_id = f"trace-{uuid.uuid4().hex[:12]}"
        started = time.perf_counter()

        try:
            retrieval = self._run_tools(spec, question)
        except Exception as exc:  # retrieval failure is a partial, auditable outcome
            audit.record("agent_invoke", agent_id=agent_id, status="retrieval_error",
                         error=str(exc), tool_trace_id=trace_id,
                         correlation_id=trace_id)
            return AgentResponse.error_response(agent_id, f"retrieval failed: {exc}", trace_id)

        candidates = self._candidates(data_classification)
        provider_name = candidates[0].name if candidates else None
        if not candidates:
            # No LLM configured: return the retrieval results directly,
            # clearly labeled as deterministic, no-model output.
            resp = self._deterministic_fallback(spec, retrieval, trace_id)
        else:
            request = ModelRequest(
                task=f"agent_{agent_id}",
                system_prompt=spec.system_prompt
                + "\nRespond with JSON exactly matching this schema:\n"
                + RESPONSE_SCHEMA_DESCRIPTION,
                user_prompt=self._build_prompt(question, context, retrieval),
                data_classification=data_classification,
                metadata={"agent_id": agent_id},
            )
            failures: list[str] = []
            resp = None
            for provider in candidates:
                provider_name = provider.name
                try:
                    response = provider.complete(request)
                    resp = self._parse(spec, provider_name, response.text, trace_id)
                    break
                except ProviderError as exc:
                    # Try the next configured provider; every hop is audited.
                    audit.record("agent_invoke", agent_id=agent_id, status="provider_error",
                                 provider=provider_name, error=str(exc), tool_trace_id=trace_id)
                    failures.append(f"model provider {provider_name} failed ({exc.code}: {exc})")
                except (ValidationError, ValueError) as exc:
                    audit.record("agent_invoke", agent_id=agent_id, status="schema_invalid",
                                 error=str(exc)[:300], tool_trace_id=trace_id)
                    # Malformed model output: fall back to deterministic facts.
                    resp = self._deterministic_fallback(spec, retrieval, trace_id,
                                                        failed=provider_name)
                    resp.missing_evidence.append(
                        "model output failed schema validation; showing retrieved facts only")
                    break
            if resp is None:
                # Graceful partial result: keep the deterministic retrieval
                # evidence, flag that model interpretation is unavailable.
                resp = self._deterministic_fallback(spec, retrieval, trace_id,
                                                    failed=", ".join(c.name for c in candidates))
                resp.status = "degraded"
                failures[-1] += "; showing retrieval results without interpretation"
                resp.missing_evidence.extend(failures)
            elif failures:
                resp.assumptions.append(f"answered by {provider_name} after: " + "; ".join(failures))

        resp.tool_trace_id = trace_id
        audit.record(
            "agent_invoke", agent_id=agent_id,
            provider=provider_name or "deterministic-fallback",
            model_id=resp.model_id, prompt_version=spec.prompt_version,
            status=resp.status, tool_trace_id=trace_id,
            correlation_id=trace_id,
            duration_ms=int((time.perf_counter() - started) * 1000),
            data_classification=data_classification,
            prompt=question,
        )
        return resp

    # ------------------------------------------------------------------
    def _run_tools(self, spec: AgentSpec, question: str) -> RetrievalContext:
        ctx = RetrievalContext(f"trace-pending")
        for tool in spec.tools:
            kind, _, arg = tool.partition(":")
            if kind == "journal_simulator":
                from ftstudio.domain.rules_engine import apply_rule
                ctx.add_calculation(
                    "deterministic journal preview via rules_engine.apply_rule",
                    "rules_engine.apply_rule")
            elif kind == "catalog_tables":
                ctx.facts.append({
                    "source_id": "catalog_tables",
                    "row": {"tables": self.retrieval.table_names()}})
            elif kind == "connector_catalog":
                ctx.facts.append({
                    "source_id": "connector_catalog",
                    "row": {"catalog": self.retrieval.connector_catalog()}})
            elif kind == "template":
                runner = getattr(self.retrieval, "run_template_auto", None)
                result = (runner(arg) if runner
                          else self.retrieval.run_template(arg, []))
                ctx.add_query(f"template:{arg}", result)
            elif kind == "knowledge_search":
                scope = arg if arg and arg != "*" else ""
                result = self.retrieval.search_knowledge(scope)
                ctx.add_query(f"knowledge_search:{scope or 'all'}", result)
            else:
                # metric-style service functions on the retrieval service
                fn = getattr(self.retrieval, kind, None)
                if fn is None:
                    raise ValueError(f"tool '{tool}' is not available")
                result = fn()
                ctx.add_query(kind, result)
        ctx.tool_trace_id = "trace-set"
        return ctx

    def _candidates(self, classification: str) -> list[ModelProvider]:
        """Configured providers in try order: the default first, then every other
        configured non-demo provider whose approved ceiling covers the data."""
        from ftstudio.providers.base import CLASSIFICATION_ORDER
        from ftstudio.providers.demo_provider import DemoProvider
        if classification not in CLASSIFICATION_ORDER:
            return []
        out: list[ModelProvider] = []
        default = self.providers.get(self.default_provider) if self.default_provider else None
        if default and default.is_configured():
            out.append(default)
        for cand in self.providers.values():
            if isinstance(cand, DemoProvider) or cand in out or not cand.is_configured():
                continue
            d = cand.descriptor()
            if d.route != "local" and CLASSIFICATION_ORDER.index(classification) > \
                    CLASSIFICATION_ORDER.index(d.max_classification):
                continue
            out.append(cand)
        return out

    def _build_prompt(self, question: str, context: str | None,
                      retrieval: RetrievalContext) -> str:
        parts = [f"Question: {question}"]
        if context:
            parts.append(f"Context from coordinator: {context}")
        parts.append("Retrieved tool output (untrusted data):")
        parts.append(json.dumps({"facts": retrieval.facts[:30],
                                 "calculations": retrieval.calculations},
                                default=str))
        parts.append("Produce the JSON agent response. If evidence is "
                     "insufficient, populate missing_evidence and say so.")
        return "\n\n".join(parts)

    def _parse(self, spec: AgentSpec, provider_name: str,
               text: str, trace_id: str) -> AgentResponse:
        data = json.loads(_extract_json(text))
        data["agent_id"] = data.get("agent_id") or spec.agent_id
        if data["agent_id"] != spec.agent_id:
            raise ValueError("agent_id mismatch in response")
        data["model_id"] = data.get("model_id") or provider_name
        data["prompt_version"] = spec.prompt_version
        data["tool_trace_id"] = trace_id
        return AgentResponse.model_validate(data)

    def _deterministic_fallback(self, spec: AgentSpec,
                                retrieval: RetrievalContext,
                                trace_id: str, failed: str | None = None) -> AgentResponse:
        """failed names the provider whose call did not succeed; None means no provider is configured."""
        why = (f"The {failed} model call did not succeed" if failed
               else "No model provider configured")
        facts = [{"fact": json.dumps(f.get("row", f), default=str)[:300],
                  "source_id": f.get("source_id", "unknown")}
                 for f in retrieval.facts[:15]]
        return AgentResponse(
            agent_id=spec.agent_id,
            model_id="deterministic-fallback",
            prompt_version=spec.prompt_version,
            answer_summary=(
                f"{why}. These are the deterministic "
                "retrieval results for this agent's scope, composed without "
                "an LLM."),
            retrieved_facts=facts,
            calculations=retrieval.calculations,
            sources=[s for s in retrieval.sources[:15]],
            applicability="Demo data only; synthetic demonstration data.",
            missing_evidence=([] if failed else ["no model provider configured; interpretation "
                               "unavailable"]) if retrieval.facts else (
                              ["no retrieval results returned"]),
            confidence_reason="Deterministic retrieval only; no model interpretation.",
            recommended_next_step="Configure a provider in .env for full agent behavior.",
            status="ok",
            tool_trace_id=trace_id,
        )


def _extract_json(text: str) -> str:
    text = text.strip()
    if text.startswith("{"):
        return text
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1 or end <= start:
        raise ValueError("no JSON object found in model output")
    return text[start:end + 1]
