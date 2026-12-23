from __future__ import annotations

import asyncio
import threading
import time
from typing import Any

from app.core.config import SimulationConfig
from app.simulation.engine import EcosystemEngine
from app.simulation.presets import build_config


class SimulationRuntime:
    """Owns the single authoritative engine and schedules ticks and broadcasts."""

    def __init__(self, preset_id: str = "balanced", seed: int = 42):
        self.lock = threading.RLock()
        self.preset_id = preset_id
        self.seed = seed
        self.engine = EcosystemEngine(build_config(preset_id, seed), preset_id=preset_id)
        self._subscribers: set[asyncio.Queue[dict[str, Any]]] = set()
        self._task: asyncio.Task[None] | None = None
        self._stopping = False
        self._force_broadcast = True

    async def start(self) -> None:
        self._stopping = False
        with self.lock:
            self.engine.running = True
        self._task = asyncio.create_task(self._run_loop(), name="eco-emerge-runtime")

    async def stop(self) -> None:
        self._stopping = True
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None
        with self.lock:
            self.engine.running = False

    async def _run_loop(self) -> None:
        last_time = time.perf_counter()
        last_broadcast = 0.0
        accumulator = 0.0

        while not self._stopping:
            now = time.perf_counter()
            dt = min(0.25, max(0.0, now - last_time))
            last_time = now

            with self.lock:
                if self.engine.running:
                    accumulator += dt * self.engine.config.ticks_per_second * self.engine.config.speed_multiplier
                    steps = min(32, int(accumulator))
                    if steps > 0:
                        self.engine.step(steps)
                        accumulator -= steps
                    accumulator = min(accumulator, 5.0)
                else:
                    accumulator = 0.0

                should_broadcast = (now - last_broadcast) >= 0.05 and (
                    self._subscribers and (self.engine.running or self._force_broadcast)
                )
                payload = self.engine.snapshot(include_history=False) if should_broadcast else None
                self._force_broadcast = False

            if payload is not None:
                for queue in list(self._subscribers):
                    if queue.full():
                        try:
                            queue.get_nowait()
                        except asyncio.QueueEmpty:
                            pass
                    try:
                        queue.put_nowait(payload)
                    except asyncio.QueueFull:
                        pass
                last_broadcast = now

            await asyncio.sleep(0.02)

    def subscribe(self) -> asyncio.Queue[dict[str, Any]]:
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=2)
        self._subscribers.add(queue)
        with self.lock:
            initial = self.engine.snapshot(include_history=True)
        queue.put_nowait(initial)
        return queue

    def unsubscribe(self, queue: asyncio.Queue[dict[str, Any]]) -> None:
        self._subscribers.discard(queue)

    def mark_dirty(self) -> None:
        self._force_broadcast = True

    def snapshot(self, include_history: bool = True) -> dict[str, Any]:
        with self.lock:
            return self.engine.snapshot(include_history=include_history)

    def start_simulation(self) -> dict[str, Any]:
        with self.lock:
            self.engine.running = True
        self.mark_dirty()
        return self.snapshot(False)

    def pause_simulation(self) -> dict[str, Any]:
        with self.lock:
            self.engine.running = False
        self.mark_dirty()
        return self.snapshot(False)

    def step_simulation(self, steps: int = 1) -> dict[str, Any]:
        with self.lock:
            self.engine.running = False
            self.engine.step(max(1, min(2000, steps)))
        self.mark_dirty()
        return self.snapshot(False)

    def reset(self, preset_id: str, seed: int, overrides: dict[str, Any] | None = None, autoplay: bool = True) -> dict[str, Any]:
        config: SimulationConfig = build_config(preset_id, seed, overrides)
        with self.lock:
            self.engine = EcosystemEngine(config, preset_id=preset_id)
            self.engine.running = autoplay
        self.mark_dirty()
        return self.snapshot(True)

    def update_config(self, changes: dict[str, Any]) -> dict[str, Any]:
        with self.lock:
            self.engine.update_config(changes)
            snapshot = self.engine.snapshot(False)
        self.mark_dirty()
        return snapshot

    def intervene(self, action: str, intensity: float = 1.0) -> dict[str, Any]:
        with self.lock:
            self.engine.intervene(action, intensity)
            snapshot = self.engine.snapshot(False)
        self.mark_dirty()
        return snapshot
