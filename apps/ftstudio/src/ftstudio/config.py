"""Application configuration.

Values come from environment variables only. No secrets are ever hardcoded
or logged. See .env.example for the full list.
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path


def _env(name: str, default: str = "") -> str:
    # Values pasted into a hosting dashboard often carry quotes or stray whitespace; neither is ever part of a key.
    return os.environ.get(name, default).strip().strip('"').strip("'").strip()


@dataclass
class Settings:
    env: str = field(default_factory=lambda: _env("FTSTUDIO_ENV", "local-demo"))
    db_path: str = field(
        default_factory=lambda: _env("FTSTUDIO_DB_PATH", "data/local/ftstudio_demo.db")
    )
    host: str = field(default_factory=lambda: _env("FTSTUDIO_HOST", "127.0.0.1"))
    port: int = field(default_factory=lambda: int(_env("FTSTUDIO_PORT", "8642") or 8642))

    # Model providers - all optional. Empty means "not configured".
    mistral_api_key: str = field(default_factory=lambda: _env("MISTRAL_API_KEY"))
    mistral_chat_model: str = field(
        default_factory=lambda: _env("MISTRAL_CHAT_MODEL", "mistral-large-latest")
    )
    openai_base_url: str = field(default_factory=lambda: _env("OPENAI_COMPATIBLE_BASE_URL"))
    openai_api_key: str = field(default_factory=lambda: _env("OPENAI_COMPATIBLE_API_KEY"))
    openai_model: str = field(default_factory=lambda: _env("OPENAI_COMPATIBLE_MODEL"))
    anthropic_api_key: str = field(default_factory=lambda: _env("ANTHROPIC_API_KEY"))
    anthropic_orchestrator_model: str = field(
        default_factory=lambda: _env("ANTHROPIC_ORCHESTRATOR_MODEL", "claude-opus-4-5")
    )
    # Provider the specialists and synthesis try first; others are fallbacks.
    preferred_provider: str = field(
        default_factory=lambda: _env("FTSTUDIO_PREFERRED_PROVIDER", "anthropic")
    )
    orchestrator_mode: str = field(
        default_factory=lambda: _env("FTSTUDIO_ORCHESTRATOR", "auto")
    )

    # Highest data classification the app may send to an external model.
    max_data_classification: str = field(
        default_factory=lambda: _env("FTSTUDIO_MAX_DATA_CLASSIFICATION", "demo")
    )

    # Databricks (optional; Free Edition is learning-only, non-commercial).
    databricks_host: str = field(default_factory=lambda: _env("DATABRICKS_HOST"))
    databricks_http_path: str = field(default_factory=lambda: _env("DATABRICKS_HTTP_PATH"))
    databricks_token: str = field(default_factory=lambda: _env("DATABRICKS_ACCESS_TOKEN"))
    databricks_catalog: str = field(
        default_factory=lambda: _env("DATABRICKS_CATALOG", "main")
    )
    databricks_schema: str = field(
        default_factory=lambda: _env("DATABRICKS_SCHEMA", "ftstudio_demo")
    )

    @property
    def data_root(self) -> Path:
        return Path(self.db_path).parent

    def provider_status(self) -> dict:
        """Configuration status only. Never returns key values."""
        return {
            "mistral": {
                "configured": bool(self.mistral_api_key),
                "model": self.mistral_chat_model if self.mistral_api_key else None,
                "route": "hosted-api",
            },
            "openai_compatible": {
                "configured": bool(self.openai_base_url and self.openai_api_key),
                "model": self.openai_model if (self.openai_base_url and self.openai_api_key) else None,
                "route": "self-hosted-or-compatible",
            },
            "anthropic": {
                "configured": bool(self.anthropic_api_key),
                "model": self.anthropic_orchestrator_model if self.anthropic_api_key else None,
                "route": "hosted-api",
                "role": "orchestrator-coordinator",
            },
            "demo": {
                "configured": True,
                "model": "deterministic-demo",
                "route": "local",
                "role": "always-available fallback; no LLM call",
            },
        }

    def databricks_status(self) -> dict:
        return {
            "configured": bool(self.databricks_host and self.databricks_token),
            "host_set": bool(self.databricks_host),
            "http_path_set": bool(self.databricks_http_path),
            "catalog": self.databricks_catalog,
            "schema": self.databricks_schema,
            "note": (
                "Databricks Free Edition is intended for learning and "
                "experimentation only: quota-limited, serverless-only, "
                "non-commercial. Not a production or client-delivery environment."
            ),
        }


_settings: Settings | None = None


def get_settings() -> Settings:
    global _settings
    if _settings is None:
        _settings = Settings()
    return _settings


def reset_settings() -> None:
    global _settings
    _settings = None
