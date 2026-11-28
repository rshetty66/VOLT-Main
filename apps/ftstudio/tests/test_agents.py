"""Gateway and orchestration tests: schema validation, scoping, fallback."""
import json

import pytest

from ftstudio.agents.gateway import AgentGateway, AgentResponse
from ftstudio.agents.orchestrator import Orchestrator
from ftstudio.agents.registry import get_agent, list_agents
from ftstudio.config import Settings
from ftstudio.providers.base import (
    ModelProvider,
    ModelRequest,
    ModelResponse,
    ProviderTimeout,
)
from ftstudio.providers.demo_provider import DemoProvider
from ftstudio.providers.mistral_adapter import MistralProvider
from ftstudio.providers.router import Router


class FakeRetrieval:
    def run_template(self, name, params=None, row_limit=500):
        return {"template": name, "params": params or [], "columns": ["x"],
                "rows": [{"x": 1}], "row_count": 1, "truncated": False,
                "provenance": {"readonly": True}}

    def search_knowledge(self, scope=""):
        return self.run_template("knowledge_search")

    def table_names(self):
        return ["fact_gl_balance"]

    def connector_catalog(self):
        return {"rows": [{"product": "mock"}], "row_count": 1}

    def variance_by_period(self):
        return self.run_template("variance_by_period")

    def ecl_by_period(self):
        return self.run_template("ecl_by_period")

    def controls_by_process(self):
        return self.run_template("controls_by_process")


class ScriptedProvider(ModelProvider):
    """Returns canned JSON agent responses without network calls."""

    name = "scripted"

    def __init__(self, payload):
        self._payload = payload
        self.received = []

    def descriptor(self):
        from ftstudio.providers.base import ProviderDescriptor
        return ProviderDescriptor("scripted", "scripted-model", "local",
                                  ["chat", "plan"], True)

    def complete(self, request: ModelRequest) -> ModelResponse:
        self.received.append(request)
        return ModelResponse(provider="scripted", model_id="scripted-model",
                             text=json.dumps(self._payload))


class ConfiguredChatProvider(ScriptedProvider):
    """A configured non-demo chat provider (stand-in for Mistral/etc.)
    without any network access."""

    name = "configured-chat"

    def descriptor(self):
        from ftstudio.providers.base import ProviderDescriptor
        return ProviderDescriptor("configured-chat", "chat-model-v1", "local",
                                  ["chat", "plan", "summarize"], True)


def test_registry_lists_twelve_specialists():
    agents = list_agents()
    assert len(agents) == 12
    assert {a["agent_id"] for a in agents} >= {
        "policy-retrieval", "accounting-event-rules", "sox-controls",
        "osfi-regulatory", "tax", "esg-climate", "risk-ecl",
        "basel-capital", "fpna-profitability", "finance-data-catalog",
        "analytics-query", "enterprise-application-map"}


def test_unknown_agent_denied():
    with pytest.raises(KeyError):
        get_agent("not-an-agent")


def test_agent_response_schema_validation():
    AgentResponse.model_validate({
        "agent_id": "tax", "answer_summary": "ok",
        "retrieved_facts": [{"fact": "f", "source_id": "s"}],
        "sources": [{"source_id": "s"}]})


def test_gateway_deterministic_fallback_when_no_llm():
    gw = AgentGateway(FakeRetrieval(), {"demo": DemoProvider()})
    resp = gw.invoke("risk-ecl", "What is the ECL allowance?")
    assert resp.status == "ok"
    assert resp.model_id == "deterministic-fallback"
    assert resp.retrieved_facts  # grounded in retrieval output
    assert "no model provider configured" in " ".join(resp.missing_evidence)


def test_gateway_validates_model_output_schema():
    bad = ScriptedProvider({"agent_id": "WRONG-AGENT", "answer_summary": "x"})
    gw = AgentGateway(FakeRetrieval(), {"demo": bad})
    resp = gw.invoke("tax", "tax question")
    # malformed/mismatched model output -> deterministic fallback, not the bad data
    assert resp.model_id == "deterministic-fallback"


def test_gateway_provider_error_degrades_gracefully():
    class TimeoutProvider(ScriptedProvider):
        def complete(self, request):
            raise ProviderTimeout("timed out")

    gw = AgentGateway(FakeRetrieval(), {"demo": TimeoutProvider({})})
    resp = gw.invoke("sox-controls", "control question")
    # graceful partial result: deterministic evidence retained, degradation flagged
    assert resp.status in ("error", "degraded")
    assert "timed out" in resp.answer_summary or resp.missing_evidence


def test_agent_stays_within_its_scope():
    """A prohibited cross-scope access is denied: the tax agent has no ECL tool."""
    spec = get_agent("tax")
    assert "ecl_by_period" not in spec.tools
    assert "controls_by_process" not in spec.tools


def test_orchestrator_single_provider_mode_is_labeled():
    # A configured non-demo chat provider (no Opus): route must be labeled
    # single-provider, and answers must stay grounded.
    router = Router([DemoProvider(), ConfiguredChatProvider({})], Settings())
    gw = AgentGateway(FakeRetrieval(), router.providers)
    orch = Orchestrator(router, gw)
    answer = orch.answer("What are the top reconciliation root causes?")
    assert answer.route["coordinator"] == "single-provider"
    assert "not configured" in answer.route["note"]
    assert answer.agents_consulted
    assert answer.agent_results[0]["retrieved_facts"]


def test_orchestrator_opus_route_declared_only_when_configured():
    opus = ScriptedProvider({"agents": ["risk-ecl"],
                             "clarification_needed": None})
    opus.name = "anthropic"  # registered as the Anthropic/Opus adapter
    router = Router([DemoProvider(), opus], Settings())
    gw = AgentGateway(FakeRetrieval(), router.providers)
    orch = Orchestrator(router, gw)
    answer = orch.answer("Explain the ECL allowance")
    assert answer.route["coordinator"] == "opus"
    # the scripted provider received the planning prompt through the gateway
    assert any("orchestration" in r.system_prompt for r in opus.received)
