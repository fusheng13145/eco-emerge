import math

import pytest
from pydantic import ValidationError

from app.core.config import SimulationConfig
from app.simulation.engine import EcosystemEngine
from app.simulation.models import Genome
from app.simulation.presets import PRESETS, build_config


def compact_positions(engine: EcosystemEngine) -> list[tuple[int, str, float, float, float]]:
    return [(a.id, a.kind, round(a.x, 5), round(a.y, 5), round(a.energy, 5)) for a in engine.agents]


def small_config(seed: int = 7, **overrides) -> SimulationConfig:
    base = dict(
        seed=seed,
        initial_herbivores=55,
        initial_predators=7,
        initial_scavengers=9,
        grid_cols=24,
        grid_rows=16,
    )
    base.update(overrides)
    return SimulationConfig(**base)


def test_determinism_same_seed_identical_trajectory():
    first = EcosystemEngine(small_config(seed=123))
    second = EcosystemEngine(small_config(seed=123))
    first.step(120)
    second.step(120)
    assert compact_positions(first) == compact_positions(second)
    assert first.metrics == second.metrics


def test_different_seed_diverges():
    first = EcosystemEngine(small_config(seed=1))
    second = EcosystemEngine(small_config(seed=2))
    first.step(30)
    second.step(30)
    assert compact_positions(first) != compact_positions(second)


def test_grazing_consumes_vegetation_and_extreme_cap_is_respected():
    engine = EcosystemEngine(small_config(initial_herbivores=40, initial_predators=0, initial_scavengers=0, max_agents=60))
    before_grazing = engine.fields.graze(600, 400, 30, 0.05)
    assert before_grazing >= 0
    initial_max = len(engine.agents)
    engine.step(240)
    assert len(engine.agents) <= 60
    assert len(engine.agents) >= initial_max - 10


def test_carcasses_recycle_and_interventions_work():
    engine = EcosystemEngine(small_config())
    for agent in list(engine.agents[:6]):
        engine._mark_death(agent, "starvation")
    engine.agents = [a for a in engine.agents if a.id not in engine.dead_ids]
    engine.carcasses.extend(engine.pending_carcasses)
    engine.pending_carcasses.clear()
    assert len(engine.carcasses) >= 6
    tracked = {c.id: c.biomass for c in engine.carcasses[:6]}
    engine.step(30)
    remaining_tracked = sum(c.biomass for c in engine.carcasses if c.id in tracked)
    assert remaining_tracked < sum(tracked.values())

    engine.intervene("drought", 1.0)
    assert engine.weather_kind == "drought"
    moisture_before = engine.moisture
    engine.step(20)
    assert engine.moisture < moisture_before

    count_before = len(engine.agents)
    engine.intervene("add_herbivores", 0.5)
    assert len(engine.agents) > count_before

    engine.intervene("gene_shock", 1.0)
    engine.step(20)
    assert all(math.isfinite(a.energy) and a.energy >= 0 for a in engine.agents)
    assert all(45.0 <= a.genome.vision <= 170.0 for a in engine.agents)


def test_runtime_config_rejects_immutable_and_invalid_ranges():
    engine = EcosystemEngine(small_config())
    with pytest.raises(ValueError):
        engine.update_config({"initial_predators": 99})
    with pytest.raises(ValidationError):
        engine.update_config({"grass_regrowth": 999})
    engine.update_config({"grass_regrowth": 0.12, "speed_multiplier": 2.0})
    assert engine.config.grass_regrowth == 0.12


def test_long_run_invariants_and_no_nan():
    engine = EcosystemEngine(build_config("balanced", seed=99, overrides={"initial_herbivores": 80, "initial_predators": 10}))
    assert sum(engine._guild_capacity(k) for k in ("herbivore", "predator", "scavenger")) <= engine.config.max_agents
    engine.step(360)
    assert engine.tick == 360
    assert len(engine.agents) <= engine.config.max_agents
    for agent in engine.agents:
        assert math.isfinite(agent.x) and math.isfinite(agent.y) and math.isfinite(agent.energy)
        assert 0 <= agent.x <= engine.config.world_width
        assert 0 <= agent.y <= engine.config.world_height
        assert agent.genome.reproduction_threshold >= 0.52
    assert engine.metrics["shannon_diversity"] >= 0


def test_presets_have_unique_ids_and_valid_configs():
    assert len(PRESETS) >= 5
    for preset_id in PRESETS:
        cfg = build_config(preset_id, seed=11)
        assert cfg.seed == 11
