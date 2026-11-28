from fastapi.testclient import TestClient

TOKEN = "t" * 40


def _client(monkeypatch, tmp_path, token=TOKEN, env="local-demo"):
    monkeypatch.setenv("FTSTUDIO_DB_PATH", str(tmp_path / "auth.db"))
    monkeypatch.setenv("FTSTUDIO_TOKEN", token)
    monkeypatch.setenv("FTSTUDIO_ENV", env)
    from ftstudio.config import reset_settings
    reset_settings()
    from ftstudio.api.server import create_app
    return TestClient(create_app())


def test_health_is_open_but_other_routes_need_the_token(monkeypatch, tmp_path):
    c = _client(monkeypatch, tmp_path)
    assert c.get("/api/health").status_code == 200
    assert c.get("/api/status").status_code == 401
    assert c.post("/api/admin/seed").status_code == 401
    assert c.get("/api/status", headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert c.get("/api/status", headers={"Authorization": f"Bearer {TOKEN}"}).status_code == 200


def test_refuses_to_start_without_a_strong_token_outside_local_demo(monkeypatch, tmp_path):
    import pytest
    with pytest.raises(RuntimeError):
        _client(monkeypatch, tmp_path, token="short", env="render")


def test_cors_is_off_by_default(monkeypatch, tmp_path):
    monkeypatch.delenv("FTSTUDIO_CORS_ORIGINS", raising=False)
    c = _client(monkeypatch, tmp_path)
    r = c.get("/api/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in r.headers
