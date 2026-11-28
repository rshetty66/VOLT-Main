"""Orchestration service.

When Claude Opus is configured, it acts as the lead coordinator: it decides
which specialist agents and data sources are needed, invokes them through
the gateway, reviews their evidence, and returns one grounded answer. The
specialists never share weights or talk model-to-model - every handoff is
an explicit, auditable gateway call.

If Opus is not configured, the app runs an alternate single-provider
orchestrator (or deterministic intent routing in demo mode) and clearly
labels the route. It never claims an Opus-to-Mistral handoff when that
route is not active.
"""
from __future__ import annotations

import json
import uuid
from concurrent.futures import ThreadPoolExecutor

from pydantic import BaseModel, Field, ValidationError

from ftstudio.agents.gateway import AgentGateway, AgentResponse
from ftstudio.agents.registry import list_agents
from ftstudio.audit import log as audit
from ftstudio.providers.base import ModelRequest, ProviderError
from ftstudio.providers.router import Router

PLAN_SCHEMA = """{
  "agents": ["agent_id", ...],
  "clarification_needed": str | null,
  "data_needed": [str]
}"""

SYNTH_SCHEMA = """{
  "answer_summary": str,
  "detail": str,
  "key_numbers": [{"label": str, "value": str, "source": str}],
  "agents_consulted": [str],
  "evidence": [{"source_id": str, "description": str}],
  "assumptions": [str],
  "missing_evidence": [str],
  "provenance_labels": {"facts": str, "calculations": str,
                        "rules": str, "interpretation": str,
                        "assumptions": str}
}"""

INTENT_KEYWORDS = {
    "policy-retrieval": ["policy", "ifrs", "gaap", "standard", "interpretation"],
    "accounting-event-rules": ["journal", "accounting event", "posting", "trace",
                               "lifecycle", "mortgage", "origination", "write-off",
                               "writeoff", "delinquen"],
    "sox-controls": ["control", "sox", "segregation", "evidence", "test"],
    "osfi-regulatory": ["osfi", "car", "regulatory", "return", "filing", "leverage"],
    "tax": ["tax", "hst", "gst", "qst", "cra", "provision"],
    "esg-climate": ["esg", "climate", "b-15", "sustainability", "emission"],
    "risk-ecl": ["ecl", "cecl", "impairment", "credit loss", "pd", "lgd", "stage"],
    "basel-capital": ["capital", "rwa", "basel", "risk weight"],
    "fpna-profitability": ["budget", "variance", "forecast", "profitability",
                           "margin", "profit", "revenue", "expense", "cash", "nii",
                           "actual"],
    "finance-data-catalog": ["table", "field", "data dictionary", "lineage",
                             "definition", "grain", "column"],
    "analytics-query": ["how many", "sum", "total", "count", "average", "trend",
                        "top", "compare", "recon", "reconciliation", "close",
                        "journal", "late"],
    "enterprise-application-map": ["connector", "sap", "oracle", "blackline",
                                   "anaplan", "onestream", "integration",
                                   "adapter", "erp"],
}


class ChatAnswer(BaseModel):
    answer_summary: str
    detail: str = ""
    key_numbers: list[dict[str, str]] = Field(default_factory=list)
    agents_consulted: list[str] = Field(default_factory=list)
    agent_results: list[dict] = Field(default_factory=list)
    evidence: list[dict[str, str]] = Field(default_factory=list)
    assumptions: list[str] = Field(default_factory=list)
    missing_evidence: list[str] = Field(default_factory=list)
    route: dict = Field(default_factory=dict)
    provenance: dict[str, str] = Field(default_factory=dict)
    correlation_id: str = ""
    suggested_chart: dict | None = None
    suggested_prototype: str | None = None


