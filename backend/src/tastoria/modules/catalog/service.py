"""catalog public interface (M04): reference data, recipes, ingredients, the offline snapshot, the bundle import
(UC25) and the read-only views other modules plan with (meal, pantry, substitute, cooking).

The hard filter primitive `recipe_allowed` lives here because every module that proposes food (meal, substitute)
must apply the same rule: a recipe is excluded when any of its lines — staples and optional lines included — or its
made-ahead item belongs to an excluded allergen group or food group (BR-ALG-01, BR-DIET-01).
"""

from __future__ import annotations

import hashlib
import json
import threading
import uuid
from collections import defaultdict
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any

from fastapi import Request
from fastapi.encoders import jsonable_encoder
from sqlalchemy import select, text, tuple_
from sqlalchemy.orm import Session

from tastoria.core import pagination
from tastoria.core.clock import utcnow
from tastoria.core.errors import ApiError, ProblemCode
from tastoria.core.text import fold
from tastoria.modules.catalog import importer
from tastoria.modules.catalog import nutrition as nut
from tastoria.modules.catalog.bundle import Bundle, load_bundle
from tastoria.modules.catalog.models import (
    AllergenGroup,
    CookingMethod,
    Diet,
    DietExclusion,
    FoodGroup,
    FoodItem,
    FoodNutrient,
    Ingredient,
    IngredientAllergen,
    IngredientSynonym,
    IngredientUnit,
    Nutrient,
    QtyLevel,
    Recipe,
    RecipeIngredient,
    RecipeMakeAhead,
    RecipeNutrition,
    RecipeSource,
    RecipeStep,
    RecipeTag,
    Tag,
    VisionClass,
    VisionClassIngredient,
)
from tastoria.modules.catalog.schemas import (
    AllergenGroupOut,
    CatalogSnapshot,
    CodeName,
    ConsentPurposeRef,
    DietOut,
    FoodNutrition,
    IngredientExportRef,
    IngredientOut,
    IngredientPage,
    IngredientUnitOut,
    IngredientView,
    MakeAheadOut,
    MakeAheadView,
    NutrientOut,
    QtyLevelOut,
    RecipeExportRef,
    RecipeIngredientOut,
    RecipeLine,
    RecipeNutrientOut,
    RecipeOut,
    RecipeRef,
    RecipeSourceOut,
    RecipeStepOut,
    RecipeSummary,
    RecipeSummaryPage,
    RecipeView,
    ReferenceData,
    StepView,
    TagOut,
    VisionClassView,
)

RICE_FCT_CODE = nut.RICE_FCT_CODE
STIR_FRY_METHOD = "xao"  # BR-COOK-01: "món xào xong cuối"


@dataclass(frozen=True)
class CatalogDeps:
    """Installed by tastoria.app: /reference lists consent purposes, owned by privacy (no import from here)."""

    consent_purposes: Callable[[Session], Sequence[object]]
    available_ingredient_ids: Callable[[Session, uuid.UUID], set[uuid.UUID]] = lambda s, uid: set()


def catalog_deps(request: Request) -> CatalogDeps:
    return request.app.state.catalog


# ---------------------------------------------------------------- small lookups (also used by profile)


def unknown_allergen_codes(session: Session, codes: Iterable[str]) -> list[str]:
    wanted = set(codes)
    if not wanted:
        return []
    known = set(session.scalars(select(AllergenGroup.code).where(AllergenGroup.code.in_(wanted))).all())
    return sorted(wanted - known)


def diet_exists(session: Session, code: str) -> bool:
    return session.get(Diet, code) is not None


def cooking_method_codes(session: Session) -> frozenset[str]:
    return frozenset(session.scalars(select(CookingMethod.code)).all())


def not_published_recipe_ids(session: Session, recipe_ids: Iterable[uuid.UUID]) -> list[uuid.UUID]:
    """Ids that do not exist or are not `published` (draft, retired)."""
    wanted = list(dict.fromkeys(recipe_ids))
    if not wanted:
        return []
    ok = set(session.scalars(select(Recipe.id).where(Recipe.id.in_(wanted), Recipe.status == "published")).all())
    return [r for r in wanted if r not in ok]


def published_recipe_refs(session: Session) -> list[RecipeRef]:
    """Every `published` recipe as (id, name, slot, status), ordered by id (stable input for seeded sampling)."""
    rows = session.execute(
        select(Recipe.id, Recipe.name_vi, Recipe.slot, Recipe.status)
        .where(Recipe.status == "published")
        .order_by(Recipe.id)
    )
    return [RecipeRef(*r) for r in rows]


def recipe_refs(session: Session, ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, RecipeRef]:
    """Any status: a survey keeps showing and exporting the recipe it assigned, even once retired (BR-CATALOG-01)."""
    wanted = list(set(ids))
    if not wanted:
        return {}
    rows = session.execute(select(Recipe.id, Recipe.name_vi, Recipe.slot, Recipe.status).where(Recipe.id.in_(wanted)))
    return {r[0]: RecipeRef(*r) for r in rows}


