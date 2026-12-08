from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_healthz() -> None:
    r = client.get("/healthz")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_root_responds() -> None:
    assert client.get("/").status_code == 200


def test_pages_are_cross_origin_isolated() -> None:
    for path in ("/", "/healthz"):
        r = client.get(path)
        assert r.headers["cross-origin-opener-policy"] == "same-origin"
        assert r.headers["cross-origin-embedder-policy"] == "require-corp"
