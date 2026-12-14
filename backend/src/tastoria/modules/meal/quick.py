"""Quick cook ranking ("Nấu nhanh 1–2 món"): which recipes the pantry can cook, or nearly — module A of the ML report.

Pure functions, no database. The model is trained in ``ml/src/tastoria_ml/pantry_match`` and exported to
``data/processed/pantry_match/serving.json`` (standardised Logistic Regression over the features below); this file
must compute every feature exactly as ``tastoria_ml.pantry_match.features`` does — the golden file written next to
the serving file is checked in ``backend/tests/unit/test_quick_cook.py``.

Per recipe, each required line (not a staple, not optional) is
  * ``have``        its ingredient is in the pantry,
  * ``substituted`` else a lookup-table pair for the recipe's context (exact > slot > method > none, then score) has
                    its substitute in the pantry, same food group, active and allowed for the user (BR-ALG-01),
  * ``missing``     otherwise.
Shown: recipes with something covered; fully covered recipes first, then by model score.
"""

from __future__ import annotations

import json
import math
import uuid
from collections import Counter
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path

from tastoria.modules.catalog.schemas import IngredientView, RecipeLine, RecipeView
from tastoria.modules.substitute.schemas import PairView

FEATURES: tuple[str, ...] = (
    "ti_le_co",
    "ti_le_co_idf",
    "ti_le_co_idf_thay",
    "thieu_chinh",
    "thieu_phu",
    "thieu_gia_vi",
    "so_thay",
    "diem_thay_thap_nhat",
    "ti_le_chinh_co",
    "so_nguyen_lieu",
    "gio_nau",
)
ROLE_ORDER = {"main": 0, "side": 1, "seasoning": 2}
DEFAULT_SERVING = Path(__file__).resolve().parents[5] / "data" / "processed" / "pantry_match" / "serving.json"


@dataclass(frozen=True)
class Model:
    features: tuple[str, ...]
    mean: tuple[float, ...]
    scale: tuple[float, ...]
    coef: tuple[float, ...]
    intercept: float
    idf: Mapping[str, float]  # by ingredient name_vi
    idf_unseen: float
    version: str

    def score(self, f: Mapping[str, float]) -> float:
        return self.intercept + sum(
            c * (f[name] - m) / s for name, m, s, c in zip(self.features, self.mean, self.scale, self.coef, strict=True)
        )


def load_model(path: Path | None = None) -> Model | None:
    """The exported model, or None when the file is absent (the ranking then falls back to the coverage share)."""
    p = path or DEFAULT_SERVING
    if not p.is_file():
        return None
    d = json.loads(p.read_text(encoding="utf-8"))
    if d.get("kind") != "pantry_match.serving.v1":
        raise ValueError(f"{p}: not a pantry_match.serving.v1 file")
    idf = d["idf_table"]
    return Model(
        features=tuple(d["features"]),
        mean=tuple(d["mean"]),
        scale=tuple(d["scale"]),
        coef=tuple(d["coef"]),
        intercept=float(d["intercept"]),
        idf=idf["by_name"],
        idf_unseen=float(idf["unseen"]),
        version=str(d.get("version", "")),
    )


@dataclass(frozen=True)
class Sub:
    line: RecipeLine
    substitute: IngredientView
    score: float


@dataclass(frozen=True)
class Match:
    recipe: RecipeView
    have: tuple[RecipeLine, ...]
    substituted: tuple[Sub, ...]
    missing: tuple[RecipeLine, ...]
    features: Mapping[str, float]
    score: float

    @property
    def fully_covered(self) -> bool:
        return not self.missing

    @property
    def covered_share(self) -> float:
        return self.features["ti_le_co_idf_thay"]


def required_lines(r: RecipeView) -> tuple[RecipeLine, ...]:
    return tuple(ln for ln in r.lines if not ln.ingredient.is_staple and not ln.is_optional)


def idf_from_recipes(recipes: Sequence[RecipeView]) -> tuple[dict[str, float], float]:
    """Fallback IDF when no model is deployed: the same formula over the published recipes."""
    df = Counter(name for r in recipes for name in {ln.ingredient.name_vi for ln in required_lines(r)})
    n = max(len(recipes), 1)
    return {k: math.log(n / v) + 1.0 for k, v in df.items()}, math.log(n) + 1.0


