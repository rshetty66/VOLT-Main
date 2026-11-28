import os
import sys
from pathlib import Path

import pytest

SRC = Path(__file__).resolve().parents[1] / "src"
sys.path.insert(0, str(SRC))

from ftstudio.config import reset_settings  # noqa: E402
from ftstudio.seed.generator import DataPackParams, generate_pack  # noqa: E402
from ftstudio.seed.store import seed_database  # noqa: E402


@pytest.fixture()
def pack():
    return generate_pack(DataPackParams())


@pytest.fixture()
def demo_db(tmp_path, pack):
    db = str(tmp_path / "demo.db")
    seed_database(db, pack)
    return db


@pytest.fixture()
def app_client(tmp_path, monkeypatch):
    db = str(tmp_path / "app_demo.db")
    monkeypatch.setenv("FTSTUDIO_DB_PATH", db)
    monkeypatch.delenv("MISTRAL_API_KEY", raising=False)
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_COMPATIBLE_BASE_URL", raising=False)
    reset_settings()
    from fastapi.testclient import TestClient
    from ftstudio.api.server import create_app
    app = create_app()
    with TestClient(app) as client:
        yield client
    reset_settings()
