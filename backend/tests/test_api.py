from fastapi.testclient import TestClient

from app.main import create_app


def test_rest_lifecycle_and_websocket_snapshot():
    app = create_app()
    with TestClient(app) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        assert health.json()["status"] == "ok"

        presets = client.get("/api/presets").json()
        assert len(presets) == 5

        paused = client.post("/api/simulation/pause").json()
        assert paused["running"] is False
        tick = paused["tick"]

        stepped = client.post("/api/simulation/step", json={"steps": 5}).json()
        assert stepped["tick"] == tick + 5
        assert "history" in client.get("/api/simulation/snapshot").json()

        updated = client.post("/api/simulation/config", json={"changes": {"grass_regrowth": 0.09}}).json()
        assert updated["config"]["grass_regrowth"] == 0.09

        reset = client.post(
            "/api/simulation/reset",
            json={"preset_id": "cambrian", "seed": 2026, "autoplay": False},
        ).json()
        assert reset["preset_id"] == "cambrian"
        assert reset["config"]["seed"] == 2026
        assert reset["running"] is False

        agents = reset["agents"]
        assert agents
        detail = client.get(f"/api/simulation/agents/{agents[0]['id']}")
        assert detail.status_code == 200
        assert "genome" in detail.json()

        bad = client.post("/api/simulation/interventions", json={"action": "unknown"})
        assert bad.status_code == 422

        with client.websocket_connect("/ws/simulation") as ws:
            initial = ws.receive_json()
            assert initial["type"] == "snapshot"
            assert "history" in initial
            client.post("/api/simulation/step", json={"steps": 2})
            following = ws.receive_json()
            assert following["tick"] >= initial["tick"] + 2