class Orchestrator:
    def __init__(self, router: Router, gateway: AgentGateway):
        self.router = router
        self.gateway = gateway

    def answer(self, question: str, data_classification: str = "demo",
               session_id: str = "local-demo") -> ChatAnswer:
        correlation_id = f"corr-{uuid.uuid4().hex[:12]}"
        route = self.router.orchestrator_status()
        audit.record("chat_request", correlation_id=correlation_id,
                     user_session=session_id, route=route["mode"], prompt=question)

        plan = self._plan(question, correlation_id)
        if plan.get("clarification_needed") and not plan.get("agents"):
            return ChatAnswer(
                answer_summary=f"Clarification needed: {plan['clarification_needed']}",
                route=route, correlation_id=correlation_id)

        agent_ids = plan.get("agents") or self._intent_agents(question)
        results = self._invoke_agents(agent_ids, question, data_classification)

        synthesis = self._synthesize(question, results, correlation_id)
        synthesis.route = route
        synthesis.correlation_id = correlation_id
        synthesis.agent_results = [self._public_agent_result(r) for r in results]
        self._attach_suggestions(synthesis, question)
        audit.record("chat_response", correlation_id=correlation_id,
                     agents=agent_ids, status="ok")
        return synthesis

    # ------------------------------------------------------------------
    def _plan(self, question: str, correlation_id: str) -> dict:
        """Coordinator planning. Opus when configured; keyword intent otherwise."""
        provider_name = None
        if self.router.settings.orchestrator_mode != "single-provider":
            try:
                provider = self.router.select(None, "orchestrate")
                provider_name = provider.name
            except (KeyError, PermissionError):
                provider_name = None
        if provider_name is None or provider_name == "demo":
            return {"agents": [], "clarification_needed": None,
                    "planner": "deterministic-intent"}
        prompt = (
            "You are the lead orchestration coordinator for a finance "
            "transformation studio. Available specialist agents:\n"
            + json.dumps(list_agents(), indent=1)
            + "\nUser question: " + question
            + "\nDecide which specialist agents are needed. Respond ONLY with "
            "JSON matching: " + PLAN_SCHEMA)
        try:
            response = provider.complete(ModelRequest(
                task="plan", system_prompt="You are the orchestration planner. "
                "Respond only with the JSON plan.",
                user_prompt=prompt, data_classification="demo",
                max_tokens=300, timeout_seconds=20.0))
            plan = json.loads(_extract_json(response.text))
            plan["planner"] = f"opus-route:{provider.descriptor().model_id}"
            known = {a["agent_id"] for a in list_agents()}
            plan["agents"] = [a for a in plan.get("agents", []) if a in known]
            audit.record("orchestrator_plan", correlation_id=correlation_id,
                         planner=plan["planner"], agents=plan["agents"])
            return plan
        except (ProviderError, ValueError, json.JSONDecodeError) as exc:
            audit.record("orchestrator_plan", correlation_id=correlation_id,
                         planner="fallback-intent", error=str(exc)[:200])
            return {"agents": [], "clarification_needed": None,
                    "planner": "fallback-intent"}

    def _intent_agents(self, question: str) -> list[str]:
        q = question.lower()
        scored = []
        for agent_id, kws in INTENT_KEYWORDS.items():
            score = sum(1 for kw in kws if kw in q)
            if score:
                scored.append((score, agent_id))
        scored.sort(reverse=True)
        agents = [a for _, a in scored[:3]]
        return agents or ["analytics-query", "finance-data-catalog"]

    def _invoke_agents(self, agent_ids: list[str], question: str,
                       classification: str) -> list[AgentResponse]:
        # Independent questions run in parallel; the gateway enforces each
        # agent's own scope and classification ceiling.
        with ThreadPoolExecutor(max_workers=4) as pool:
            futures = {
                aid: pool.submit(self.gateway.invoke, aid, question, classification)
                for aid in agent_ids[:4]
            }
            return [futures[aid].result() for aid in agent_ids[:4]]

    def _synthesize(self, question: str, results: list[AgentResponse],
                    correlation_id: str) -> ChatAnswer:
        try:
            provider = self.router.select(None, "chat")
        except (KeyError, PermissionError):
            provider = None
        if provider is None or provider.name == "demo":
            return self._deterministic_synthesis(question, results)

        prompt = (
            "Synthesize one grounded answer from these validated specialist "
            "agent responses. Preserve provenance: distinguish retrieved "
            "facts, deterministic calculations, configured rules, your "
            "interpretation, and assumptions. Do not invent values or "
            "citations. If agents conflict or lack evidence, say so.\n"
            "Question: " + question + "\nAgent responses:\n"
            + json.dumps([r.model_dump() for r in results], default=str)[:12000]
            + "\nRespond ONLY with JSON matching: " + SYNTH_SCHEMA)
        # The gateway's order (preferred provider first), then the router's pick,
        # so one rejected key does not cost the whole interpretation.
        chain = self.gateway._candidates("demo")
        chain += [] if provider in chain else [provider]
        failures: list[str] = []
        for provider in chain:
            try:
                response = provider.complete(ModelRequest(
                    task="chat", system_prompt="You are the finance AI assistant "
                    "synthesizer. Ground every claim in the agent evidence.",
                    user_prompt=prompt, data_classification="demo", max_tokens=1200))
            except ProviderError as exc:
                audit.record("synthesis", correlation_id=correlation_id,
                             provider=provider.name, status="provider_error",
                             error=str(exc)[:200])
                failures.append(f"{provider.name} ({exc.code}: {exc})")
                continue
            try:
                data = json.loads(_extract_json(response.text))
                answer = ChatAnswer(
                    answer_summary=data.get("answer_summary", ""),
                    detail=data.get("detail", ""),
                    key_numbers=data.get("key_numbers", []),
                    agents_consulted=data.get("agents_consulted", []),
                    evidence=data.get("evidence", []),
                    assumptions=data.get("assumptions", []),
                    missing_evidence=data.get("missing_evidence", []),
                    provenance=data.get("provenance_labels", {}),
                )
            except (ValueError, json.JSONDecodeError, ValidationError) as exc:
                audit.record("synthesis", correlation_id=correlation_id,
                             provider=provider.name, status="fallback",
                             error=str(exc)[:200])
                return self._deterministic_synthesis(
                    question, results,
                    note="Model synthesis returned invalid output; deterministic composition shown.")
            if failures:
                answer.assumptions.append(f"synthesized by {provider.name} after: " + "; ".join(failures))
            audit.record("synthesis", correlation_id=correlation_id,
                         provider=provider.name)
            return answer
        return self._deterministic_synthesis(
            question, results,
            note=f"Model synthesis failed ({'; '.join(failures)}); deterministic composition shown.")

    def _deterministic_synthesis(self, question: str, results: list[AgentResponse],
                                 note: str | None = None) -> ChatAnswer:
        sections = []
        evidence = []
        key_numbers = []
        for r in results:
            sections.append(f"[{r.agent_id}] {r.answer_summary}")
            for fact in r.retrieved_facts[:5]:
                sections.append(f"  fact ({fact.get('source_id','?')}): "
                                f"{str(fact.get('fact',''))[:200]}")
            for s in r.sources[:3]:
                # sources may be SourceRef models or dicts
                if isinstance(s, dict):
                    evidence.append({"source_id": s.get("source_id", ""),
                                     "description": s.get("location", "")})
                else:
                    evidence.append({"source_id": s.source_id,
                                     "description": s.location})
            for c in r.calculations[:3]:
                key_numbers.append({"label": c.get("description", ""),
                                    "value": "deterministic",
                                    "source": c.get("service_id", "")})
            if r.missing_evidence:
                sections.append(f"  missing evidence: {'; '.join(r.missing_evidence[:3])}")
        summary = (note or "") + (" " if note else "") + (
            "Grounded answer composed deterministically from specialist agent "
            "retrieval results." if results else
            "No specialist agent matched this question. Rephrase or ask about "
            "close, reconciliations, journals, variance, cash, ECL, or policy.")
        return ChatAnswer(
            answer_summary=summary,
            detail="\n".join(sections),
            key_numbers=key_numbers,
            agents_consulted=[r.agent_id for r in results],
            evidence=evidence,
            missing_evidence=sorted({m for r in results for m in r.missing_evidence}),
            provenance={
                "facts": "retrieved by specialist agents from the demo data pack",
                "calculations": "deterministic services (no LLM arithmetic)",
                "rules": "versioned demo rules; illustrative only",
                "interpretation": "none available in deterministic mode",
                "assumptions": "explicitly listed per agent",
            },
        )

    def _public_agent_result(self, r: AgentResponse) -> dict:
        return r.model_dump(exclude={"tool_trace_id"})

    def _attach_suggestions(self, answer: ChatAnswer, question: str) -> None:
        from ftstudio.charts.suggest import suggest_chart, suggest_prototype
        answer.suggested_chart = suggest_chart(question)
        answer.suggested_prototype = suggest_prototype(question)


def _extract_json(text: str) -> str:
    text = text.strip()
    if text.startswith("{"):
        return text
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end <= start:
        raise ValueError("no JSON object in model output")
    return text[start:end + 1]
