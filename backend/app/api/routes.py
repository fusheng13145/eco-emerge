from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

from app.services.runtime import SimulationRuntime
from app.simulation.presets import PRESETS, build_config

router = APIRouter()
ws_router = APIRouter()


class ResetRequest(BaseModel):
    preset_id: str = "balanced"
    seed: int = Field(default=42, ge=0, le=2147483647)
    overrides: dict[str, Any] | None = None
    autoplay: bool = True


class StepRequest(BaseModel):
    steps: int = Field(default=1, ge=1, le=2000)


class ConfigRequest(BaseModel):
    changes: dict[str, Any]


class InterventionRequest(BaseModel):
    action: str
    intensity: float = Field(default=1.0, ge=0.25, le=3.0)


def get_runtime(request: Request) -> SimulationRuntime:
    return request.app.state.runtime


@router.get("/health")
def health(request: Request) -> dict[str, Any]:
    runtime = get_runtime(request)
    snapshot = runtime.snapshot(False)
    return {
        "status": "ok",
        "service": "eco-emerge",
        "tick": snapshot["tick"],
        "running": snapshot["running"],
        "agents": snapshot["populations"]["total"],
    }


@router.get("/presets")
def presets() -> list[dict[str, Any]]:
    items = []
    for preset_id, meta in PRESETS.items():
        cfg = build_config(preset_id).model_dump()
        items.append(
            {
                "id": preset_id,
                "name": meta["name"],
                "en_name": meta["en_name"],
                "subtitle": meta["subtitle"],
                "description": meta["description"],
                "accent": meta["accent"],
                "tags": meta["tags"],
                "config": cfg,
            }
        )
    return items


@router.get("/simulation/snapshot")
def get_snapshot(request: Request, include_history: bool = Query(default=True)) -> dict[str, Any]:
    return get_runtime(request).snapshot(include_history=include_history)


@router.post("/simulation/reset")
def reset_simulation(body: ResetRequest, request: Request) -> dict[str, Any]:
    runtime = get_runtime(request)
    if body.preset_id not in PRESETS:
        raise HTTPException(status_code=404, detail=f"未知场景预设: {body.preset_id}")
    try:
        build_config(body.preset_id, body.seed, body.overrides)
        return runtime.reset(body.preset_id, body.seed, body.overrides, body.autoplay)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/simulation/start")
def start_simulation(request: Request) -> dict[str, Any]:
    return get_runtime(request).start_simulation()


@router.post("/simulation/pause")
def pause_simulation(request: Request) -> dict[str, Any]:
    return get_runtime(request).pause_simulation()


@router.post("/simulation/step")
def step_simulation(body: StepRequest, request: Request) -> dict[str, Any]:
    return get_runtime(request).step_simulation(body.steps)


@router.post("/simulation/config")
def update_config(body: ConfigRequest, request: Request) -> dict[str, Any]:
    try:
        return get_runtime(request).update_config(body.changes)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/simulation/interventions")
def trigger_intervention(body: InterventionRequest, request: Request) -> dict[str, Any]:
    try:
        return get_runtime(request).intervene(body.action, body.intensity)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/simulation/agents/{agent_id}")
def get_agent(agent_id: int, request: Request) -> dict[str, Any]:
    runtime = get_runtime(request)
    with runtime.lock:
        detail = runtime.engine.get_agent_detail(agent_id)
    if detail is None:
        raise HTTPException(status_code=404, detail="该个体已死亡或不存在")
    return detail


@ws_router.websocket("/ws/simulation")
async def simulation_socket(websocket: WebSocket) -> None:
    await websocket.accept()
    runtime: SimulationRuntime = websocket.app.state.runtime
    queue = runtime.subscribe()
    try:
        while True:
            payload = await queue.get()
            await websocket.send_json(payload)
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        runtime.unsubscribe(queue)
