"""Model router / selector.

Routes requests to the explicitly selected provider, or to the best
configured provider for the task. Policy: data whose classification exceeds
the selected provider's approved ceiling never goes to an external hosted
route - it stays with the demo provider or is refused. There is no silent
external fallback for restricted data.
"""
from __future__ import annotations

from ftstudio.audit import log as audit
from ftstudio.config import Settings
from ftstudio.providers.base import (
    CLASSIFICATION_ORDER,
    ModelProvider,
    ModelRequest,
    ModelResponse,
)
from ftstudio.providers.demo_provider import DemoProvider

ORCHESTRATOR_TASK = "orchestrate"


class Router:
    def __init__(self, providers: list[ModelProvider], settings: Settings):
        self.providers = {p.name: p for p in providers}
        self.settings = settings
        self._demo = next((p for p in providers if isinstance(p, DemoProvider)), None)
        if self._demo is None:
            self._demo = DemoProvider()
            self.providers[self._demo.name] = self._demo

    def status(self) -> dict:
        return {
            "providers": [
                {**p.descriptor().__dict__, "reachable_check": None}
                for p in self.providers.values()
            ],
            "orchestrator": self.orchestrator_status(),
            "max_data_classification": self.settings.max_data_classification,
        }

    def orchestrator_status(self) -> dict:
        opus = self.providers.get("anthropic")
        if opus and opus.is_configured():
            return {"coordinator": "opus", "model": opus.descriptor().model_id,
                    "mode": "opus-led orchestration",
                    "note": "Opus coordinates; specialist agents run on "
                            "configured Mistral or compatible endpoints."}
        return {"coordinator": "single-provider",
                "model": self._first_configured_non_demo(),
                "mode": "alternate-orchestrator",
                "note": "Opus not configured. Route is clearly labeled "
                        "single-provider; no Opus-to-Mistral handoff is "
                        "claimed."}

    def _first_configured_non_demo(self) -> str | None:
        for name in ("mistral", "openai-compatible"):
            p = self.providers.get(name)
            if p and p.is_configured():
                return f"{name}:{p.descriptor().model_id}"
        return None

    def _classification_ok(self, provider: ModelProvider, classification: str) -> bool:
        if provider.name == "demo":
            return True
        if provider.descriptor().route == "local":
            return True
        ceiling = provider.descriptor().max_classification
        return (CLASSIFICATION_ORDER.index(classification)
                <= CLASSIFICATION_ORDER.index(ceiling)
                and CLASSIFICATION_ORDER.index(classification)
                <= CLASSIFICATION_ORDER.index(self.settings.max_data_classification))

    def select(self, provider_name: str | None, task: str,
               data_classification: str = "demo") -> ModelProvider:
        """Explicit selection wins; otherwise task-appropriate configured provider."""
        if provider_name:
            p = self.providers.get(provider_name)
            if p is None:
                raise KeyError(f"unknown provider '{provider_name}'")
            if not p.is_configured():
                raise KeyError(f"provider '{provider_name}' is not configured")
            if not self._classification_ok(p, data_classification):
                raise PermissionError(
                    f"data classification '{data_classification}' exceeds the "
                    f"approved ceiling for provider '{provider_name}'")
            return p

        # Auto mode: for orchestration prefer Opus if configured.
        if task == ORCHESTRATOR_TASK:
            opus = self.providers.get("anthropic")
            if opus and opus.is_configured() and self._classification_ok(
                    opus, data_classification):
                return opus
        for name in ("mistral", "openai-compatible"):
            p = self.providers.get(name)
            if p and p.is_configured() and task in p.descriptor().tasks \
                    and self._classification_ok(p, data_classification):
                return p
        return self._demo

    def complete(self, request: ModelRequest,
                 provider_name: str | None = None) -> tuple[ModelResponse, str]:
        provider = self.select(provider_name, request.task,
                               request.data_classification)
        external = provider.descriptor().route != "local" and provider.name != "demo"
        audit.record(
            "model_call",
            provider=provider.name,
            model_id=provider.descriptor().model_id,
            task=request.task,
            data_classification=request.data_classification,
            external_transmission=external,
        )
        response = provider.complete(request)
        return response, provider.name
