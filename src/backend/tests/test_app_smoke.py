"""Smoke tests: the app starts, the ML model loads and search works."""

from app.api.v1.endpoints import properties


def test_root(client):
    r = client.get("/")
    assert r.status_code == 200


def test_ml_model_is_loaded():
    # filter_ranker.pkl must load with the pinned scikit-learn version.
    assert properties.ranker_bundle is not None
    assert {"model", "vectorizer"} <= set(properties.ranker_bundle)


def test_search_uses_model(client):
    r = client.get("/api/v1/properties/", params={"search": "apartment in lahore"})
    assert r.status_code == 200
    results = r.json()
    assert isinstance(results, list)
    if results:
        assert "relevance_score" in results[0]


# ------------------------------------------------------------------ health checks


def test_liveness(client):
    r = client.get("/health/live")
    assert r.status_code == 200 and r.json() == {"status": "ok"}


def test_readiness_reports_db_and_model(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "database": "ok", "ml_model": "loaded"}


def test_readiness_returns_503_without_leaking_details(client, monkeypatch, caplog):
    import app.main as main

    class BrokenEngine:
        def connect(self):
            raise RuntimeError("SECRET-DB-HOST 10.1.2.3 password=hunter2")

    monkeypatch.setattr(main, "engine", BrokenEngine())
    r = client.get("/health")
    assert r.status_code == 503
    assert r.json() == {"status": "unavailable", "database": "unreachable", "ml_model": "loaded"}
    assert "SECRET" not in r.text and "hunter2" not in r.text
    assert "SECRET-DB-HOST" in caplog.text  # logged server-side only


def test_liveness_does_not_depend_on_db(client, monkeypatch):
    import app.main as main

    class BrokenEngine:
        def connect(self):
            raise RuntimeError("db down")

    monkeypatch.setattr(main, "engine", BrokenEngine())
    assert client.get("/health/live").status_code == 200


# ------------------------------------------------------------------ Prometheus metrics


def test_metrics_endpoint_exposes_http_metrics(client):
    client.get("/api/v1/properties/")
    client.get("/api/v1/properties/999999")          # 404, counted under the route template
    r = client.get("/metrics")
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/plain")
    body = r.text
    assert "http_requests_total" in body and "http_request_duration_seconds_bucket" in body
    assert 'path="/api/v1/properties/{property_id}"' in body   # template, not raw id
    assert 'status="404"' in body
    assert "/999999" not in body


def test_errors_are_counted_as_5xx(monkeypatch):
    from fastapi.testclient import TestClient

    from app.api.v1.endpoints import properties
    from app.main import app

    monkeypatch.setattr(properties, "rank_properties_with_model",
                        lambda *a, **k: (_ for _ in ()).throw(RuntimeError("boom")))
    with TestClient(app, raise_server_exceptions=False) as c:
        assert c.get("/api/v1/properties/").status_code == 500
        assert 'path="/api/v1/properties/",status="500"' in c.get("/metrics").text.replace('method="GET",', "")