# Food groups that are never part of a meal tray: snacks, sweets and soft drinks (data/kb/ref/food_groups.yaml,
# `do_an_vat`). The detector may recognise them and the pantry keeps them, but the composer, the hard filter and the
# substitute picker always leave them out, whatever the diet.
NON_MEAL_FOOD_GROUPS: frozenset[str] = frozenset({"do_an_vat"})


def excluded_food_groups(session: Session, diet_code: str | None) -> frozenset[str]:
    """Food groups the meal composer must skip: the non-meal groups always, plus those a diet excludes
    (BR-DIET-01)."""
    if diet_code is None:
        return NON_MEAL_FOOD_GROUPS
    return NON_MEAL_FOOD_GROUPS | frozenset(
        session.scalars(select(DietExclusion.food_group_code).where(DietExclusion.diet_code == diet_code)).all()
    )


# Per diet, beyond the excluded food groups (PLAN-ML v3 §2.2): cooking methods it never allows (hard filter, like the
# excluded groups: "giảm cân" may eat chicken but not fried chicken) and nutrition it prefers (soft: the kitchen
# assistant labels and reorders dishes, nothing is removed). Nutrition labels: assistant/nutrition.py.
FRIED_METHODS: frozenset[str] = frozenset({"chien"})
DIET_AVOID_METHODS: dict[str, frozenset[str]] = {"giam_can": FRIED_METHODS}
DIET_PRIORITIES: dict[str, tuple[str, ...]] = {
    "giam_can": ("it_beo", "vua_bua", "nhieu_xo"),
    "than_thien_duong_huyet": ("it_tinh_bot", "nhieu_xo"),
    "tang_co": ("nhieu_dam",),
    "it_tinh_bot": ("it_tinh_bot",),
}


def avoided_methods(diet_code: str | None, avoid_fried: bool = False) -> frozenset[str]:
    """Cooking methods the user's dishes may not use: the diet's plus fried food when the user limits it."""
    return DIET_AVOID_METHODS.get(diet_code or "", frozenset()) | (FRIED_METHODS if avoid_fried else frozenset())


def diet_priorities(diet_code: str | None) -> tuple[str, ...]:
    return DIET_PRIORITIES.get(diet_code or "", ())


def qty_level_grams(session: Session, food_group_code: str, level: str) -> tuple[float, float] | None:
    """[g_min, g_max] of ít/vừa/nhiều for a food group (BR-QTY-02)."""
    row = session.get(QtyLevel, (food_group_code, level))
    return (float(row.g_min), float(row.g_max)) if row else None


def recipe_allowed(recipe: RecipeView, allergens: Iterable[str], excluded_groups: Iterable[str]) -> bool:
    """Hard filter (BR-ALG-01, BR-DIET-01): False when any line (staples and optional lines too) or the make-ahead item
    is in one of `allergens`, in one of `excluded_groups` or in a non-meal group (NON_MEAL_FOOD_GROUPS)."""
    groups = NON_MEAL_FOOD_GROUPS | set(excluded_groups)
    return not (recipe.allergen_codes & set(allergens)) and not (recipe.food_group_codes & groups)


def method_allowed(recipe: RecipeView, avoided: Iterable[str]) -> bool:
    """Hard filter by cooking method (diet or the user's "hạn chế đồ chiên rán", see avoided_methods)."""
    return recipe.method_code not in set(avoided)


def ingredient_allowed(ing: IngredientView, allergens: Iterable[str], excluded_groups: Iterable[str]) -> bool:
    groups = NON_MEAL_FOOD_GROUPS | set(excluded_groups)
    return not (ing.allergen_codes & set(allergens)) and ing.food_group_code not in groups


# ---------------------------------------------------------------- views


def ingredients_by_ids(session: Session, ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, IngredientView]:
    wanted = list(set(ids))
    if not wanted:
        return {}
    return _ingredient_views(session, select(Ingredient).where(Ingredient.id.in_(wanted)))


def active_ingredients(session: Session, food_group_code: str | None = None) -> dict[uuid.UUID, IngredientView]:
    q = select(Ingredient).where(Ingredient.is_active)
    if food_group_code is not None:
        q = q.where(Ingredient.food_group_code == food_group_code)
    return _ingredient_views(session, q)


def _ingredient_views(session: Session, query) -> dict[uuid.UUID, IngredientView]:  # noqa: ANN001
    rows = list(session.scalars(query))
    ids = [r.id for r in rows]
    if not ids:
        return {}
    allergens: dict[uuid.UUID, set[str]] = defaultdict(set)
    for iid, code in session.execute(
        select(IngredientAllergen.ingredient_id, IngredientAllergen.allergen_code).where(
            IngredientAllergen.ingredient_id.in_(ids)
        )
    ):
        allergens[iid].add(code)
    units: dict[uuid.UUID, dict[str, float]] = defaultdict(dict)
    for u in session.scalars(select(IngredientUnit).where(IngredientUnit.ingredient_id.in_(ids))):
        units[u.ingredient_id][u.unit_code] = float(u.grams_per_unit)
    return {
        r.id: IngredientView(
            id=r.id,
            name_vi=r.name_vi,
            food_group_code=r.food_group_code,
            is_staple=r.is_staple,
            countable=r.countable,
            shelf_life_days=float(r.shelf_life_days) if r.shelf_life_days is not None else None,
            is_active=r.is_active,
            allergen_codes=frozenset(allergens.get(r.id, ())),
            units=dict(units.get(r.id, {})),
        )
        for r in rows
    }


