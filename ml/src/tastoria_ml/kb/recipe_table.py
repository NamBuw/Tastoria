"""Flat, read-only view of the KB recipes and ingredients for the course experiments (``pantry_match``).

One :class:`RecipeRow` per file ``data/kb/recipes/<slot>/<slug>.yaml``, loaded through the validated
:func:`tastoria_ml.kb.recipes.load_recipes`. Staples (``is_staple: true`` in ``ingredients.yaml``: dầu ăn, muối,
đường, nước mắm…) are dropped, exactly as the app's pantry match does
(``backend/src/tastoria/modules/catalog/service.py::_pantry_match_ratio``): every kitchen is assumed to have them.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import yaml

from tastoria_ml.kb.recipes import load_recipes

REPO = Path(__file__).resolve().parents[4]
KB_DIR = REPO / "data" / "kb"
SLOTS: tuple[str, ...] = ("man", "rau", "canh")


@dataclass(frozen=True)
class Line:
    name: str
    role: str  # main | side | seasoning
    optional: bool
    grams: float


@dataclass(frozen=True)
class RecipeRow:
    slug: str
    name_vi: str
    slot: str
    method: str
    minutes: int
    tags: tuple[str, ...]
    lines: tuple[Line, ...]  # non-staple ingredients only

    @property
    def required(self) -> tuple[Line, ...]:
        """The lines the app counts in "% đồ": non-staple and not optional."""
        return tuple(ln for ln in self.lines if not ln.optional)


def load_ingredients(kb_dir: Path = KB_DIR) -> dict[str, dict]:
    """``ingredients.yaml`` keyed by ``name_vi``."""
    raw = yaml.safe_load((Path(kb_dir) / "ingredients.yaml").read_text(encoding="utf-8"))
    return {i["name_vi"]: i for i in raw["ingredients"]}


def load_staples(kb_dir: Path = KB_DIR) -> frozenset[str]:
    return frozenset(n for n, i in load_ingredients(kb_dir).items() if i.get("is_staple"))


def load_rows(kb_dir: Path = KB_DIR) -> list[RecipeRow]:
    """Every KB recipe as a :class:`RecipeRow`, sorted by slug. Raises if any recipe file fails to parse."""
    rep = load_recipes(Path(kb_dir))
    if rep.errors:
        raise ValueError("recipe files do not parse:\n" + "\n".join(rep.errors[:20]))
    staples = load_staples(kb_dir)
    rows = [
        RecipeRow(
            slug=r.slug,
            name_vi=r.name_vi,
            slot=r.slot,
            method=r.method,
            minutes=sum(s.minutes for s in r.steps),
            tags=tuple(r.tags),
            lines=tuple(
                Line(i.name, i.role, i.optional, float(i.grams)) for i in r.ingredients if i.name not in staples
            ),
        )
        for r in rep.recipes.values()
    ]
    return sorted(rows, key=lambda row: row.slug)
