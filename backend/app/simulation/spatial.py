from __future__ import annotations

from typing import Generic, Iterable, Protocol, TypeVar


class Positioned(Protocol):
    id: int
    x: float
    y: float


T = TypeVar("T", bound=Positioned)


class SpatialHash(Generic[T]):
    """Flat-grid spatial index; query visits only cells overlapping bounding box."""

    def __init__(self, cell_size: float, width: float, height: float, wrap: bool = True):
        self.cell_size = max(1.0, cell_size)
        self.width = width
        self.height = height
        self.wrap = wrap
        self.cols = max(1, int(width / self.cell_size))
        self.rows = max(1, int(height / self.cell_size))
        self.buckets: list[list[T]] = [[] for _ in range(self.cols * self.rows)]

    def clear(self) -> None:
        for bucket in self.buckets:
            bucket.clear()

    def insert(self, item: T) -> None:
        bx = int(item.x / self.cell_size) % self.cols
        by = int(item.y / self.cell_size) % self.rows
        self.buckets[by * self.cols + bx].append(item)

    def rebuild(self, items: Iterable[T]) -> None:
        self.clear()
        for item in items:
            self.insert(item)

    def query(self, x: float, y: float, radius: float, exclude_id: int | None = None) -> list[T]:
        r2 = radius * radius
        min_x = int((x - radius) / self.cell_size)
        max_x = int((x + radius) / self.cell_size)
        min_y = int((y - radius) / self.cell_size)
        max_y = int((y + radius) / self.cell_size)
        if not self.wrap:
            min_x, max_x = max(0, min_x), min(self.cols - 1, max_x)
            min_y, max_y = max(0, min_y), min(self.rows - 1, max_y)

        if max_x - min_x + 1 <= self.cols and max_y - min_y + 1 <= self.rows:
            xs = [bx % self.cols for bx in range(min_x, max_x + 1)]
            ys = [by % self.rows for by in range(min_y, max_y + 1)]
        else:
            xs, ys = [], []
            seen_x, seen_y = set(), set()
            for bx in range(min_x, max_x + 1):
                mapped = bx % self.cols if self.wrap else bx
                if 0 <= mapped < self.cols and mapped not in seen_x:
                    seen_x.add(mapped)
                    xs.append(mapped)
            for by in range(min_y, max_y + 1):
                mapped = by % self.rows if self.wrap else by
                if 0 <= mapped < self.rows and mapped not in seen_y:
                    seen_y.add(mapped)
                    ys.append(mapped)

        found: list[T] = []
        wrap = self.wrap
        half_w, half_h = self.width * 0.5, self.height * 0.5
        width, height = self.width, self.height
        cols = self.cols
        buckets = self.buckets
        for by in ys:
            row_offset = by * cols
            for bx in xs:
                for item in buckets[row_offset + bx]:
                    if item.id == exclude_id:
                        continue
                    dx = item.x - x
                    if wrap:
                        if dx > half_w:
                            dx -= width
                        elif dx < -half_w:
                            dx += width
                    if -radius <= dx <= radius:
                        dy = item.y - y
                        if wrap:
                            if dy > half_h:
                                dy -= height
                            elif dy < -half_h:
                                dy += height
                        if dx * dx + dy * dy <= r2:
                            found.append(item)
        return found
