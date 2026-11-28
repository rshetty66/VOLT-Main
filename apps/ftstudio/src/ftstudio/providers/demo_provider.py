"""Deterministic no-LLM demo provider.

Always available, requires no key, makes no network call. Produces grounded,
template-based responses from the query service and metric catalog so the
local demo works end to end without any model credentials. It never claims
to be an LLM and never invents data: it composes answers from deterministic
results passed in by the caller.
"""
from __future__ import annotations

import time

from ftstudio.providers.base import (
    ModelProvider,
    ModelRequest,
    ModelResponse,
    ProviderDescriptor,
)


class DemoProvider(ModelProvider):
    name = "demo"

    def __init__(self, responder=None):
        # responder: optional callable(task, user_prompt, metadata) -> str
        self._responder = responder

    def descriptor(self) -> ProviderDescriptor:
        return ProviderDescriptor(
            provider="demo",
            model_id="deterministic-demo",
            route="local",
            tasks=["chat", "summarize", "plan"],
            configured=True,
            max_classification="restricted",
            caveats="Not an LLM. Composes grounded answers from deterministic "
                    "queries with fixed templates. No generative capability.",
        )

    def complete(self, request: ModelRequest) -> ModelResponse:
        started = time.perf_counter()
        if self._responder is None:
            text = ("Demo mode: no model provider is configured. This answer was "
                    "composed deterministically from the synthetic demo data. "
                    "Configure a provider in .env to enable generative answers.")
        else:
            text = self._responder(request.task, request.user_prompt, request.metadata)
        return ModelResponse(
            provider=self.name,
            model_id="deterministic-demo",
            text=text,
            usage={"prompt_tokens": 0, "completion_tokens": 0},
            latency_ms=int((time.perf_counter() - started) * 1000),
        )
