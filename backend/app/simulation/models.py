from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any

GENE_BOUNDS: dict[str, tuple[float, float]] = {
    "speed": (1.0, 3.6),
    "vision": (45.0, 170.0),
    "size": (0.7, 1.65),
    "metabolism": (0.65, 1.5),
    "reproduction_threshold": (0.52, 0.9),
    "aggression": (0.05, 1.0),
    "sociability": (0.0, 1.0),
    "exploration": (0.0, 1.0),
    "longevity": (0.7, 1.4),
    "mutation_rate": (0.01, 0.2),
}

GENE_NAMES = tuple(GENE_BOUNDS.keys())


@dataclass
class Genome:
    speed: float
    vision: float
    size: float
    metabolism: float
    reproduction_threshold: float
    aggression: float
    sociability: float
    exploration: float
    longevity: float
    mutation_rate: float

    def values(self) -> list[float]:
        return [getattr(self, name) for name in GENE_NAMES]

    def normalized_values(self) -> list[float]:
        result = []
        for name, value in zip(GENE_NAMES, self.values()):
            low, high = GENE_BOUNDS[name]
            result.append((value - low) / (high - low))
        return result

    def clamp(self) -> Genome:
        for name, (low, high) in GENE_BOUNDS.items():
            setattr(self, name, max(low, min(high, getattr(self, name))))
        return self

    def copy(self) -> Genome:
        return Genome(**asdict(self))

    def to_dict(self) -> dict[str, float]:
        return asdict(self)


@dataclass
class Agent:
    id: int
    kind: str
    x: float
    y: float
    vx: float
    vy: float
    angle: float
    energy: float
    age: int
    generation: int
    lineage_id: int
    genome: Genome
    parent_id: int | None = None
    children: int = 0
    state: str = "wander"
    attack_cooldown: int = 0
    repro_cooldown: int = 0
    target_id: int | None = None
    last_intake: float = 0.0
    created_tick: int = 0

    @property
    def radius(self) -> float:
        return 2.6 + self.genome.size * 2.4

    @property
    def max_energy(self) -> float:
        return 105.0 * self.genome.size

    def to_summary(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "kind": self.kind,
            "x": round(self.x, 2),
            "y": round(self.y, 2),
            "angle": round(self.angle, 3),
            "energy": round(self.energy, 2),
            "max_energy": round(self.max_energy, 1),
            "size": round(self.genome.size, 2),
            "generation": self.generation,
            "lineage_id": self.lineage_id,
            "state": self.state,
            "target_id": self.target_id,
        }

    def to_detail(self) -> dict[str, Any]:
        data = self.to_summary()
        data.update(
            {
                "vx": round(self.vx, 3),
                "vy": round(self.vy, 3),
                "age": self.age,
                "lineage_age": 0,
                "parent_id": self.parent_id,
                "children": self.children,
                "target_id": self.target_id,
                "last_intake": round(self.last_intake, 3),
                "created_tick": self.created_tick,
                "genome": self.genome.to_dict(),
            }
        )
        return data


@dataclass
class Carcass:
    id: int
    x: float
    y: float
    biomass: float
    initial_biomass: float
    age: int = 0
    kind_origin: str = "herbivore"


@dataclass
class EcoEvent:
    id: int
    tick: int
    kind: str
    severity: str
    title: str
    description: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class LineageRecord:
    id: int
    founder_kind: str
    born_tick: int
    parent_id: int | None
    centroid: list[float] = field(default_factory=list)
    births: int = 1
