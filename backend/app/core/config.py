from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class SimulationConfig(BaseModel):
    model_config = ConfigDict(validate_assignment=True, extra="forbid")

    seed: int = Field(default=42, ge=0, le=2147483647)
    world_width: float = Field(default=1200.0, ge=400.0, le=2400.0)
    world_height: float = Field(default=800.0, ge=300.0, le=1600.0)
    grid_cols: int = Field(default=64, ge=24, le=128)
    grid_rows: int = Field(default=40, ge=16, le=96)
    topology: Literal["torus", "bounce"] = "torus"

    initial_herbivores: int = Field(default=155, ge=0, le=1200)
    initial_predators: int = Field(default=28, ge=0, le=400)
    initial_scavengers: int = Field(default=24, ge=0, le=600)

    grass_regrowth: float = Field(default=0.055, ge=0.005, le=0.25)
    grass_diffusion: float = Field(default=0.06, ge=0.0, le=0.25)
    herbivore_bite: float = Field(default=0.075, ge=0.015, le=0.3)
    herbivore_energy_yield: float = Field(default=105.0, ge=40.0, le=500.0)

    herbivore_metabolism: float = Field(default=1.0, ge=0.3, le=3.0)
    predator_metabolism: float = Field(default=1.12, ge=0.3, le=3.0)
    scavenger_metabolism: float = Field(default=0.95, ge=0.3, le=3.0)
    offspring_energy_ratio: float = Field(default=0.38, ge=0.15, le=0.6)
    mutation_rate_scale: float = Field(default=1.0, ge=0.0, le=5.0)
    speciation_threshold: float = Field(default=0.11, ge=0.03, le=0.4)

    seasons_enabled: bool = True
    season_length: int = Field(default=1200, ge=200, le=12000)
    season_strength: float = Field(default=0.38, ge=0.0, le=0.85)
    baseline_moisture: float = Field(default=1.0, ge=0.2, le=1.6)

    max_agents: int = Field(default=500, ge=50, le=4000)
    max_carcasses: int = Field(default=320, ge=20, le=2000)
    ticks_per_second: int = Field(default=24, ge=1, le=120)
    speed_multiplier: float = Field(default=1.0, ge=0.25, le=20.0)


RUNTIME_MUTABLE_FIELDS = frozenset(
    {
        "grass_regrowth",
        "grass_diffusion",
        "herbivore_bite",
        "herbivore_energy_yield",
        "herbivore_metabolism",
        "predator_metabolism",
        "scavenger_metabolism",
        "offspring_energy_ratio",
        "mutation_rate_scale",
        "speciation_threshold",
        "seasons_enabled",
        "season_length",
        "season_strength",
        "baseline_moisture",
        "max_agents",
        "max_carcasses",
        "ticks_per_second",
        "speed_multiplier",
        "topology",
    }
)