def _recipe_views(session: Session, recipes: list[Recipe]) -> list[RecipeView]:
    ids = [r.id for r in recipes]
    if not ids:
        return []
    lines = list(session.scalars(select(RecipeIngredient).where(RecipeIngredient.recipe_id.in_(ids))))
    makes = {m.recipe_id: m for m in session.scalars(select(RecipeMakeAhead).where(RecipeMakeAhead.recipe_id.in_(ids)))}
    ing = ingredients_by_ids(
        session, [ln.ingredient_id for ln in lines] + [m.item_ingredient_id for m in makes.values()]
    )
    steps: dict[uuid.UUID, list[StepView]] = defaultdict(list)
    for s in session.scalars(select(RecipeStep).where(RecipeStep.recipe_id.in_(ids)).order_by(RecipeStep.step_no)):
        steps[s.recipe_id].append(StepView(s.step_no, s.text_vi, s.kind, s.minutes, s.uses_burner))
    tags: dict[uuid.UUID, set[str]] = defaultdict(set)
    for rid, code in session.execute(
        select(RecipeTag.recipe_id, RecipeTag.tag_code).where(RecipeTag.recipe_id.in_(ids))
    ):
        tags[rid].add(code)
    macros: dict[uuid.UUID, dict[str, float]] = defaultdict(dict)
    for rid, ncode, val in session.execute(
        select(RecipeNutrition.recipe_id, RecipeNutrition.nutrient_code, RecipeNutrition.per_serving).where(
            RecipeNutrition.recipe_id.in_(ids),
            RecipeNutrition.nutrient_code.in_(
                ("energy_kcal", "protein_g", "lipid_g", "glucid_g", "fiber_g", "sodium_mg")
            ),
        )
    ):
        macros[rid][ncode] = float(val)
    by_recipe: dict[uuid.UUID, list[RecipeLine]] = defaultdict(list)
    for ln in sorted(lines, key=lambda x: (x.role != "main", x.role != "side", -float(x.grams))):
        by_recipe[ln.recipe_id].append(RecipeLine(ing[ln.ingredient_id], float(ln.grams), ln.role, ln.is_optional))
    out = []
    for r in recipes:
        m = makes.get(r.id)
        st = tuple(steps.get(r.id, ()))
        nut_map = macros.get(r.id, {})
        out.append(
            RecipeView(
                id=r.id,
                name_vi=r.name_vi,
                slot=r.slot,
                servings=r.servings,
                method_code=r.method_code,
                status=r.status,
                lines=tuple(by_recipe.get(r.id, ())),
                steps=st,
                tag_codes=frozenset(tags.get(r.id, ())),
                kcal_per_serving=nut_map.get("energy_kcal"),
                make_ahead=MakeAheadView(ing[m.item_ingredient_id], m.through_step_no, m.through_step_no >= len(st))
                if m
                else None,
                created_at=r.created_at,
                protein_g=nut_map.get("protein_g"),
                carbs_g=nut_map.get("glucid_g"),
                fat_g=nut_map.get("lipid_g"),
                fiber_g=nut_map.get("fiber_g"),
                sodium_mg=nut_map.get("sodium_mg"),
            )
        )
    return out


_PUBLISHED_CACHE_LOCK = threading.Lock()
_PUBLISHED_CACHE: dict[str, tuple[tuple[Any, ...], tuple[RecipeView, ...]]] = {}


def _cache_db_key(session: Session) -> str:
    bind = session.get_bind()
    engine = getattr(bind, "engine", bind)
    url = engine.url.render_as_string(hide_password=True)
    if url.startswith("sqlite") and (":memory:" in url or url in ("sqlite://", "sqlite+pysqlite://")):
        return f"{url}#{id(engine)}"
    return url


def _catalog_version_key(session: Session) -> tuple[Any, ...]:
    row = session.execute(
        text(
            "SELECT "
            "(SELECT count(*) FROM recipes WHERE status = 'published'), "
            "(SELECT max(updated_at) FROM recipes), "
            "(SELECT max(CAST(id AS TEXT)) FROM recipes WHERE status = 'published'), "
            "(SELECT count(*) FROM ingredients WHERE is_active), "
            "(SELECT max(updated_at) FROM ingredients), "
            "(SELECT count(*) FROM recipe_nutrition), "
            "(SELECT max(computed_at) FROM recipe_nutrition)"
        )
    ).one()
    return tuple(row)


