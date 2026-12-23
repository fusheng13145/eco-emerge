from __future__ import annotations

import math
import random
from collections import Counter, defaultdict
from typing import Any

from app.core.config import RUNTIME_MUTABLE_FIELDS, SimulationConfig
from app.simulation.fields import NutrientField
from app.simulation.models import GENE_BOUNDS, GENE_NAMES, Agent, Carcass, EcoEvent, Genome, LineageRecord
from app.simulation.spatial import SpatialHash

KINDS = ("herbivore", "predator", "scavenger")
KIND_LABELS = {"herbivore": "植食者", "predator": "捕食者", "scavenger": "腐食者"}
BASE_METABOLISM = {"herbivore": 1.18, "predator": 0.95, "scavenger": 1.02}
BASE_LIFESPAN = {"herbivore": 820, "predator": 1050, "scavenger": 860}
MATURITY_AGE = {"herbivore": 42, "predator": 50, "scavenger": 38}

GENOME_PRESETS = {
    "herbivore": {
        "speed": 1.92,
        "vision": 88.0,
        "size": 1.0,
        "metabolism": 1.0,
        "reproduction_threshold": 0.67,
        "aggression": 0.16,
        "sociability": 0.44,
        "exploration": 0.42,
        "longevity": 1.0,
        "mutation_rate": 0.055,
    },
    "predator": {
        "speed": 3.05,
        "vision": 145.0,
        "size": 1.22,
        "metabolism": 1.12,
        "reproduction_threshold": 0.68,
        "aggression": 0.8,
        "sociability": 0.2,
        "exploration": 0.36,
        "longevity": 1.08,
        "mutation_rate": 0.05,
    },
    "scavenger": {
        "speed": 1.95,
        "vision": 112.0,
        "size": 0.94,
        "metabolism": 0.92,
        "reproduction_threshold": 0.63,
        "aggression": 0.28,
        "sociability": 0.16,
        "exploration": 0.64,
        "longevity": 0.96,
        "mutation_rate": 0.06,
    },
}