def _best_sub(
    line: RecipeLine,
    recipe: RecipeView,
    pantry: set[uuid.UUID],
    pairs: Mapping[uuid.UUID, Sequence[PairView]],
    ingredient: Callable[[uuid.UUID], IngredientView | None],
    allowed: Callable[[IngredientView], bool],
    rank: Callable[[str | None, str | None, str, str], int | None],
) -> Sub | None:
    best: tuple[int, float, str, IngredientView] | None = None
    for p in pairs.get(line.ingredient.id, ()):
        if p.substitute_id not in pantry or p.substitute_id == line.ingredient.id:
            continue
        r = rank(p.context_slot, p.context_method_code, recipe.slot, recipe.method_code)
        sub = ingredient(p.substitute_id)
        if r is None or sub is None or not sub.is_active or sub.food_group_code != line.ingredient.food_group_code:
            continue
        if not allowed(sub):
            continue
        key = (r, -p.score, sub.name_vi, sub)
        if best is None or key[:3] < best[:3]:
            best = key
    return None if best is None else Sub(line, best[3], -best[1])


def match(
    recipe: RecipeView,
    pantry: set[uuid.UUID],
    pairs: Mapping[uuid.UUID, Sequence[PairView]],
    ingredient: Callable[[uuid.UUID], IngredientView | None],
    allowed: Callable[[IngredientView], bool],
    rank: Callable[[str | None, str | None, str, str], int | None],
    idf: Mapping[str, float],
    idf_unseen: float,
    model: Model | None,
) -> Match:
    have: list[RecipeLine] = []
    subs: list[Sub] = []
    missing: list[RecipeLine] = []
    req = required_lines(recipe)
    for ln in req:
        if ln.ingredient.id in pantry:
            have.append(ln)
        elif (s := _best_sub(ln, recipe, pantry, pairs, ingredient, allowed, rank)) is not None:
            subs.append(s)
        else:
            missing.append(ln)
    f = features(recipe, req, have, subs, missing, idf, idf_unseen)
    score = model.score(f) if model is not None else f["ti_le_co_idf_thay"]
    return Match(recipe, tuple(have), tuple(subs), tuple(missing), f, score)


def features(
    recipe: RecipeView,
    req: Sequence[RecipeLine],
    have: Sequence[RecipeLine],
    subs: Sequence[Sub],
    missing: Sequence[RecipeLine],
    idf: Mapping[str, float],
    idf_unseen: float,
) -> dict[str, float]:
    minutes = sum(s.minutes for s in recipe.steps) / 60
    n = len(req)
    if n == 0:
        vals = (1.0, 1.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 1.0, 0.0, minutes)
        return dict(zip(FEATURES, vals, strict=True))
    w = {ln.ingredient.name_vi: idf.get(ln.ingredient.name_vi, idf_unseen) for ln in req}
    total = sum(w.values())
    have_w = sum(w[ln.ingredient.name_vi] for ln in have)
    sub_w = sum(w[s.line.ingredient.name_vi] * s.score for s in subs)
    miss_roles = Counter(ln.role for ln in missing)
    mains = [ln for ln in req if ln.role == "main"]
    covered = {ln.ingredient.id for ln in have} | {s.line.ingredient.id for s in subs}
    vals = (
        len(have) / n,
        have_w / total,
        (have_w + sub_w) / total,
        float(miss_roles["main"]),
        float(miss_roles["side"]),
        float(miss_roles["seasoning"]),
        float(len(subs)),
        min((s.score for s in subs), default=1.0),
        (sum(ln.ingredient.id in covered for ln in mains) / len(mains)) if mains else 1.0,
        float(n),
        minutes,
    )
    return dict(zip(FEATURES, vals, strict=True))


def rank_matches(matches: Iterable[Match]) -> list[Match]:
    """Recipes with something covered; fully covered first, then score, then fewer minutes, then name."""
    shown = [m for m in matches if m.covered_share > 0]
    return sorted(
        shown,
        key=lambda m: (not m.fully_covered, -m.score, sum(s.minutes for s in m.recipe.steps), m.recipe.name_vi),
    )


def missing_in_order(m: Match, idf: Mapping[str, float], idf_unseen: float) -> list[RecipeLine]:
    """Missing lines, the ones that matter most first: main before side before seasoning, rarer first."""
    return sorted(
        m.missing,
        key=lambda ln: (ROLE_ORDER.get(ln.role, 3), -idf.get(ln.ingredient.name_vi, idf_unseen), ln.ingredient.name_vi),
    )
