from __future__ import annotations

from typing import Any

from app.core.config import SimulationConfig

PRESETS: dict[str, dict[str, Any]] = {
    "balanced": {
        "name": "万物共生",
        "en_name": "Symbiosis",
        "subtitle": "稳定三营养级基线",
        "description": "适中的初级生产力与捕食压力，适合观察周期性种群振荡与自然谱系分化。",
        "accent": "#4ade80",
        "tags": ["均衡", "推荐"],
        "overrides": {},
    },
    "oscillation": {
        "name": "猎食振荡",
        "en_name": "Predator Wave",
        "subtitle": "高密度捕食—猎物循环",
        "description": "较高的植食者基数与捕食者初始密度，呈现明显的 Lotka–Volterra 式相位滞后。",
        "accent": "#f87171",
        "tags": ["捕食", "周期"],
        "overrides": {
            "initial_herbivores": 240,
            "initial_predators": 36,
            "initial_scavengers": 22,
            "max_agents": 500,
            "grass_regrowth": 0.06,
            "predator_metabolism": 1.2,
        },
    },
    "cambrian": {
        "name": "寒武纪爆发",
        "en_name": "Cambrian Bloom",
        "subtitle": "高突变与快速辐射演化",
        "description": "富饶初级生产力配合 2.4 倍突变尺度，短时间内诞生大量新谱系与性状分支。",
        "accent": "#c084fc",
        "tags": ["演化", "高变异"],
        "overrides": {
            "initial_herbivores": 200,
            "initial_predators": 22,
            "initial_scavengers": 32,
            "max_agents": 520,
            "grass_regrowth": 0.095,
            "mutation_rate_scale": 2.4,
            "speciation_threshold": 0.085,
            "season_length": 1500,
        },
    },
    "drought": {
        "name": "干旱冰期",
        "en_name": "Arid Extremes",
        "subtitle": "强季节性与资源稀缺",
        "description": "低基础湿度与强烈季节波动，检验智能体的探索、储能及种群韧性。",
        "accent": "#60a5fa",
        "tags": ["极端气候", "韧性"],
        "overrides": {
            "initial_herbivores": 170,
            "initial_predators": 18,
            "initial_scavengers": 35,
            "grass_regrowth": 0.04,
            "baseline_moisture": 0.62,
            "season_strength": 0.62,
            "season_length": 720,
            "herbivore_metabolism": 1.15,
        },
    },
    "scavenger": {
        "name": "腐食循环",
        "en_name": "Carrion Web",
        "subtitle": "高频扰动与养分回收",
        "description": "庞大的腐食者群落与快速代谢捕食者，突出死亡—分解—再生产的物质闭环。",
        "accent": "#fbbf24",
        "tags": ["分解者", "物质流"],
        "overrides": {
            "initial_herbivores": 210,
            "initial_predators": 36,
            "initial_scavengers": 90,
            "grass_regrowth": 0.062,
            "predator_metabolism": 1.25,
            "scavenger_metabolism": 0.88,
        },
    },
}


def build_config(
    preset_id: str = "balanced",
    seed: int = 42,
    overrides: dict[str, Any] | None = None,
) -> SimulationConfig:
    if preset_id not in PRESETS:
        raise KeyError(f"Unknown preset: {preset_id}")
    values = dict(PRESETS[preset_id]["overrides"])
    values["seed"] = seed
    if overrides:
        values.update(overrides)
    return SimulationConfig(**values)
