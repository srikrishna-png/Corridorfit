"""FastAPI integration tests for CorridorFit."""

from __future__ import annotations

from fastapi.testclient import TestClient
from backend.main import create_app


def test_corridor_api_flow():
    client = TestClient(create_app())

    h = client.get("/api/health")
    assert h.status_code == 200
    assert h.json()["corridor_count"] >= 5

    ex = client.post("/api/optimize", json={"corridor_id": "spec_ev_exercise", "k_units": 3, "lo": 1, "hi": 20, "persist_run": True})
    assert ex.status_code == 200
    body = ex.json()
    assert body["status"] == "OPTIMAL"
    assert body["optimal_spacing"] == 9
    assert body["naive_overestimates"] is True
    assert body["proof"]["verified"] is True
    assert body["placement"]["placed_positions"] == [0, 9, 20]
    assert "Server-Timing" in ex.headers

    # Create, update, delete custom corridor preset
    c = client.post("/api/corridors", json={"name": "Smoke Hwy", "positions": [0, 5, 12, 20], "k_units": 3, "unit": "km"})
    assert c.status_code == 200
    cid = c.json()["corridor"]["corridor_id"]
    u = client.put(f"/api/corridors/{cid}", json={"name": "Smoke Hwy v2", "positions": [0, 6, 12, 24], "k_units": 3, "unit": "km"})
    assert u.status_code == 200 and u.json()["corridor"]["name"] == "Smoke Hwy v2"
    assert client.delete(f"/api/corridors/{cid}").status_code == 200

    # Sensitivity + What-If + Edge Cases + Fuzz + Export
    wi = client.post("/api/what-if", json={"positions": [0, 2, 5, 9, 14, 20], "k_units": 3, "spacing": 10})
    assert wi.status_code == 200 and wi.json()["feasible"] is False
    sens = client.post("/api/sensitivity", json={"positions": [0, 2, 5, 9, 14, 20], "max_k": 5})
    assert sens.status_code == 200 and len(sens.json()["points"]) == 4
    ec = client.post("/api/edge-cases/run")
    assert ec.status_code == 200 and ec.json()["passed"] == 10
    fz = client.post("/api/edge-cases/fuzz", json={"num_cases": 50, "seed": 11})
    assert fz.status_code == 200 and fz.json()["failed"] == 0
    an = client.get("/api/analytics?range=all&status=all")
    assert an.status_code == 200 and an.json()["total_runs"] >= 1
    rid = an.json()["runs"][0]["run_id"]
    assert client.get(f"/api/runs/{rid}/export?format=csv").status_code == 200


def test_corridor_api_hardening_and_metrics():
    client = TestClient(create_app())

    # Raw NaN JSON returns clean 422 (never 500)
    assert client.post("/api/optimize", content='{"positions":[0,NaN,20],"k_units":2}', headers={"Content-Type": "application/json"}).status_code == 422

    # StrictInt rejects bools & floats
    assert client.post("/api/optimize", json={"positions": [0, True, 20], "k_units": 2}).status_code == 422
    assert client.post("/api/optimize", json={"positions": [0, 5.5, 20], "k_units": 2}).status_code == 422
    assert client.post("/api/what-if", json={"positions": [-1, 10], "k_units": 2, "spacing": 5}).status_code == 422
    assert client.post("/api/what-if", json={"positions": [0, 10], "k_units": 0, "spacing": 5}).status_code == 422

    # Malformed JSON upload returns 422
    assert client.post("/api/corridors/upload", files={"file": ("bad.json", b"{broken", "application/json")}).status_code == 422

    # Mini-bench guards invalid num_positions > span + 1
    assert client.post("/api/benchmarks/run", json={"num_positions": 5000, "span": 100, "target_gap": 50}).status_code == 422

    # CSV formula neutralization
    from backend.api.routes import _csv_safe
    assert _csv_safe("=HYPERLINK(\"x\")").startswith('"\'=')

    # Metrics + /api/runs/compare
    r1 = client.post("/api/optimize", json={"positions": [0, 2, 5, 9, 14, 20], "k_units": 3, "algorithm": "binary_max", "measure_memory": True, "persist_run": True})
    r2 = client.post("/api/optimize", json={"positions": [0, 2, 5, 9, 14, 20], "k_units": 3, "algorithm": "exponential_max", "measure_memory": True, "persist_run": True})
    assert r1.status_code == 200 and r2.status_code == 200
    assert r1.json()["unit"] == "km"
    assert r1.json()["solve"]["peak_mem_kb"] is not None
    cmp_res = client.post("/api/runs/compare", json={"run_ids": [r1.json()["run_id"], r2.json()["run_id"]]})
    assert cmp_res.status_code == 200 and "winner_run_id" in cmp_res.json()

    an = client.get("/api/analytics?range=all&status=all").json()
    assert "avg_p95_ms" in an and "avg_peak_mem_kb" in an and "by_algorithm" in an
