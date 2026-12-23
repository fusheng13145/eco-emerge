from __future__ import annotations

import random


class NutrientField:
    """Two coupled 2D fields: vegetation biomass and soil nutrients."""

    def __init__(self, cols: int, rows: int, width: float, height: float, rng: random.Random):
        self.cols = cols
        self.rows = rows
        self.width = width
        self.height = height
        self.cell_w = width / cols
        self.cell_h = height / rows
        size = cols * rows

        self.vegetation = [0.0] * size
        self.nutrients = [0.0] * size
        veg_patches = self._patches(rng, count=22, spread=0.16)
        nutrient_patches = self._patches(rng, count=14, spread=0.2)

        for gy in range(rows):
            py = (gy + 0.5) / rows
            for gx in range(cols):
                px = (gx + 0.5) / cols
                v_noise = sum(
                    strength * max(0.0, 1.0 - self._torus_dist(px, py, cx, cy) / spread)
                    for cx, cy, strength, spread in veg_patches
                )
                n_noise = sum(
                    strength * max(0.0, 1.0 - self._torus_dist(px, py, cx, cy) / spread)
                    for cx, cy, strength, spread in nutrient_patches
                )
                idx = gy * cols + gx
                self.vegetation[idx] = min(0.92, max(0.05, 0.22 + v_noise * 0.48 + rng.uniform(-0.04, 0.04)))
                self.nutrients[idx] = min(1.0, max(0.12, 0.45 + n_noise * 0.36 + rng.uniform(-0.04, 0.04)))

    @staticmethod
    def _patches(rng: random.Random, count: int, spread: float) -> list[tuple[float, float, float, float]]:
        return [
            (rng.random(), rng.random(), rng.uniform(0.55, 1.0), spread * rng.uniform(0.65, 1.35))
            for _ in range(count)
        ]

    def _torus_dist(self, x1: float, y1: float, x2: float, y2: float) -> float:
        dx = abs(x1 - x2)
        dy = abs(y1 - y2)
        return ((min(dx, 1.0 - dx)) ** 2 + (min(dy, 1.0 - dy)) ** 2) ** 0.5

    def step(self, regrowth: float, diffusion: float, sunlight: float, moisture: float) -> None:
        cols, rows = self.cols, self.rows
        veg = self.vegetation
        nutrients = self.nutrients
        next_veg = veg.copy()
        next_nut = nutrients.copy()
        climate = max(0.05, sunlight * moisture)

        for y in range(rows):
            up = ((y - 1) % rows) * cols
            down = ((y + 1) % rows) * cols
            row = y * cols
            for x in range(cols):
                i = row + x
                left = row + ((x - 1) % cols)
                right = row + ((x + 1) % cols)
                neighbor_v = 0.25 * (veg[up + x] + veg[down + x] + veg[left] + veg[right])
                value = veg[i] + diffusion * (neighbor_v - veg[i])
                n = nutrients[i]
                growth = regrowth * climate * value * (1.0 - value) * (0.35 + 0.65 * min(1.2, n))
                value = min(1.0, max(0.0, value + growth))
                # Slow geological weathering plus biological uptake keeps soil finite.
                n = min(1.0, max(0.02, n - growth * 0.26 + 0.0015 * (0.78 - n)))
                next_veg[i] = value
                next_nut[i] = n

        self.vegetation = next_veg
        self.nutrients = next_nut

    def graze(self, x: float, y: float, radius: float, demand: float) -> float:
        gx = x / self.cell_w - 0.5
        gy = y / self.cell_h - 0.5
        span_x = max(1, int(radius / self.cell_w))
        span_y = max(1, int(radius / self.cell_h))
        cx0, cy0 = int(gx), int(gy)
        removed = 0.0

        for dy in range(-span_y, span_y + 1):
            for dx in range(-span_x, span_x + 1):
                wx = (cx0 + dx) * self.cell_w + self.cell_w * 0.5
                wy = (cy0 + dy) * self.cell_h + self.cell_h * 0.5
                ex = self._wrap_delta(wx - x, self.width)
                ey = self._wrap_delta(wy - y, self.height)
                if ex * ex + ey * ey > radius * radius:
                    continue
                ix = (cx0 + dx) % self.cols
                iy = (cy0 + dy) % self.rows
                idx = iy * self.cols + ix
                remaining_demand = demand - removed
                if remaining_demand <= 1e-9:
                    return removed
                take = min(self.vegetation[idx], remaining_demand * 0.7)
                if take > 0:
                    self.vegetation[idx] -= take
                    removed += take
        return removed

    def deposit_nutrients(self, x: float, y: float, amount: float) -> None:
        gx = min(self.cols - 1, max(0, int(x / self.cell_w)))
        gy = min(self.rows - 1, max(0, int(y / self.cell_h)))
        idx = gy * self.cols + gx
        self.nutrients[idx] = min(1.0, self.nutrients[idx] + amount)

    def enrich(self, x: float, y: float, radius: float, amount: float) -> None:
        gx = int(x / self.cell_w)
        gy = int(y / self.cell_h)
        span_x = int(radius / self.cell_w) + 1
        span_y = int(radius / self.cell_h) + 1
        for dy in range(-span_y, span_y + 1):
            for dx in range(-span_x, span_x + 1):
                ix = (gx + dx) % self.cols
                iy = (gy + dy) % self.rows
                idx = iy * self.cols + ix
                self.vegetation[idx] = min(1.0, self.vegetation[idx] + amount)
                self.nutrients[idx] = min(1.0, self.nutrients[idx] + amount * 0.35)

    def averages(self) -> tuple[float, float]:
        count = len(self.vegetation)
        return sum(self.vegetation) / count, sum(self.nutrients) / count

    @staticmethod
    def _wrap_delta(value: float, span: float) -> float:
        if value > span * 0.5:
            return value - span
        if value < -span * 0.5:
            return value + span
        return value