def invalidate_published_recipes_cache(session: Session | None = None) -> None:
    with _PUBLISHED_CACHE_LOCK:
        if session is None:
            _PUBLISHED_CACHE.clear()
        else:
            _PUBLISHED_CACHE.pop(_cache_db_key(session), None)


def _published_recipes_uncached(session: Session, slot: str | None = None) -> list[RecipeView]:
    q = select(Recipe).where(Recipe.status == "published")
    if slot is not None:
        q = q.where(Recipe.slot == slot)
    return _recipe_views(session, list(session.scalars(q.order_by(Recipe.created_at, Recipe.id))))


def published_recipes(session: Session, slot: str | None = None) -> list[RecipeView]:
    if session.new or session.dirty or session.deleted:
        return _published_recipes_uncached(session, slot=slot)
    db_key = _cache_db_key(session)
    ver = _catalog_version_key(session)
    with _PUBLISHED_CACHE_LOCK:
        entry = _PUBLISHED_CACHE.get(db_key)
        if entry is not None and entry[0] == ver:
            cached = entry[1]
            return [v for v in cached if slot is None or v.slot == slot]
    views = tuple(_published_recipes_uncached(session, slot=None))
    with _PUBLISHED_CACHE_LOCK:
        _PUBLISHED_CACHE[db_key] = (ver, views)
    return [v for v in views if slot is None or v.slot == slot]


def recipes_by_ids(session: Session, ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, RecipeView]:
    """Any status: plans and cook sessions keep using the version they were made with (BR-CATALOG-01)."""
    wanted = list(set(ids))
    if not wanted:
        return {}
    return {v.id: v for v in _recipe_views(session, list(session.scalars(select(Recipe).where(Recipe.id.in_(wanted)))))}


def ingredient_nutrition(session: Session, ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, FoodNutrition]:
    """Per 100 g as purchased (EP = 1 − refuse for FCT rows) — for recomputing a dish after a substitution
    (BR-NUT-05) and for the nutrition-vector neighbours of substitute (design v2 §6.3 c)."""
    wanted = list(set(ids))
    if not wanted:
        return {}
    rows = session.execute(
        select(Ingredient.id, Ingredient.comp_source_id, Ingredient.comp_source_code, FoodItem.refuse_pct)
        .join(
            FoodItem,
            (FoodItem.source_id == Ingredient.comp_source_id) & (FoodItem.source_code == Ingredient.comp_source_code),
        )
        .where(Ingredient.id.in_(wanted))
    ).all()
    comp_keys = {(r.comp_source_id, r.comp_source_code) for r in rows}
    vals: dict[tuple[int, str], dict[str, float]] = defaultdict(dict)
    if comp_keys:
        for fn in session.scalars(
            select(FoodNutrient).where(tuple_(FoodNutrient.source_id, FoodNutrient.source_code).in_(list(comp_keys)))
        ):
            vals[(fn.source_id, fn.source_code)][fn.nutrient_code] = float(fn.per_100g)
    out = {i: FoodNutrition(i) for i in wanted}
    for r in rows:
        k = (r.comp_source_id, r.comp_source_code)
        ep = 1 - float(r.refuse_pct or 0) / 100 if r.comp_source_id == importer.SOURCE_ID["fct2007"] else 1.0
        out[r.id] = FoodNutrition(r.id, {n: v * ep for n, v in vals[k].items()})
    return out


def rice_bowl_kcal(session: Session) -> float | None:
    """E_bát = energy of 150 g cooked rice from FCT 1004 gạo tẻ máy (BR-TRAY-03); None before the first import."""
    v = session.scalar(
        select(FoodNutrient.per_100g).where(
            FoodNutrient.source_id == importer.SOURCE_ID["fct2007"],
            FoodNutrient.source_code == RICE_FCT_CODE,
            FoodNutrient.nutrient_code == "energy_kcal",
        )
    )
    return round(float(v) * nut.RICE_BOWL_G / nut.RICE_YIELD / 100, 1) if v is not None else None


def rice_bowl_macros(session: Session) -> dict[str, float]:
    """Per-bowl macros (protein_g, carbs_g, fat_g, fiber_g, energy_kcal) of 150 g cooked rice (FCT 1004)."""
    rows = session.execute(
        select(FoodNutrient.nutrient_code, FoodNutrient.per_100g).where(
            FoodNutrient.source_id == importer.SOURCE_ID["fct2007"],
            FoodNutrient.source_code == RICE_FCT_CODE,
            FoodNutrient.nutrient_code.in_(("energy_kcal", "protein_g", "lipid_g", "glucid_g", "fiber_g")),
        )
    ).all()
    scale = nut.RICE_BOWL_G / nut.RICE_YIELD / 100
    raw = {code: float(val) * scale for code, val in rows}
    if not raw:
        return {}
    return {
        "energy_kcal": round(raw.get("energy_kcal", 0.0), 1),
        "protein_g": raw.get("protein_g", 0.0),
        "carbs_g": raw.get("glucid_g", 0.0),
        "fat_g": raw.get("lipid_g", 0.0),
        "fiber_g": raw.get("fiber_g", 0.0),
    }


