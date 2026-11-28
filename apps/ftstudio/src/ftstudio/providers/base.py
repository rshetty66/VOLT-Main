"""Provider-agnostic model interface and typed contracts.

Every adapter implements the same interface and maps provider-specific
failures onto a shared error taxonomy so the router can respond sensibly.
Provider implementations are replaceable; nothing outside this package
talks to a vendor API directly.
"""
from __future__ import annotations

import abc
from dataclasses import dataclass, field
from typing import Any

# Data classification ladder. An external provider must be approved up to
# the classification of the data being sent.
CLASSIFICATION_ORDER = ["demo", "internal", "confidential", "restricted"]


class ProviderError(Exception):
    code = "provider_error"


class ProviderTimeout(ProviderError):
    code = "provider_timeout"


class ProviderRateLimit(ProviderError):
    code = "provider_rate_limit"


class ProviderAuthError(ProviderError):
    code = "provider_auth_error"


class ProviderUnavailable(ProviderError):
    code = "provider_unavailable"


class ProviderBadOutput(ProviderError):
    code = "provider_bad_output"


@dataclass
class ModelRequest:
    task: str                      # chat | plan | summarize | agent_*
    system_prompt: str
    user_prompt: str
    data_classification: str = "demo"
    max_tokens: int = 1024
    temperature: float = 0.1
    timeout_seconds: float = 30.0
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass
class ModelResponse:
    provider: str
    model_id: str
    text: str
    usage: dict[str, int] = field(default_factory=dict)
    latency_ms: int = 0
    raw: dict[str, Any] = field(default_factory=dict)


@dataclass
class ProviderDescriptor:
    provider: str
    model_id: str
    route: str                     # hosted-api | self-hosted | local
    tasks: list[str]
    configured: bool
    max_classification: str = "demo"
    caveats: str = ""


class ModelProvider(abc.ABC):
    """All adapters must implement this interface."""

    name: str = "base"

    @abc.abstractmethod
    def descriptor(self) -> ProviderDescriptor: ...

    @abc.abstractmethod
    def complete(self, request: ModelRequest) -> ModelResponse: ...

    def is_configured(self) -> bool:
        return True

    def check_reachability(self) -> dict:
        """Optional lightweight endpoint check. Must never send prompt content."""
        return {"reachable": None, "note": "reachability check not implemented"}
