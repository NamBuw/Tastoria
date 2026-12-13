"""Lớp 1 — nguyên liệu tương đương, theo đúng luật của backend (``substitute/service.py::candidates``).

Một cặp ``ingredient → substitute`` chỉ áp dụng khi ngữ cảnh (slot, cách nấu) của cặp khớp với món hoặc để trống;
thứ tự ưu tiên: khớp cả hai → chỉ slot → chỉ cách nấu → không ngữ cảnh, rồi điểm cao hơn. Đồ thay phải cùng nhóm thực
phẩm với nguyên liệu gốc. (Lọc dị ứng / chế độ ăn làm ở backend, theo hồ sơ người dùng.)
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

import yaml

from tastoria_ml.kb.recipe_table import KB_DIR, load_ingredients


@dataclass(frozen=True)
class Pair:
    ingredient: str
    substitute: str
    slot: str | None
    method: str | None
    score: float
    ratio: float


def context_rank(p: Pair, slot: str, method: str) -> int | None:
    if p.slot not in (None, slot) or p.method not in (None, method):
        return None
    return {(True, True): 0, (True, False): 1, (False, True): 2, (False, False): 3}[
        (p.slot is not None, p.method is not None)
    ]


class SubstitutionTable:
    def __init__(self, pairs: list[Pair], food_group: dict[str, str]):
        self._by_ingredient: dict[str, list[Pair]] = defaultdict(list)
        for p in pairs:
            same_group = food_group.get(p.ingredient) is not None and food_group.get(p.ingredient) == food_group.get(
                p.substitute
            )
            if same_group and p.ingredient != p.substitute:
                self._by_ingredient[p.ingredient].append(p)

    @classmethod
    def load(cls, kb_dir: Path = KB_DIR) -> SubstitutionTable:
        raw = yaml.safe_load((Path(kb_dir) / "substitution_pairs.yaml").read_text(encoding="utf-8"))
        pairs = [
            Pair(
                p["ingredient"],
                p["substitute"],
                p.get("context_slot"),
                p.get("context_method"),
                float(p["score"]),
                float(p.get("ratio") or 1.0),
            )
            for p in raw["pairs"]
        ]
        groups = {n: i["food_group"] for n, i in load_ingredients(kb_dir).items()}
        return cls(pairs, groups)

    @classmethod
    def empty(cls) -> SubstitutionTable:
        return cls([], {})

    def options(self, ingredient: str, slot: str, method: str) -> list[Pair]:
        """Các cặp áp dụng được cho ``ingredient`` trong ngữ cảnh món, theo thứ tự ưu tiên."""
        ranked = [(r, p) for p in self._by_ingredient.get(ingredient, ()) if (r := context_rank(p, slot, method)) is not None]
        return [p for _, p in sorted(ranked, key=lambda x: (x[0], -x[1].score, x[1].substitute))]

    def best_in(self, ingredient: str, pantry: frozenset[str], slot: str, method: str) -> Pair | None:
        """Đồ thay tốt nhất mà tủ lạnh đang có, hoặc ``None``."""
        return next((p for p in self.options(ingredient, slot, method) if p.substitute in pantry), None)