def recipe_macros(session: Session, recipe_ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, dict[str, float]]:
    wanted = list(set(recipe_ids))
    if not wanted:
        return {}
    out: dict[uuid.UUID, dict[str, float]] = defaultdict(dict)
    for rid, ncode, val in session.execute(
        select(RecipeNutrition.recipe_id, RecipeNutrition.nutrient_code, RecipeNutrition.per_serving).where(
            RecipeNutrition.recipe_id.in_(wanted),
            RecipeNutrition.nutrient_code.in_(("energy_kcal", "protein_g", "lipid_g", "glucid_g", "fiber_g")),
        )
    ):
        out[rid][ncode] = float(val)
    return dict(out)


_DB_PARAM = text("SELECT app_param(:k)")


def db_param(session: Session, key: str) -> float | None:
    """A database-level parameter from app_params (via app_param()), so a catalog import takes effect without
    restarting the API."""
    v = session.scalar(_DB_PARAM, {"k": key})
    if v is None:
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def kcal_half_width(session: Session) -> float | None:
    """BR-NUT-06 half width h of the calorie range; None = still calibrating (no range shown)."""
    return db_param(session, "kcal_half_width")


# ---------------------------------------------------------------- API: reference (public, ETag)


def _etag(payload: object) -> str:
    raw = json.dumps(jsonable_encoder(payload), sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(raw.encode()).hexdigest()[:20]


def get_reference(session: Session, deps: CatalogDeps) -> ReferenceData:
    excl: dict[str, list[str]] = defaultdict(list)
    for d in session.scalars(select(DietExclusion).order_by(DietExclusion.food_group_code)):
        excl[d.diet_code].append(d.food_group_code)
    body = {
        "allergen_groups": [
            AllergenGroupOut(code=a.code, name_vi=a.name_vi, name_en=a.name_en, basis=a.basis)  # type: ignore[arg-type]
            for a in session.scalars(select(AllergenGroup).order_by(AllergenGroup.code))
        ],
        "diets": [
            DietOut(code=d.code, name_vi=d.name_vi, excluded_food_group_codes=excl.get(d.code, []))
            for d in session.scalars(select(Diet).order_by(Diet.code))
        ],
        "food_groups": [
            CodeName(code=g.code, name_vi=g.name_vi)
            for g in session.scalars(select(FoodGroup).order_by(FoodGroup.code))
        ],
        "cooking_methods": [
            CodeName(code=m.code, name_vi=m.name_vi)
            for m in session.scalars(select(CookingMethod).order_by(CookingMethod.code))
        ],
        "tags": [
            TagOut(code=t.code, kind=t.kind, name_vi=t.name_vi) for t in session.scalars(select(Tag).order_by(Tag.code))
        ],  # type: ignore[arg-type]
        "nutrients": [
            NutrientOut(code=n.code, name_vi=n.name_vi, unit=n.unit)
            for n in session.scalars(select(Nutrient).order_by(Nutrient.code))
        ],
        "qty_levels": [
            QtyLevelOut(food_group_code=q.food_group_code, level=q.level, g_min=float(q.g_min), g_max=float(q.g_max))  # type: ignore[arg-type]
            for q in session.scalars(select(QtyLevel).order_by(QtyLevel.food_group_code, QtyLevel.level))
        ],
        "consent_purposes": [
            ConsentPurposeRef.model_validate(p, from_attributes=True) for p in deps.consent_purposes(session)
        ],
    }
    return ReferenceData(data_version=_etag(body), **body)


# ---------------------------------------------------------------- API: recipes, ingredients, snapshot


def _pantry_match_ratio(v: RecipeView, available_ids: set[uuid.UUID]) -> float:
    if v.make_ahead and v.make_ahead.whole_dish:
        required = [v.make_ahead.item.id]
    else:
        required = [ln.ingredient.id for ln in v.lines if not ln.ingredient.is_staple and not ln.is_optional]
    if not required:
        return 1.0
    return round(sum(1 for iid in required if iid in available_ids) / len(required), 2)


def _summary(v: RecipeView, available_ids: set[uuid.UUID] | None = None) -> RecipeSummary:
    return RecipeSummary(
        id=v.id,
        name_vi=v.name_vi,
        slot=v.slot,  # type: ignore[arg-type]
        servings=v.servings,
        method_code=v.method_code,
        total_minutes=sum(s.minutes for s in v.steps),
        kcal_per_serving=v.kcal_per_serving,
        protein_g=v.protein_g,
        carbs_g=v.carbs_g,
        fat_g=v.fat_g,
        fiber_g=v.fiber_g,
        pantry_match_ratio=_pantry_match_ratio(v, available_ids) if available_ids is not None else None,
        tag_codes=sorted(v.tag_codes),
    )


def recipe_summary(v: RecipeView, available_ids: set[uuid.UUID] | None = None) -> RecipeSummary:
    """The list-card form of a recipe (GET /recipes items), for other modules that rank recipes themselves."""
    return _summary(v, available_ids)


def list_recipes(
    session: Session,
    *,
    q: str | None,
    slot: str | None,
    tag: str | None,
    cursor: str | None,
    limit: int,
    food_group: str | None = None,
    method_code: str | None = None,
    max_minutes: int | None = None,
    max_kcal: float | None = None,
    make_ahead: bool | None = None,
    pantry_match: bool | None = None,
    available_ids: set[uuid.UUID] | None = None,
) -> RecipeSummaryPage:
    after = pagination.decode_created(cursor)
    views = published_recipes(session, slot)
    if tag:
        views = [v for v in views if tag in v.tag_codes]
    if food_group:
        views = [v for v in views if food_group in v.food_group_codes]
    if method_code:
        views = [v for v in views if v.method_code == method_code]
    if max_minutes is not None:
        views = [v for v in views if sum(s.minutes for s in v.steps) <= max_minutes]
    if max_kcal is not None:
        views = [v for v in views if v.kcal_per_serving is not None and v.kcal_per_serving <= max_kcal]
    if make_ahead is not None:
        views = [v for v in views if (v.make_ahead is not None) is make_ahead]
    if q:
        needle = fold(q)
        views = [
            v
            for v in views
            if needle in fold(v.name_vi)
            or any(needle in fold(ln.ingredient.name_vi) for ln in v.lines if not ln.ingredient.is_staple)
        ]
    if pantry_match is not None:
        avail = available_ids or set()
        views = [v for v in views if (_pantry_match_ratio(v, avail) == 1.0) is pantry_match]
    if after is not None:
        views = [v for v in views if (v.created_at, v.id) > after]  # type: ignore[operator]
    page = views[:limit]
    nxt = pagination.encode_created(page[-1].created_at, page[-1].id) if len(views) > limit else None  # type: ignore[arg-type]
    return RecipeSummaryPage(items=[_summary(v, available_ids) for v in page], next_cursor=nxt)


def _recipe_out(
    session: Session, v: RecipeView, r: Recipe, available_ids: set[uuid.UUID] | None = None
) -> RecipeOut:
    sources = session.scalars(select(RecipeSource).where(RecipeSource.recipe_id == v.id).order_by(RecipeSource.url))
    nutrients = list(
        session.scalars(
            select(RecipeNutrition).where(RecipeNutrition.recipe_id == v.id).order_by(RecipeNutrition.nutrient_code)
        )
    )
    return _recipe_out_from(v, r.notes, list(sources), nutrients, available_ids=available_ids)


def _recipe_out_from(
    v: RecipeView,
    notes: str | None,
    sources: list[RecipeSource],
    nutrients: list[RecipeNutrition],
    *,
    available_ids: set[uuid.UUID] | None = None,
) -> RecipeOut:
    m = v.make_ahead
    return RecipeOut(
        **_summary(v, available_ids).model_dump(),
        status=v.status,  # type: ignore[arg-type]
        notes=notes,
        ingredients=[
            RecipeIngredientOut(
                ingredient_id=ln.ingredient.id,
                name_vi=ln.ingredient.name_vi,
                grams=ln.grams,
                role=ln.role,  # type: ignore[arg-type]
                is_optional=ln.is_optional,
                is_staple=ln.ingredient.is_staple,
                allergen_codes=sorted(ln.ingredient.allergen_codes),
            )
            for ln in v.lines
        ],
        steps=[
            RecipeStepOut(
                step_no=s.step_no, text_vi=s.text_vi, kind=s.kind, minutes=s.minutes, uses_burner=s.uses_burner
            )
            for s in v.steps
        ],  # type: ignore[arg-type]
        sources=[RecipeSourceOut(url=s.url, title=s.title, accessed_on=s.accessed_on) for s in sources],
        nutrition=[
            RecipeNutrientOut(nutrient_code=n.nutrient_code, per_serving=float(n.per_serving)) for n in nutrients
        ],
        nutrition_data_version=nutrients[0].data_version if nutrients else None,
        make_ahead=MakeAheadOut(
            item_ingredient_id=m.item.id,
            item_name_vi=m.item.name_vi,
            through_step_no=m.through_step_no,
            whole_dish=m.whole_dish,
        )
        if m
        else None,
    )


def get_recipe(
    session: Session, recipe_id: uuid.UUID, *, available_ids: set[uuid.UUID] | None = None
) -> RecipeOut:
    """Published and retired recipes are readable (old plans show the version they used); drafts are not."""
    r = session.get(Recipe, recipe_id)
    if r is None or r.status == "draft":
        raise ApiError(404, ProblemCode.not_found)
    return _recipe_out(session, _recipe_views(session, [r])[0], r, available_ids=available_ids)


def _ingredient_out(v: IngredientView, units: list[IngredientUnit], synonyms: list[str]) -> IngredientOut:
    return IngredientOut(
        id=v.id,
        name_vi=v.name_vi,
        food_group_code=v.food_group_code,
        is_staple=v.is_staple,
        countable=v.countable,
        shelf_life_days=v.shelf_life_days,
        allergen_codes=sorted(v.allergen_codes),
        units=[
            IngredientUnitOut(unit_code=u.unit_code, grams_per_unit=float(u.grams_per_unit), source=u.source)
            for u in units
        ],
        synonyms=synonyms,
    )


def _ingredients_out(session: Session, rows: list[Ingredient]) -> list[IngredientOut]:
    ids = [r.id for r in rows]
    views = ingredients_by_ids(session, ids)
    units: dict[uuid.UUID, list[IngredientUnit]] = defaultdict(list)
    for u in session.scalars(
        select(IngredientUnit).where(IngredientUnit.ingredient_id.in_(ids)).order_by(IngredientUnit.unit_code)
    ):
        units[u.ingredient_id].append(u)
    syn: dict[uuid.UUID, list[str]] = defaultdict(list)
    for s in session.scalars(
        select(IngredientSynonym)
        .where(IngredientSynonym.ingredient_id.in_(ids))
        .order_by(IngredientSynonym.lang.desc(), IngredientSynonym.synonym)
    ):
        syn[s.ingredient_id].append(s.synonym)
    return [_ingredient_out(views[r.id], units.get(r.id, []), syn.get(r.id, [])) for r in rows]


def list_ingredients(
    session: Session, *, q: str | None, food_group_code: str | None, cursor: str | None, limit: int
) -> IngredientPage:
    """Active ingredients matching the name or a synonym (no diacritics needed).

    Without `q`: keyset by (created_at, id). With `q`: best match first (see `_match_rank`), keyset by
    (rank, created_at, id), so typing "cà chua" offers the plain "cà chua" before "cà chua đóng hộp" and the
    other products that only contain the words.
    """
    query = select(Ingredient).where(Ingredient.is_active).order_by(Ingredient.created_at, Ingredient.id)
    if food_group_code:
        query = query.where(Ingredient.food_group_code == food_group_code)
    if not q:
        after = pagination.decode_created(cursor)
        if after is not None:
            query = query.where(tuple_(Ingredient.created_at, Ingredient.id) > after)
        rows = list(session.scalars(query))
        page = rows[:limit]
        nxt = pagination.encode_created(page[-1].created_at, page[-1].id) if len(rows) > limit else None
        return IngredientPage(items=_ingredients_out(session, page), next_cursor=nxt)

    after_ranked = pagination.decode_ranked(cursor)
    needle = fold(q)
    syn: dict[uuid.UUID, list[str]] = defaultdict(list)
    for iid, s in session.execute(select(IngredientSynonym.ingredient_id, IngredientSynonym.synonym)):
        syn[iid].append(s)
    ranked: list[tuple[tuple[int, datetime, uuid.UUID], Ingredient]] = []
    for r in session.scalars(query):
        rank = _match_rank(needle, [fold(r.name_vi), *(fold(s) for s in syn.get(r.id, []))])
        if rank is None:
            continue
        key = (rank, r.created_at, r.id)
        if after_ranked is not None and key <= after_ranked:
            continue
        ranked.append((key, r))
    ranked.sort(key=lambda kr: kr[0])
    page_ranked = ranked[:limit]
    nxt = pagination.encode_ranked(*page_ranked[-1][0]) if len(ranked) > limit else None
    return IngredientPage(items=_ingredients_out(session, [r for _, r in page_ranked]), next_cursor=nxt)


def _match_rank(needle: str, names: list[str]) -> int | None:
    """How well a folded name or synonym matches: 0 the same, 1 starts with it, 2 a word starts with it,
    3 anywhere inside; None when no name contains it. The best of the names counts."""
    best: int | None = None
    for name in names:
        if name == needle:
            rank = 0
        elif name.startswith(needle):
            rank = 1
        elif f" {needle}" in f" {name}":
            rank = 2
        elif needle in name:
            rank = 3
        else:
            continue
        best = rank if best is None else min(best, rank)
    return best


def snapshot(session: Session) -> CatalogSnapshot:
    """Every published recipe and active ingredient for offline cooking (UC19); data_version = content hash."""
    recipes = list(
        session.scalars(select(Recipe).where(Recipe.status == "published").order_by(Recipe.created_at, Recipe.id))
    )
    views = {v.id: v for v in _recipe_views(session, recipes)}
    ids = [r.id for r in recipes]
    sources: dict[uuid.UUID, list[RecipeSource]] = defaultdict(list)
    for s in session.scalars(select(RecipeSource).where(RecipeSource.recipe_id.in_(ids)).order_by(RecipeSource.url)):
        sources[s.recipe_id].append(s)
    nutrients: dict[uuid.UUID, list[RecipeNutrition]] = defaultdict(list)
    for n in session.scalars(
        select(RecipeNutrition).where(RecipeNutrition.recipe_id.in_(ids)).order_by(RecipeNutrition.nutrient_code)
    ):
        nutrients[n.recipe_id].append(n)
    out_recipes = [
        _recipe_out_from(views[r.id], r.notes, sources.get(r.id, []), nutrients.get(r.id, [])) for r in recipes
    ]
    ingredients = _ingredients_out(
        session,
        list(
            session.scalars(
                select(Ingredient).where(Ingredient.is_active).order_by(Ingredient.created_at, Ingredient.id)
            )
        ),
    )
    version = _etag({"recipes": out_recipes, "ingredients": ingredients})
    return CatalogSnapshot(data_version=version, generated_at=utcnow(), recipes=out_recipes, ingredients=ingredients)


# ---------------------------------------------------------------- import (UC25)


def validate_bundle(root: Path, processed: Path | None = None) -> Bundle:
    return load_bundle(root, processed)


def import_bundle(session: Session, bundle: Bundle, processed: Path) -> importer.ImportReport:
    """Write a checked bundle in the caller's transaction, then re-check BR-ALG-01/BR-DIET-01 on what was written
    (FR-25-15); any violation raises ValueError so the caller rolls everything back."""
    result = nut.compute(bundle, processed)
    report = importer.apply(session, bundle, result, utcnow())
    invalidate_published_recipes_cache(session)
    problems = check_catalog_safety(session, bundle)
    if problems:
        raise ValueError("catalog safety check failed:\n" + "\n".join(problems))
    return report


def check_catalog_safety(session: Session, bundle: Bundle | None = None) -> list[str]:
    """Hard filter vs raw SQL for every published recipe × every allergen group and diet, plus the `vegetarian`
    flags of dish_list.yaml against the diet `chay`."""
    views = _published_recipes_uncached(session)
    allergen_rows = session.execute(
        text(
            "SELECT ri.recipe_id, ia.allergen_code FROM recipe_ingredients ri "
            "JOIN ingredient_allergens ia ON ia.ingredient_id = ri.ingredient_id "
            "UNION SELECT ma.recipe_id, ia.allergen_code FROM recipe_make_ahead ma "
            "JOIN ingredient_allergens ia ON ia.ingredient_id = ma.item_ingredient_id"
        )
    ).all()
    group_rows = session.execute(
        text(
            "SELECT ri.recipe_id, i.food_group_code FROM recipe_ingredients ri "
            "JOIN ingredients i ON i.id = ri.ingredient_id "
            "UNION SELECT ma.recipe_id, i.food_group_code FROM recipe_make_ahead ma "
            "JOIN ingredients i ON i.id = ma.item_ingredient_id"
        )
    ).all()
    has_allergen = {(r, a) for r, a in allergen_rows}
    has_group = {(r, g) for r, g in group_rows}
    problems = []
    for code in session.scalars(select(AllergenGroup.code)):
        for v in views:
            if recipe_allowed(v, {code}, ()) == ((v.id, code) in has_allergen):
                problems.append(f"{v.name_vi}: lọc cứng dị ứng {code} sai")
    for diet in session.scalars(select(Diet.code)):
        excl = excluded_food_groups(session, diet)
        for v in views:
            if recipe_allowed(v, (), excl) == any((v.id, g) in has_group for g in excl):
                problems.append(f"{v.name_vi}: lọc cứng chế độ ăn {diet} sai")
    if bundle is not None and diet_exists(session, "chay"):
        excl = excluded_food_groups(session, "chay")
        names = {r.name_vi: slug for slug, r in bundle.recipes.items()}
        for v in views:
            slug = names.get(v.name_vi)
            if slug and bundle.vegetarian.get(slug) and not recipe_allowed(v, (), excl):
                bad = sorted(ln.ingredient.name_vi for ln in v.lines if ln.ingredient.food_group_code in excl)
                problems.append(f"{v.name_vi}: dish_list ghi chay nhưng có {bad}")
    return problems


# ---------------------------------------------------------------- vision classes (scan, mlops)


def vision_classes(session: Session) -> dict[int, VisionClassView]:
    """Every detector class by id, with its default ingredient (is_default, FR-12-12); None when it has none."""
    rows = session.execute(
        select(
            VisionClass.id,
            VisionClass.code,
            VisionClass.name_vi,
            VisionClass.countable,
            VisionClass.has_freshness_model,
            VisionClassIngredient.ingredient_id,
        ).outerjoin(
            VisionClassIngredient,
            (VisionClassIngredient.vision_class_id == VisionClass.id) & VisionClassIngredient.is_default,
        )
    )
    return {r[0]: VisionClassView(*r) for r in rows}


def vision_class_ids_by_code(session: Session) -> dict[str, int]:
    return {code: vid for vid, code in session.execute(select(VisionClass.id, VisionClass.code))}


def all_recipes_for_export(session: Session) -> list[RecipeExportRef]:
    rows = session.execute(
        select(Recipe.id, Recipe.name_vi, Recipe.slot, Recipe.method_code, Recipe.status).order_by(Recipe.id)
    )
    return [RecipeExportRef(*r) for r in rows]


def all_ingredients_for_export(session: Session) -> list[IngredientExportRef]:
    rows = session.execute(
        select(Ingredient.id, Ingredient.name_vi, Ingredient.food_group_code, Ingredient.is_staple).order_by(
            Ingredient.id
        )
    )
    return [IngredientExportRef(*r) for r in rows]