class EcosystemEngine:
    """Deterministic multi-agent ecosystem with closed carbon/nutrient-like loops."""

    def __init__(self, config: SimulationConfig | None = None, preset_id: str = "balanced"):
        self.config = config or SimulationConfig()
        self.preset_id = preset_id
        self.rng = random.Random(self.config.seed)
        self.running = False
        self.tick = 0

        self._next_agent_id = 1
        self._next_carcass_id = 1
        self._next_lineage_id = 1
        self._next_event_id = 1

        self.agents: list[Agent] = []
        self.carcasses: list[Carcass] = []
        self.lineages: dict[int, LineageRecord] = {}
        self.events: list[EcoEvent] = []
        self.history: list[dict[str, Any]] = []

        self.moisture = self.config.baseline_moisture
        self.sunlight = 1.0
        self.temperature = 20.0
        self.weather_kind = "normal"
        self.weather_remaining = 0
        self.heat_factor = 1.0

        self.dead_ids: set[int] = set()
        self.guild_counts: Counter[str] = Counter()
        self.death_reasons: dict[int, str] = {}
        self.pending_carcasses: list[Carcass] = []
        self.dead_carcass_ids: set[int] = set()
        self.births_tick = 0
        self.deaths_tick: Counter[str] = Counter()
        self.extinct_guilds: set[str] = set()
        self._cooldown_events: dict[str, int] = {}
        self._last_speciation_event = -100

        self.fields = NutrientField(
            self.config.grid_cols,
            self.config.grid_rows,
            self.config.world_width,
            self.config.world_height,
            self.rng,
        )
        wrap = self.config.topology == "torus"
        self.agent_hash = SpatialHash(50.0, self.config.world_width, self.config.world_height, wrap)
        self.carcass_hash = SpatialHash(85.0, self.config.world_width, self.config.world_height, wrap)

        self._initialize_agents()
        self.metrics = self._compute_metrics()
        self._record_history()
        self._emit("system", "info", "生态舱初始化完成", f"种子 {self.config.seed} · 初始个体 {len(self.agents)} · 基础谱系 3")

    # ------------------------------------------------------------------ setup
    def _initialize_agents(self) -> None:
        guild_lineages: dict[str, int] = {}
        for kind, count in (
            ("herbivore", self.config.initial_herbivores),
            ("predator", self.config.initial_predators),
            ("scavenger", self.config.initial_scavengers),
        ):
            lineage_id = self._create_lineage(kind, None)
            guild_lineages[kind] = lineage_id
            for _ in range(count):
                x, y = (
                    self._food_rich_position()
                    if kind == "herbivore"
                    else self._near_prey_position()
                    if kind == "predator"
                    else self._random_position()
                )
                genome = self._sample_initial_genome(kind)
                self.agents.append(self._make_agent(kind, x, y, genome, 0, lineage_id, None))
        self.initial_total = max(1, len(self.agents))
        self.guild_counts = Counter(a.kind for a in self.agents)

    def _make_agent(
        self,
        kind: str,
        x: float,
        y: float,
        genome: Genome,
        generation: int,
        lineage_id: int,
        parent_id: int | None,
    ) -> Agent:
        initial_energy = {"herbivore": 62.0, "predator": 88.0, "scavenger": 80.0}[kind]
        agent = Agent(
            id=self._next_agent_id,
            kind=kind,
            x=x % self.config.world_width,
            y=y % self.config.world_height,
            vx=math.cos(self.rng.random() * math.tau) * genome.speed * 0.5,
            vy=math.sin(self.rng.random() * math.tau) * genome.speed * 0.5,
            angle=self.rng.random() * math.tau,
            energy=genome.size * initial_energy,
            age=0,
            generation=generation,
            lineage_id=lineage_id,
            genome=genome,
            parent_id=parent_id,
            created_tick=self.tick,
        )
        self._next_agent_id += 1
        return agent

    def _create_lineage(self, kind: str, parent_id: int | None, centroid: list[float] | None = None) -> int:
        lineage_id = self._next_lineage_id
        self._next_lineage_id += 1
        self.lineages[lineage_id] = LineageRecord(
            id=lineage_id,
            founder_kind=kind,
            born_tick=self.tick,
            parent_id=parent_id,
            centroid=centroid or [],
            births=1,
        )
        return lineage_id

    def _sample_initial_genome(self, kind: str) -> Genome:
        values = {}
        for name in GENE_NAMES:
            low, high = GENE_BOUNDS[name]
            base = GENOME_PRESETS[kind][name]
            value = base + self.rng.gauss(0.0, (high - low) * 0.025)
            values[name] = max(low, min(high, value))
        return Genome(**values)

    def _random_position(self) -> tuple[float, float]:
        return self.rng.uniform(0, self.config.world_width), self.rng.uniform(0, self.config.world_height)

    def _near_prey_position(self) -> tuple[float, float]:
        prey = [a for a in self.agents if a.kind == "herbivore"]
        if not prey:
            return self._random_position()
        target = prey[self.rng.randrange(len(prey))]
        angle = self.rng.random() * math.tau
        distance = self.rng.uniform(85.0, 145.0)
        return target.x + math.cos(angle) * distance, target.y + math.sin(angle) * distance

    def _food_rich_position(self) -> tuple[float, float]:
        best_x, best_y = self._random_position()
        best_score = -1.0
        for _ in range(7):
            x, y = self._random_position()
            gx = min(self.fields.cols - 1, int(x / self.fields.cell_w))
            gy = min(self.fields.rows - 1, int(y / self.fields.cell_h))
            score = self.fields.vegetation[gy * self.fields.cols + gx] + self.rng.uniform(0, 0.12)
            if score > best_score:
                best_score, best_x, best_y = score, x, y
        return best_x, best_y

    # ------------------------------------------------------------------ loop
    def step(self, steps: int = 1) -> dict[str, Any]:
        for _ in range(max(0, min(2000, steps))):
            self._step_once()
        return self.snapshot(include_history=False)

    def _step_once(self) -> None:
        self.tick += 1
        self.births_tick = 0
        self.deaths_tick = Counter()
        self.dead_ids.clear()
        self.death_reasons.clear()
        self.pending_carcasses.clear()
        self.dead_carcass_ids.clear()

        self._update_environment()
        self.fields.step(
            self.config.grass_regrowth,
            self.config.grass_diffusion,
            self.sunlight,
            self.moisture,
        )
        self.agent_hash.wrap = self.config.topology == "torus"
        self.carcass_hash.wrap = self.config.topology == "torus"
        self.agent_hash.rebuild(self.agents)
        self.carcass_hash.rebuild(self.carcasses)
        self.guild_counts = Counter(a.kind for a in self.agents)

        newborns: list[Agent] = []
        for agent in list(self.agents):
            if agent.id in self.dead_ids:
                continue
            agent.age += 1
            if agent.attack_cooldown > 0:
                agent.attack_cooldown -= 1
            if agent.repro_cooldown > 0:
                agent.repro_cooldown -= 1
            self._behave_and_move(agent)
            if agent.id in self.dead_ids:
                continue
            self._apply_metabolism_and_graze(agent)
            if agent.id in self.dead_ids:
                continue
            self._check_natural_death(agent)
            if agent.id not in self.dead_ids:
                self._try_reproduce(agent, newborns)

        if newborns:
            self.agents.extend(newborns)
        if self.dead_ids:
            self.agents = [a for a in self.agents if a.id not in self.dead_ids]
        if self.pending_carcasses:
            self.carcasses.extend(self.pending_carcasses)

        self._update_carcasses()
        self._detect_population_shifts()
        if self.tick % 5 == 0:
            self.metrics = self._compute_metrics()
            self._record_history()
        else:
            counts = Counter(a.kind for a in self.agents)
            self.metrics["populations"] = {
                "herbivore": counts["herbivore"],
                "predator": counts["predator"],
                "scavenger": counts["scavenger"],
                "total": len(self.agents),
            }
            self.metrics["tick"] = self.tick
            self.metrics["carcass_count"] = len(self.carcasses)

    def _update_environment(self) -> None:
        cfg = self.config
        phase = (self.tick % cfg.season_length) / cfg.season_length if cfg.seasons_enabled else 0.2
        angle = phase * math.tau
        self.sunlight = max(0.25, 1.0 + cfg.season_strength * 0.55 * math.sin(angle))
        self.temperature = 20.0 + 28.0 * cfg.season_strength * math.sin(angle)
        self.moisture += (cfg.baseline_moisture - self.moisture) * 0.0025
        self.heat_factor = 1.0

        if self.weather_remaining > 0:
            self.weather_remaining -= 1
            if self.weather_kind == "rain":
                self.moisture = min(1.65, self.moisture + 0.0035)
            elif self.weather_kind == "drought":
                self.moisture = max(0.18, self.moisture - 0.0018)
            elif self.weather_kind == "heatwave":
                self.heat_factor = 1.32
                self.temperature += 8.0
                self.moisture = max(0.2, self.moisture - 0.0012)
            if self.weather_remaining == 0:
                self._emit("climate", "info", "气候扰动结束", f"{self._weather_label(self.weather_kind)}消退，环境回归基线。")
                self.weather_kind = "normal"
        self.moisture = max(0.15, min(1.7, self.moisture))

    def _behave_and_move(self, agent: Agent) -> None:
        g = agent.genome
        width, height = self.config.world_width, self.config.world_height
        half_w, half_h = width * 0.5, height * 0.5
        wrap = self.config.topology == "torus"
        dead_ids = self.dead_ids
        ax, ay = agent.x, agent.y
        sense_radius = min(82.0, g.vision) if agent.kind == "herbivore" else g.vision
        neighbors = self.agent_hash.query(ax, ay, sense_radius, agent.id)

        seek_x = seek_y = 0.0
        flee_x = flee_y = 0.0
        social_x = social_y = 0.0
        social_count = 0
        target: Agent | None = None
        responsiveness = 0.32

        sep_x, sep_y = 0.0, 0.0
        if agent.kind == "herbivore":
            threat_count = 0
            my_radius = agent.radius
            for n in neighbors:
                if n.id in dead_ids:
                    continue
                dx, dy = n.x - ax, n.y - ay
                if wrap:
                    if dx > half_w:
                        dx -= width
                    elif dx < -half_w:
                        dx += width
                    if dy > half_h:
                        dy -= height
                    elif dy < -half_h:
                        dy += height
                raw_dist2 = dx * dx + dy * dy
                if n.kind == "predator":
                    if threat_count < 8:
                        weight = (g.vision * 0.85) / max(25.0, raw_dist2)
                        flee_x -= dx * weight
                        flee_y -= dy * weight
                        threat_count += 1
                elif n.kind == "herbivore":
                    if social_count < 8:
                        social_x += dx
                        social_y += dy
                        social_count += 1
                    min_sep = (my_radius + n.radius) * 1.65
                    if 0.01 < raw_dist2 < min_sep * min_sep:
                        sep_x -= dx / raw_dist2
                        sep_y -= dy / raw_dist2

            best_food_score = -1e9
            best_angle = agent.angle
            hunger = 1.0 - agent.energy / agent.max_energy
            cols, rows = self.fields.cols, self.fields.rows
            veg = self.fields.vegetation
            inv_cw, inv_ch = 1.0 / self.fields.cell_w, 1.0 / self.fields.cell_h
            for i in range(6):
                angle = i * (math.tau / 6.0) + self.rng.uniform(-0.24, 0.24)
                probe = g.vision * self.rng.uniform(0.35, 0.85)
                gx = int(((ax + math.cos(angle) * probe) % width) * inv_cw) % cols
                gy = int(((ay + math.sin(angle) * probe) % height) * inv_ch) % rows
                food = veg[gy * cols + gx]
                score = food * (0.55 + hunger * 1.4) + math.cos(angle - agent.angle) * 0.12
                if score > best_food_score:
                    best_food_score = score
                    best_angle = angle
            food_x, food_y = math.cos(best_angle), math.sin(best_angle)
            seek_x, seek_y = food_x * (0.35 + hunger * 1.3), food_y * (0.35 + hunger * 1.3)

            flee_mag = math.hypot(flee_x, flee_y)
            if flee_mag > 0.8:
                agent.state = "flee"
                move_x, move_y = flee_x / flee_mag + food_x * 0.15, flee_y / flee_mag + food_y * 0.15
                intensity = 1.22
                responsiveness = 0.48
            else:
                social_weight = g.sociability * 0.022 if social_count else 0.0
                move_x = seek_x + social_x * social_weight + food_x * 0.25
                move_y = seek_y + social_y * social_weight + food_y * 0.25
                agent.state = "forage"
                intensity = 0.58 + hunger * 0.48

        elif agent.kind == "predator":
            best_score = float("inf")
            for n in neighbors:
                if n.kind != "herbivore" or n.id in dead_ids:
                    continue
                dx, dy = n.x - ax, n.y - ay
                if wrap:
                    if dx > half_w:
                        dx -= width
                    elif dx < -half_w:
                        dx += width
                    if dy > half_h:
                        dy -= height
                    elif dy < -half_h:
                        dy += height
                score = math.hypot(dx, dy)
                if score < best_score:
                    best_score, target = score, n

            hunger = 1.0 - agent.energy / agent.max_energy
            carrion = None
            carrion_dist = float("inf")
            if hunger > 0.55 and (target is None or best_score > g.vision * 0.42):
                for c in self.carcass_hash.query(ax, ay, g.vision * 0.85):
                    if c.id in self.dead_carcass_ids or c.biomass <= 0.3:
                        continue
                    cdx, cdy = c.x - ax, c.y - ay
                    if wrap:
                        if cdx > half_w:
                            cdx -= width
                        elif cdx < -half_w:
                            cdx += width
                        if cdy > half_h:
                            cdy -= height
                        elif cdy < -half_h:
                            cdy += height
                    cd = math.hypot(cdx, cdy)
                    if cd < carrion_dist:
                        carrion_dist, carrion = cd, c

            if carrion is not None and (target is None or carrion_dist < best_score * 0.9):
                target = None
                dx, dy = carrion.x - ax, carrion.y - ay
                if wrap:
                    if dx > half_w:
                        dx -= width
                    elif dx < -half_w:
                        dx += width
                    if dy > half_h:
                        dy -= height
                    elif dy < -half_h:
                        dy += height
                dist = max(1.0, math.hypot(dx, dy))
                move_x, move_y = dx / dist, dy / dist
                agent.state = "scavenge"
                intensity = 0.75 + hunger * 0.35
                responsiveness = 0.5
                if dist <= agent.radius + 7.0:
                    bite = min(carrion.biomass, 0.052 * g.size)
                    carrion.biomass -= bite
                    intake = bite * 82.0
                    agent.energy = min(agent.max_energy * 0.58, agent.energy + intake)
                    agent.last_intake = intake
                    if carrion.biomass <= 0.25:
                        self.dead_carcass_ids.add(carrion.id)
            elif target is not None and (hunger > 0.1 or best_score < g.vision * 0.58):
                dx, dy = target.x - ax, target.y - ay
                if wrap:
                    if dx > half_w:
                        dx -= width
                    elif dx < -half_w:
                        dx += width
                    if dy > half_h:
                        dy -= height
                    elif dy < -half_h:
                        dy += height
                dist = max(1.0, math.hypot(dx, dy))
                move_x = dx / dist + target.vx * 0.06
                move_y = dy / dist + target.vy * 0.06
                mag_pursuit = math.hypot(move_x, move_y)
                move_x, move_y = move_x / max(1e-6, mag_pursuit), move_y / max(1e-6, mag_pursuit)
                agent.state = "hunt"
                intensity = 1.22 + hunger * 0.1
                responsiveness = 0.62

                if dist <= agent.radius + target.radius + 17.0 and agent.attack_cooldown == 0:
                    self._attempt_predation(agent, target)
            else:
                agent.state = "prowl"
                angle = agent.angle + self.rng.gauss(0, 0.28 * (0.5 + g.exploration))
                move_x, move_y = math.cos(angle), math.sin(angle)
                intensity = 0.5 + g.exploration * 0.2

        else:  # scavenger
            best_carcass = None
            best_c_dist = float("inf")
            for c in self.carcass_hash.query(ax, ay, g.vision * 1.15):
                if c.id in self.dead_carcass_ids:
                    continue
                dx, dy = c.x - ax, c.y - ay
                if wrap:
                    if dx > half_w:
                        dx -= width
                    elif dx < -half_w:
                        dx += width
                    if dy > half_h:
                        dy -= height
                    elif dy < -half_h:
                        dy += height
                d = math.hypot(dx, dy)
                if d < best_c_dist:
                    best_c_dist, best_carcass = d, c

            hunger = 1.0 - agent.energy / agent.max_energy
            if best_carcass is not None:
                dx, dy = best_carcass.x - ax, best_carcass.y - ay
                if wrap:
                    if dx > half_w:
                        dx -= width
                    elif dx < -half_w:
                        dx += width
                    if dy > half_h:
                        dy -= height
                    elif dy < -half_h:
                        dy += height
                dist = max(1.0, math.hypot(dx, dy))
                move_x, move_y = dx / dist, dy / dist
                agent.state = "scavenge"
                intensity = 0.65 + hunger * 0.5
                if dist <= agent.radius + 5.0 and best_carcass.biomass > 0:
                    bite = min(best_carcass.biomass, 0.048 * g.size)
                    best_carcass.biomass -= bite
                    intake = bite * 58.0
                    agent.energy = min(agent.max_energy * 1.15, agent.energy + intake)
                    agent.last_intake = intake
                    if best_carcass.biomass <= 0.25:
                        self.dead_carcass_ids.add(best_carcass.id)
            else:
                for n in neighbors:
                    if n.kind == "herbivore" and n.id not in dead_ids and n.energy < n.max_energy * 0.28:
                        target = n
                        break
                if target is not None and g.aggression > 0.3:
                    dx, dy = target.x - ax, target.y - ay
                    dist = max(1.0, math.hypot(dx, dy))
                    move_x, move_y = dx / dist, dy / dist
                    agent.state = "hunt"
                    intensity = 0.95
                    responsiveness = 0.5
                    if dist <= agent.radius + target.radius + 3.0 and agent.attack_cooldown == 0:
                        self._attempt_predation(agent, target, carrion_efficiency=0.75)
                else:
                    target = None
                    agent.state = "wander"
                    angle = agent.angle + self.rng.gauss(0, 0.22 + 0.25 * g.exploration)
                    move_x, move_y = math.cos(angle), math.sin(angle)
                    intensity = 0.5 + g.exploration * 0.3

        agent.target_id = target.id if target is not None and target.id not in dead_ids else None

        if agent.kind != "herbivore":
            for other in neighbors:
                if other.kind != agent.kind or other.id in dead_ids:
                    continue
                dx, dy = other.x - ax, other.y - ay
                if wrap:
                    if dx > half_w:
                        dx -= width
                    elif dx < -half_w:
                        dx += width
                    if dy > half_h:
                        dy -= height
                    elif dy < -half_h:
                        dy += height
                dist2 = dx * dx + dy * dy
                min_sep = (agent.radius + other.radius) * 1.7
                if 0.01 < dist2 < min_sep * min_sep:
                    sep_x -= dx / dist2
                    sep_y -= dy / dist2

        move_x += sep_x * 2.0
        move_y += sep_y * 2.0
        mag = math.hypot(move_x, move_y)
        desired_speed = g.speed * intensity
        desired_vx = (move_x / mag) * desired_speed if mag > 1e-6 else 0.0
        desired_vy = (move_y / mag) * desired_speed if mag > 1e-6 else 0.0
        agent.vx = agent.vx * (1.0 - responsiveness) + desired_vx * responsiveness
        agent.vy = agent.vy * (1.0 - responsiveness) + desired_vy * responsiveness
        current_speed = math.hypot(agent.vx, agent.vy)
        max_speed = g.speed * 1.3
        if current_speed > max_speed:
            agent.vx *= max_speed / current_speed
            agent.vy *= max_speed / current_speed
        if current_speed > 0.05:
            agent.angle = math.atan2(agent.vy, agent.vx)

        agent.x += agent.vx
        agent.y += agent.vy
        self._apply_bounds(agent)

    def _apply_metabolism_and_graze(self, agent: Agent) -> None:
        cfg = self.config
        speed = math.hypot(agent.vx, agent.vy)
        relative_speed = speed / max(0.5, agent.genome.speed)
        metab_multiplier = {
            "herbivore": cfg.herbivore_metabolism,
            "predator": cfg.predator_metabolism,
            "scavenger": cfg.scavenger_metabolism,
        }[agent.kind]
        activity_cost = 0.4 + 0.38 * relative_speed**2
        crowding = self.guild_counts[agent.kind] / max(1, self._guild_capacity(agent.kind))
        crowding_stress = 1.0 + max(0.0, crowding - 0.72) * 3.2
        cost = (
            BASE_METABOLISM[agent.kind]
            * metab_multiplier
            * agent.genome.metabolism
            * (agent.genome.size**1.3)
            * activity_cost
            * self.heat_factor
            * crowding_stress
        )
        agent.energy -= cost

        if agent.kind == "herbivore":
            demand = cfg.herbivore_bite * (0.8 + 0.35 * agent.genome.size)
            biomass = self.fields.graze(agent.x, agent.y, 12.0 + agent.genome.size * 4.0, demand)
            intake = biomass * cfg.herbivore_energy_yield
            agent.energy = min(agent.max_energy * 1.15, agent.energy + intake)
            agent.last_intake = intake
            # Track nearest attackable threat marker only for UI state, not physics.
            if agent.state != "flee" and biomass > 0.015:
                agent.state = "graze"

    def _attempt_predation(self, predator: Agent, prey: Agent, carrion_efficiency: float = 1.0) -> None:
        if prey.id in self.dead_ids:
            return
        g, pg = predator.genome, prey.genome
        speed_ratio = g.speed / max(0.5, pg.speed)
        size_diff = g.size - pg.size
        chance = 0.28 + 0.2 * g.aggression + 0.2 * (speed_ratio - 1.0) + 0.14 * size_diff
        if prey.state == "flee":
            chance -= 0.03
        chance = max(0.06, min(0.78, chance))
        predator.attack_cooldown = 4

        if self.rng.random() < chance:
            gain = min(predator.max_energy * 0.96, (prey.energy * 0.78 + 55.0 * pg.size) * carrion_efficiency)
            predator.energy = min(predator.max_energy * 1.15, predator.energy + gain)
            predator.last_intake = gain
            predator.attack_cooldown = 5 if predator.kind == "predator" else 14
            self._mark_death(prey, "predation")
            remaining = max(1.5, pg.size * 3.5)
            self._spawn_carcass(prey.x, prey.y, remaining, prey.kind)
        else:
            # Failed attack costs extra burst energy.
            predator.energy -= 1.4

    def _check_natural_death(self, agent: Agent) -> None:
        if agent.energy <= 0:
            agent.energy = 0.0
            self._mark_death(agent, "starvation")
        elif agent.age >= BASE_LIFESPAN[agent.kind] * agent.genome.longevity:
            self._mark_death(agent, "old_age")

    def _mark_death(self, agent: Agent, reason: str) -> None:
        if agent.id in self.dead_ids:
            return
        self.dead_ids.add(agent.id)
        self.guild_counts[agent.kind] = max(0, self.guild_counts[agent.kind] - 1)
        self.death_reasons[agent.id] = reason
        self.deaths_tick[reason] += 1
        if reason != "predation":
            body = agent.genome.size * 7.5 + max(0.0, agent.energy) * 0.04
            self._spawn_carcass(agent.x, agent.y, body, agent.kind)

    def _spawn_carcass(self, x: float, y: float, biomass: float, origin_kind: str) -> None:
        self.pending_carcasses.append(
            Carcass(
                id=self._next_carcass_id,
                x=x,
                y=y,
                biomass=biomass,
                initial_biomass=max(0.5, biomass),
                kind_origin=origin_kind,
            )
        )
        self._next_carcass_id += 1

    def _guild_capacity(self, kind: str) -> int:
        share = {"herbivore": 0.7, "predator": 0.16, "scavenger": 0.14}[kind]
        return max(4, int(self.config.max_agents * share))

    def _try_reproduce(self, parent: Agent, newborns: list[Agent]) -> None:
        if (
            parent.age < MATURITY_AGE[parent.kind]
            or parent.repro_cooldown > 0
            or parent.energy < parent.max_energy * parent.genome.reproduction_threshold
            or self.guild_counts[parent.kind] >= self._guild_capacity(parent.kind)
        ):
            return

        child_genome = self._mutate_genome(parent.genome, parent.genome.mutation_rate)
        child_max_energy = 105.0 * child_genome.size
        transfer = min(
            child_max_energy * (self.config.offspring_energy_ratio + 0.06),
            max(5.0, parent.energy - 8.0),
        )
        parent.energy -= transfer
        parent.children += 1
        parent.repro_cooldown = {"herbivore": 52, "predator": 62, "scavenger": 74}[parent.kind]
        parent_record = self.lineages[parent.lineage_id]
        parent_centroid = parent_record.centroid or [0.0] * len(GENE_NAMES)
        normalized = child_genome.normalized_values()
        lineage_id = self._assign_lineage(child_genome, normalized, parent, parent_centroid)

        angle = self.rng.random() * math.tau
        offset = 12.0 + parent.genome.size * 4.0
        child = self._make_agent(
            parent.kind,
            parent.x + math.cos(angle) * offset,
            parent.y + math.sin(angle) * offset,
            child_genome,
            parent.generation + 1,
            lineage_id,
            parent.id,
        )
        child.energy = transfer * 0.9
        child.angle = angle
        child.vx = math.cos(angle) * child.genome.speed * 0.5
        child.vy = math.sin(angle) * child.genome.speed * 0.5
        child.state = "newborn"
        newborns.append(child)
        self.guild_counts[parent.kind] += 1
        self.births_tick += 1

        if lineage_id in self.lineages:
            rec = self.lineages[lineage_id]
            rec.births += 1
            if rec.centroid and len(rec.centroid) == len(normalized):
                weight = 1.0 / min(40.0, rec.births)
                rec.centroid = [c + (v - c) * weight for c, v in zip(rec.centroid, normalized)]
            else:
                rec.centroid = normalized

    def _mutate_genome(self, genome: Genome, mutation_rate: float) -> Genome:
        rate = mutation_rate * self.config.mutation_rate_scale
        values: dict[str, float] = {}
        for name in GENE_NAMES:
            low, high = GENE_BOUNDS[name]
            value = getattr(genome, name)
            if self.rng.random() < min(0.95, 0.45 + mutation_rate * 2.0):
                value += self.rng.gauss(0.0, (high - low) * rate)
            # Evolvability itself evolves slowly.
            if name == "mutation_rate":
                value += self.rng.gauss(0.0, 0.006 * min(3.0, self.config.mutation_rate_scale))
            values[name] = max(low, min(high, value))
        return Genome(**values)

    def _assign_lineage(
        self,
        genome: Genome,
        normalized: list[float],
        parent: Agent,
        parent_centroid: list[float],
    ) -> int:
        threshold = self.config.speciation_threshold
        distance_to_parent_lineage = self._genome_distance(normalized, parent_centroid)
        if distance_to_parent_lineage < threshold:
            return parent.lineage_id

        # Keep a coherent descendant branch when no distinct existing niche matches.
        best_lineage: int | None = None
        best_distance = float("inf")
        for lid, record in self.lineages.items():
            if record.founder_kind != parent.kind or not record.centroid:
                continue
            distance = self._genome_distance(normalized, record.centroid)
            if distance < best_distance:
                best_distance, best_lineage = distance, lid

        if best_lineage is not None and best_distance < threshold * 0.68:
            return best_lineage

        lid = self._create_lineage(parent.kind, parent.lineage_id, normalized)
        if self.tick - self._last_speciation_event >= 30:
            self._last_speciation_event = self.tick
            distance_pct = distance_to_parent_lineage * 100
            self._emit(
                "speciation",
                "success",
                f"新谱系 L-{lid} 诞生",
                f"{KIND_LABELS[parent.kind]}分支从 L-{parent.lineage_id} 分化（基因偏离 {distance_pct:.1f}%），第 {parent.generation + 1} 代。",
            )
        return lid

    @staticmethod
    def _genome_distance(a: list[float], b: list[float]) -> float:
        if len(a) != len(b):
            return 1.0
        return sum(abs(x - y) for x, y in zip(a, b)) / len(a)

    def _update_carcasses(self) -> None:
        # Seed a small initial detritus pool only while decomposers establish.
        if self.tick < 180 and self.tick % 3 == 0 and len(self.carcasses) < 16:
            dx, dy = self._random_position()
            biomass = self.rng.uniform(3.5, 6.5)
            self.carcasses.append(
                Carcass(
                    id=self._next_carcass_id,
                    x=dx,
                    y=dy,
                    biomass=biomass,
                    initial_biomass=biomass,
                    kind_origin="detritus",
                )
            )
            self._next_carcass_id += 1
        if not self.carcasses:
            return
        decay_base = 0.028 * (0.65 + 0.45 * self.moisture)
        survivors: list[Carcass] = []
        for carcass in self.carcasses:
            if carcass.id in self.dead_carcass_ids:
                continue
            carcass.age += 1
            lost = min(carcass.biomass, carcass.biomass * decay_base)
            carcass.biomass -= lost
            self.fields.deposit_nutrients(carcass.x, carcass.y, lost * 0.035)
            if carcass.biomass > 0.25 and carcass.age < 650:
                survivors.append(carcass)
            else:
                self.fields.deposit_nutrients(carcass.x, carcass.y, carcass.biomass * 0.03)

        if len(survivors) > self.config.max_carcasses:
            overflow = len(survivors) - self.config.max_carcasses
            for carcass in survivors[:overflow]:
                self.fields.deposit_nutrients(carcass.x, carcass.y, carcass.biomass * 0.03)
            survivors = survivors[overflow:]
        self.carcasses = survivors

    def _detect_population_shifts(self) -> None:
        counts = Counter(a.kind for a in self.agents)
        for kind in KINDS:
            if counts[kind] == 0 and kind not in self.extinct_guilds:
                self.extinct_guilds.add(kind)
                self._emit(
                    "extinction",
                    "danger",
                    f"{KIND_LABELS[kind]}局部灭绝",
                    f"{KIND_LABELS[kind]}全部消失。可尝试投放迁移个体或降低捕食/代谢压力。",
                )
            elif counts[kind] > 0 and kind in self.extinct_guilds:
                self.extinct_guilds.remove(kind)
                self._emit("recovery", "success", f"{KIND_LABELS[kind]}重新定殖", f"生态位出现恢复，当前数量 {counts[kind]}。")

        total = len(self.agents)
        self._cooldown_events["bloom"] = max(0, self._cooldown_events.get("bloom", 0) - 1)
        if total > self.initial_total * 2.2 and total > 420 and self._cooldown_events["bloom"] == 0:
            self._cooldown_events["bloom"] = 600
            self._emit("boom", "success", "种群爆发式增长", f"总个体数突破初始规模 2.2 倍（当前 {total}），资源竞争将加剧。")

        self._cooldown_events["crash"] = max(0, self._cooldown_events.get("crash", 0) - 1)
        if self.tick > 180 and total < self.initial_total * 0.24 and self._cooldown_events["crash"] == 0:
            self._cooldown_events["crash"] = 900
            self._emit("crash", "warning", "生态系统崩溃预警", f"总个体数跌破初始规模 24%（剩余 {total}），进入生态脆弱期。")

    # ------------------------------------------------------------- interventions
    def intervene(self, action: str, intensity: float = 1.0) -> dict[str, str]:
        scale = max(0.25, min(3.0, intensity))
        if action == "rain":
            self.weather_kind, self.weather_remaining = "rain", int(150 * scale)
            self.moisture = min(1.7, self.moisture + 0.2 * scale)
            result = ("降雨干预", "大范围降水提升土壤湿度，植被增长进入加速窗口。", "climate", "success")
        elif action == "drought":
            self.weather_kind, self.weather_remaining = "drought", int(240 * scale)
            self.moisture = max(0.15, self.moisture - 0.2 * scale)
            result = ("干旱来袭", "持续干旱抑制初级生产，植食者将面临食物瓶颈。", "climate", "warning")
        elif action == "heatwave":
            self.weather_kind, self.weather_remaining = "heatwave", int(170 * scale)
            self.heat_factor = 1.32
            result = ("热浪侵袭", "高温使全体智能体基础代谢升高并加速水分散失。", "climate", "warning")
        elif action == "food_bloom":
            for _ in range(int(12 * scale)):
                x, y = self._random_position()
                self.fields.enrich(x, y, 85.0, 0.42 * scale)
            result = ("藻类/植被爆发", "多点初级生产力激增，短期食物供应显著上升。", "environment", "success")
        elif action in ("add_herbivores", "add_predators", "add_scavengers"):
            mapping = {
                "add_herbivores": ("herbivore", int(45 * scale)),
                "add_predators": ("predator", int(8 * scale)),
                "add_scavengers": ("scavenger", int(25 * scale)),
            }
            kind, requested = mapping[action]
            room = max(0, self._guild_capacity(kind) - sum(1 for a in self.agents if a.kind == kind))
            count = min(requested, room)
            cx, cy = self._random_position()
            for _ in range(count):
                angle = self.rng.random() * math.tau
                dist = self.rng.uniform(0, 75)
                genome = self._sample_initial_genome(kind)
                newcomer = self._make_agent(kind, cx + math.cos(angle) * dist, cy + math.sin(angle) * dist, genome, 0, 0, None)
                # Immigrants may seed a distinct lineage if distant from existing clusters.
                norm = genome.normalized_values()
                best_lid, best_dist = None, float("inf")
                for lid, record in self.lineages.items():
                    if record.founder_kind == kind and record.centroid:
                        d = self._genome_distance(norm, record.centroid)
                        if d < best_dist:
                            best_lid, best_dist = lid, d
                if best_lid is not None and best_dist < self.config.speciation_threshold * 1.5:
                    newcomer.lineage_id = best_lid
                else:
                    newcomer.lineage_id = self._create_lineage(kind, None, norm)
                self.agents.append(newcomer)
            label = KIND_LABELS[kind]
            result = (f"投放 {count} 只{label}", f"外源迁移个体加入生态系统，补充遗传多样性并改变局部竞争格局。", "intervention", "info")
        elif action == "gene_shock":
            probability = min(1.0, 0.45 * scale)
            strength = 0.11 * min(2.5, scale)
            for agent in self.agents:
                values = agent.genome.to_dict()
                for name in GENE_NAMES:
                    if self.rng.random() < probability:
                        low, high = GENE_BOUNDS[name]
                        values[name] = max(low, min(high, values[name] + self.rng.gauss(0, (high - low) * strength)))
                agent.genome = Genome(**values).clamp()
            result = ("基因冲击", "环境辐射/诱变因子引发群体基因组快速重排，加速自然选择筛选。", "evolution", "warning")
        elif action == "cull_predators":
            predators = [a for a in self.agents if a.kind == "predator"]
            target_count = int(len(predators) * min(0.9, 0.45 * scale))
            for predator in predators[:target_count]:
                self._mark_death(predator, "cull")
            self.agents = [a for a in self.agents if a.id not in self.dead_ids]
            if self.pending_carcasses:
                self.carcasses.extend(self.pending_carcasses)
                self.pending_carcasses.clear()
            self.dead_ids.clear()
            result = ("捕食者清理", f"移除 {target_count} 只捕食者并转化为腐食资源，观察猎物释放效应。", "intervention", "warning")
        else:
            raise ValueError(f"Unsupported intervention: {action}")

        title, description, kind_label, severity = result
        self._emit("intervention", severity, title, description)
        self.metrics = self._compute_metrics()
        return {"action": action, "title": title, "description": description, "kind": kind_label}

    def update_config(self, changes: dict[str, Any]) -> dict[str, Any]:
        invalid = set(changes) - RUNTIME_MUTABLE_FIELDS
        if invalid:
            raise ValueError(f"Fields cannot be changed at runtime: {', '.join(sorted(invalid))}")
        merged = self.config.model_dump()
        merged.update(changes)
        updated = SimulationConfig(**merged)
        self.config = updated
        self.moisture = max(0.15, min(1.7, self.moisture))
        return updated.model_dump()

    def get_agent_detail(self, agent_id: int) -> dict[str, Any] | None:
        for agent in self.agents:
            if agent.id == agent_id:
                detail = agent.to_detail()
                record = self.lineages.get(agent.lineage_id)
                detail["lineage_born_tick"] = record.born_tick if record else 0
                detail["lineage_total_births"] = record.births if record else 0
                detail["kin_nearby"] = sum(
                    1 for other in self.agent_hash.query(agent.x, agent.y, agent.genome.vision) if other.id != agent.id and other.kind == agent.kind
                )
                return detail
        return None

    # ---------------------------------------------------------------- metrics
    def _compute_metrics(self) -> dict[str, Any]:
        populations = Counter(a.kind for a in self.agents)
        total = len(self.agents)
        active_lineages: Counter[int] = Counter(a.lineage_id for a in self.agents)
        species_count = len(active_lineages)
        shannon = 0.0
        if total:
            for count in active_lineages.values():
                p = count / total
                shannon -= p * math.log(p)

        genetic_variances = [0.0] * len(GENE_NAMES)
        mean_speed_trait = mean_vision_trait = mean_generation = avg_energy = 0.0
        if total:
            norm_matrix = [a.genome.normalized_values() for a in self.agents]
            for row in norm_matrix:
                for i, value in enumerate(row):
                    genetic_variances[i] += value * value
            mean_vectors = [sum(row[i] for row in norm_matrix) / total for i in range(len(GENE_NAMES))]
            variance = sum(
                max(0.0, genetic_variances[i] / total - mean_vectors[i] * mean_vectors[i]) for i in range(len(GENE_NAMES))
            ) / len(GENE_NAMES)
            mean_speed_trait = sum(a.genome.speed for a in self.agents) / total
            mean_vision_trait = sum(a.genome.vision for a in self.agents) / total
            mean_generation = sum(a.generation for a in self.agents) / total
            avg_energy = sum(a.energy / a.max_energy for a in self.agents) / total
        else:
            variance = 0.0

        veg_avg, nutrient_avg = self.fields.averages()
        state_counts = Counter(a.state for a in self.agents)
        death_total = sum(self.deaths_tick.values())
        return {
            "tick": self.tick,
            "populations": {
                "herbivore": populations["herbivore"],
                "predator": populations["predator"],
                "scavenger": populations["scavenger"],
                "total": total,
            },
            "births": self.births_tick,
            "deaths": death_total,
            "death_breakdown": {
                "predation": self.deaths_tick["predation"],
                "starvation": self.deaths_tick["starvation"],
                "old_age": self.deaths_tick["old_age"],
                "other": self.deaths_tick["cull"],
            },
            "species_count": species_count,
            "shannon_diversity": round(shannon, 4),
            "genetic_diversity": round(min(1.0, math.sqrt(variance) * 4.0), 4),
            "mean_speed_trait": round(mean_speed_trait, 3),
            "mean_vision_trait": round(mean_vision_trait, 2),
            "mean_generation": round(mean_generation, 2),
            "max_generation": max((a.generation for a in self.agents), default=0),
            "avg_energy_ratio": round(avg_energy, 4),
            "vegetation_biomass": round(veg_avg, 4),
            "soil_nutrients": round(nutrient_avg, 4),
            "carcass_count": len(self.carcasses),
            "carcass_biomass": round(sum(c.biomass for c in self.carcasses), 1),
            "behaviors": dict(state_counts),
        }

    def _record_history(self) -> None:
        m = self.metrics
        p = m["populations"]
        self.history.append(
            {
                "tick": self.tick,
                "herbivore": p["herbivore"],
                "predator": p["predator"],
                "scavenger": p["scavenger"],
                "total": p["total"],
                "vegetation": m["vegetation_biomass"],
                "species": m["species_count"],
                "shannon": m["shannon_diversity"],
                "genetic_diversity": m["genetic_diversity"],
                "speed_trait": m["mean_speed_trait"],
                "vision_trait": m["mean_vision_trait"],
                "generation": m["mean_generation"],
            }
        )
        if len(self.history) > 900:
            del self.history[:200]

    def active_lineage_summary(self) -> list[dict[str, Any]]:
        buckets: dict[int, list[Agent]] = defaultdict(list)
        for agent in self.agents:
            buckets[agent.lineage_id].append(agent)
        result = []
        for lid, members in buckets.items():
            record = self.lineages.get(lid)
            result.append(
                {
                    "id": lid,
                    "kind": record.founder_kind if record else members[0].kind,
                    "count": len(members),
                    "born_tick": record.born_tick if record else 0,
                    "births": record.births if record else len(members),
                    "mean_generation": round(sum(a.generation for a in members) / len(members), 1),
                    "mean_speed": round(sum(a.genome.speed for a in members) / len(members), 2),
                    "mean_vision": round(sum(a.genome.vision for a in members) / len(members), 1),
                }
            )
        result.sort(key=lambda item: (-item["count"], item["id"]))
        return result[:14]

    def _emit(self, kind: str, severity: str, title: str, description: str) -> None:
        self.events.append(
            EcoEvent(
                id=self._next_event_id,
                tick=self.tick,
                kind=kind,
                severity=severity,
                title=title,
                description=description,
            )
        )
        self._next_event_id += 1
        if len(self.events) > 120:
            del self.events[:40]

    # ---------------------------------------------------------------- snapshot
    def snapshot(self, include_history: bool = False) -> dict[str, Any]:
        phase = (self.tick % self.config.season_length) / self.config.season_length if self.config.seasons_enabled else 0.0
        season_names = ("春 · 萌发", "夏 · 繁盛", "秋 · 衰退", "冬 · 蛰伏")
        season_index = int(phase * 4) % 4 if self.config.seasons_enabled else 1
        populations = Counter(a.kind for a in self.agents)
        data: dict[str, Any] = {
            "type": "snapshot",
            "tick": self.tick,
            "running": self.running,
            "preset_id": self.preset_id,
            "config": self.config.model_dump(),
            "populations": {
                "herbivore": populations["herbivore"],
                "predator": populations["predator"],
                "scavenger": populations["scavenger"],
                "total": len(self.agents),
            },
            "world": {
                "width": self.config.world_width,
                "height": self.config.world_height,
                "cols": self.fields.cols,
                "rows": self.fields.rows,
                "topology": self.config.topology,
                "season_name": season_names[season_index],
                "season_progress": round(phase, 3),
                "sunlight": round(self.sunlight, 3),
                "moisture": round(self.moisture, 3),
                "temperature": round(self.temperature, 1),
                "weather": self.weather_kind,
                "weather_remaining": self.weather_remaining,
            },
            "agents": [a.to_summary() for a in self.agents],
            "carcasses": [
                {"id": c.id, "x": round(c.x, 1), "y": round(c.y, 1), "biomass": round(c.biomass, 2)} for c in self.carcasses
            ],
            "vegetation": [round(v, 2) for v in self.fields.vegetation],
            "nutrients": [round(n, 2) for n in self.fields.nutrients],
            "metrics": self.metrics,
            "lineages": self.active_lineage_summary(),
            "events": [event.to_dict() for event in self.events[-40:]],
        }
        if include_history:
            data["history"] = self.history.copy()
        return data

    # ---------------------------------------------------------------- helpers
    def _apply_bounds(self, agent: Agent) -> None:
        width, height = self.config.world_width, self.config.world_height
        if self.config.topology == "torus":
            agent.x %= width
            agent.y %= height
        else:
            margin = agent.radius + 2
            if agent.x < margin or agent.x > width - margin:
                agent.vx *= -1
                agent.x = max(margin, min(width - margin, agent.x))
            if agent.y < margin or agent.y > height - margin:
                agent.vy *= -1
                agent.y = max(margin, min(height - margin, agent.y))

    def _dx(self, x1: float, x2: float) -> float:
        return NutrientField._wrap_delta(x2 - x1, self.config.world_width) if self.config.topology == "torus" else x2 - x1

    def _dy(self, y1: float, y2: float) -> float:
        return NutrientField._wrap_delta(y2 - y1, self.config.world_height) if self.config.topology == "torus" else y2 - y1

    def _distance_xy(self, x1: float, y1: float, x2: float, y2: float) -> float:
        return math.hypot(self._dx(x1, x2), self._dy(y1, y2))

    def _distance(self, a: Agent, b: Agent) -> float:
        return self._distance_xy(a.x, a.y, b.x, b.y)

    @staticmethod
    def _weather_label(kind: str) -> str:
        return {"rain": "降雨", "drought": "干旱", "heatwave": "热浪", "normal": "常规气候"}.get(kind, kind)
