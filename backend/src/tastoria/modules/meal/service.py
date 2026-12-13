"""meal public interface (M11): hard filter, taste ranking, tray composition, swap, substitutions (UC15–UC17), and the
plan view cooking uses (UC19–UC21).

Order of work for POST /meal-plans (AD02, SD03):
  constraints (profile) → usable lots and urgency (pantry) → published recipes (catalog) → hard filter with the
  allergens of the user and of the co-eaters and the diet's excluded food groups (BR-ALG-01, BR-DIET-01) → ŝ and the
  per-slot percentile ŝ' (ranker) → composer (top-K, pooled stock, pins, makespan bound) → exact CP-SAT makespan of
  the best trays (schedule.py, the same solver cooking uses) → persist + `served` interactions with consent.
No feasible tray: a 2-dish tray for n ≥ 2 (BR-TRAY-06), then 422 `pin_unsatisfiable` (pins are the cause) or
`no_feasible_tray` with the missing ingredients of the 3 best trays without the stock constraint.

meal may not import cooking (cooking depends on meal): whether a plan has a live cook session comes from a check
installed by tastoria.app (MealDeps.has_live_cook_session).
"""

from __future__ import annotations

import logging
import threading
import uuid
from collections import defaultdict
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from fastapi import Request
from sqlalchemy import delete, select, text, tuple_
from sqlalchemy.orm import Session

from tastoria.core import pagination
from tastoria.core.auth import AuthUser
from tastoria.core.clock import utcnow
from tastoria.core.errors import ApiError, ProblemCode
from tastoria.modules.catalog import service as catalog
from tastoria.modules.catalog.schemas import IngredientView, RecipeView
from tastoria.modules.events import service as events
from tastoria.modules.events.schemas import Event
from tastoria.modules.meal import composer as cmp
from tastoria.modules.meal import quick
from tastoria.modules.meal import schedule as sch
from tastoria.modules.meal.models import (
    MealPlan,
    MealPlanCoeaterAllergen,
    MealPlanItem,
    MealPlanItemSubstitution,
    MealPlanPin,
)
from tastoria.modules.meal.ranker import BaselineRanker, RankContext, Ranker, load_ranker, percentiles
from tastoria.modules.meal.schemas import (
    CookedDishInfo,
    CookedMealDetail,
    CookPlan,
    MealPlanCreate,
    MealPlanItemOut,
    MealPlanOut,
    MealPlanSummary,
    MealPlanSummaryPage,
    MissingIngredientOut,
    PlanDish,
    QuickCookItem,
    QuickCookPage,
    QuickIngredient,
    QuickSubstitution,
    SubstituteCandidateOut,
    SubstituteListOut,
    SubstitutionCreate,
    SubstitutionOut,
)
from tastoria.modules.mlops import service as mlops
from tastoria.modules.mlops.schemas import MlopsError
from tastoria.modules.pantry import service as pantry
from tastoria.modules.pantry.schemas import LotView, Need
from tastoria.modules.profile import service as profile
from tastoria.modules.substitute import service as substitute

log = logging.getLogger("tastoria.meal")

STRUCTURE_3 = (("man", "rau", "canh"),)
STRUCTURE_2 = (("man", "rau"), ("man", "canh"))
MEAL_END = {"lunch": time(15, 0), "dinner": None}  # FR-15-39: 15:00 / 24:00 local time of the creation day
STIR_FRY = catalog.STIR_FRY_METHOD
VERIFY_MAX = 30  # trays whose exact schedule is tried before giving up on time

_RANKER_CACHE: dict[uuid.UUID, Ranker] = {}
_RANKER_LOCK = threading.Lock()


@dataclass(frozen=True)
class MealDeps:
    ranker: Ranker | None = None
    has_live_cook_session: Callable[[Session, uuid.UUID], bool] = lambda s, plan_id: False
    params: cmp.Params = field(default_factory=cmp.Params)
    storage_dir: Path | None = None
    quick_model: quick.Model | None = None


def load_composer_params(path: str | None = None) -> cmp.Params:
    return cmp.load_params(Path(path) if path else None)


def load_quick_model(path: str | None = None) -> quick.Model | None:
    """Quick-cook ranking model (ML module A); None when the serving file is absent."""
    return quick.load_model(Path(path) if path else None)


def meal_deps(request: Request) -> MealDeps:
    return request.app.state.meal


# ---------------------------------------------------------------- needs (BR-TRAY-02)


@dataclass(frozen=True)
class _Sub:
    substitute: IngredientView
    grams: float  # for the plan's persons


def line_need(grams: float, ing: IngredientView, persons: int, servings: int) -> float:
    return pantry.round_up_to_unit(grams * persons / servings, ing.rounding_unit_g)


def _needs(recipe: RecipeView, persons: int, subs: dict[uuid.UUID, _Sub] | None = None) -> tuple[dict, dict, float]:
    """(stock-checked needs, consumption needs, made-ahead item grams) for `persons`.

    Stock check (BR-TRAY-04) skips staples and optional lines; consumption (UC20) covers every line, pantry only
    deducts what has lots. A whole make-ahead dish needs its item instead of the raw lines (data/kb/make_ahead.yaml)."""
    subs = subs or {}
    stock: dict[uuid.UUID, float] = defaultdict(float)
    use: dict[uuid.UUID, float] = defaultdict(float)
    ma = recipe.make_ahead
    if ma is not None and ma.whole_dish:
        raw = sum(
            line_need(ln.grams, ln.ingredient, persons, recipe.servings)
            for ln in recipe.lines
            if not ln.ingredient.is_staple and not ln.is_optional
        )
        use[ma.item.id] = raw
        return {}, dict(use), raw
    for ln in recipe.lines:
        sub = subs.get(ln.ingredient.id)
        ing, g = (
            (sub.substitute, sub.grams)
            if sub
            else (ln.ingredient, line_need(ln.grams, ln.ingredient, persons, recipe.servings))
        )
        use[ing.id] += g
        if not ing.is_staple and not ln.is_optional:
            stock[ing.id] += g
    return dict(stock), dict(use), 0.0


def _sched_dish(recipe: RecipeView) -> sch.Dish:
    steps = tuple(sch.Step(s.step_no, s.minutes, s.kind == "active", s.uses_burner) for s in recipe.cook_steps)
    return sch.Dish(recipe.id, steps, recipe.method_code == STIR_FRY)


def _option(
    recipe: RecipeView,
    s_prime: float,
    persons: int,
    subs: dict[uuid.UUID, _Sub] | None = None,
    kcal_pp: float | None = None,
) -> cmp.Option:
    stock, _, item_g = _needs(recipe, persons, subs)
    item = recipe.make_ahead.item.id if recipe.make_ahead and recipe.make_ahead.whole_dish else None
    kcal = kcal_pp if kcal_pp is not None else recipe.kcal_per_serving
    return cmp.Option(recipe, s_prime, stock, item, kcal, _sched_dish(recipe), item_g)


# ---------------------------------------------------------------- planning context


@dataclass
class _Plan:
    user_id: uuid.UUID
    meal: str
    persons: int
    max_minutes: int
    banned: frozenset[str]
    excluded_groups: frozenset[str]
    e_target: float | None
    burners: int
    tz: str
    consented: bool
    lots: list[LotView]
    rice_kcal: float | None
    favorites: list[uuid.UUID]
    avoided_methods: frozenset[str] = frozenset()  # diet / "hạn chế đồ chiên rán" (PLAN-ML v3 §2.2)

    def allows(self, r: RecipeView) -> bool:
        return catalog.recipe_allowed(r, self.banned, self.excluded_groups) and catalog.method_allowed(
            r, self.avoided_methods
        )


def _context(
    session: Session, user_id: uuid.UUID, meal: str, persons: int | None, max_minutes: int, coeaters: Iterable[str]
) -> _Plan:
    c = profile.get_meal_constraints(session, user_id)
    return _Plan(
        user_id=user_id,
        meal=meal,
        persons=persons or c.default_persons,
        max_minutes=max_minutes,
        banned=frozenset(c.allergen_codes) | frozenset(coeaters),
        excluded_groups=catalog.excluded_food_groups(session, c.diet_code),
        e_target=float(c.e_meal_kcal[meal]) if c.e_meal_kcal else None,
        burners=c.burners,
        tz=c.timezone,
        consented=events.personalization_allowed(session, user_id),
        lots=pantry.lot_views(session, user_id),
        rice_kcal=catalog.rice_bowl_kcal(session),
        favorites=list(c.favorite_recipe_ids),
        avoided_methods=catalog.avoided_methods(c.diet_code, c.avoid_fried),
    )


def _resolve_ranker(session: Session, deps: MealDeps) -> Ranker:
    if deps.ranker is not None:
        return deps.ranker
    if deps.storage_dir is None:
        return BaselineRanker()
    v = mlops.active_version(session, "ranker")
    if v is None:
        return BaselineRanker()
    with _RANKER_LOCK:
        cached = _RANKER_CACHE.get(v.id)
        if cached is not None:
            return cached
        try:
            path = mlops.artifact_path(deps.storage_dir, v, verify=True)
            ranker = load_ranker(path, version_id=v.id, serving=v.metrics.get("serving"))
        except (MlopsError, OSError, KeyError, ValueError) as exc:
            log.error("failed to load deployed ranker %s: %s; falling back to baseline", v.version, exc)
            return BaselineRanker()
        _RANKER_CACHE[v.id] = ranker
        return ranker


def _scores(
    session: Session, deps: MealDeps, ctx: _Plan, recipes: Sequence[RecipeView]
) -> tuple[dict[uuid.UUID, float], uuid.UUID | None]:
    """ŝ' per slot (design v2 §6.1): the ranker's scores turned into the user's percentile within each slot."""
    favs = list(catalog.recipes_by_ids(session, ctx.favorites).values())
    rank_ctx = RankContext(
        user_id=ctx.user_id,
        favorites=favs,
        popularity=events.popularity(session),
        personal=events.personal_signals(session, ctx.user_id) if ctx.consented else None,  # FR-15-17
    )
    ranker = _resolve_ranker(session, deps)
    raw = ranker.score(rank_ctx, recipes)
    out: dict[uuid.UUID, float] = {}
    for slot in ("man", "rau", "canh"):
        out.update(percentiles({r.id: raw[r.id] for r in recipes if r.slot == slot}))
    return out, ranker.version_id


def _lots(ctx: _Plan) -> list[cmp.Lot]:
    return [cmp.Lot(x.id, x.ingredient_id, x.g_min, x.urgency, x.rewarded) for x in ctx.lots if x.available]


def _problem(ctx: _Plan, deps: MealDeps, options: dict[str, list[cmp.Option]], pins: Sequence[LotView]) -> cmp.Problem:
    pin_lots = [cmp.Lot(x.id, x.ingredient_id, x.g_min if x.available else 0.0, x.urgency, x.rewarded) for x in pins]
    return cmp.Problem(
        options, _lots(ctx), pin_lots, ctx.burners, ctx.max_minutes, ctx.e_target, ctx.rice_kcal, deps.params
    )


def _verify(trays: list[cmp.Tray], burners: int, max_minutes: int) -> tuple[cmp.Tray | None, cmp.Tray | None]:
    """First tray (by objective) whose exact CP-SAT makespan fits (BR-TRAY-05), and the next one for the reason line."""
    for i, t in enumerate(trays[:VERIFY_MAX]):
        s = sch.solve([d.sched for d in t.dishes], burners)
        if s.makespan <= max_minutes:
            return t, next(iter(trays[i + 1 :]), None)
    return None, None


# ---------------------------------------------------------------- reason line (design v2 §6.2)


def _reason(session: Session, ctx: _Plan, best: cmp.Tray, second: cmp.Tray | None, two_dish: bool) -> str:
    def parts(t: cmp.Tray) -> dict[str, float]:
        return {
            "urgency": t.urgency,
            "taste": t.taste,
            "kcal": 1 - min(1.0, t.kcal_dev) if ctx.e_target else 0.0,
            "diversity": 1 - t.diversity,
        }

    mine = parts(best)
    if second is not None:
        theirs = parts(second)
        key = max(mine, key=lambda k: (mine[k] - theirs[k], mine[k]))
    else:
        key = max(mine, key=lambda k: mine[k])
    prefix = "Mâm 2 món vì thiếu nguyên liệu. " if two_dish else ""
    if key == "urgency" and best.urgency > 0:
        lots = {x.id: x for x in ctx.lots}
        used = sorted(
            (lots[i] for i in best.used_lots if i in lots and lots[i].rewarded), key=lambda x: -(x.urgency or 0)
        )[:2]
        names = catalog.ingredients_by_ids(session, [x.ingredient_id for x in used])
        listed = ", ".join(dict.fromkeys(names[x.ingredient_id].name_vi for x in used))
        return f"{prefix}Dùng kịp đồ sắp hỏng: {listed}."
    if key == "kcal" and ctx.e_target:
        return f"{prefix}Sát mục tiêu năng lượng của bữa (khoảng {round(ctx.e_target)} kcal mỗi người)."
    if key == "diversity" and best.diversity == 0 and len(best.dishes) > 1:
        return f"{prefix}Các món khác cách nấu và khác nguyên liệu chính."
    top = max(best.dishes, key=lambda d: d.s_prime)
    return f"{prefix}Hợp gu của bạn: {top.recipe.name_vi}."


# ---------------------------------------------------------------- plan lifecycle (FR-15-37 … FR-15-41)


def meal_end(meal_: str, created_at: datetime, tz: str) -> datetime:
    """End of the meal a plan is for: the first lunch end (15:00) or dinner end (24:00) local time after it was made.
    A lunch plan made at 16:00 is for tomorrow's lunch, not an already expired one."""
    z = ZoneInfo(tz)
    day = created_at.astimezone(z).date()
    end = MEAL_END[meal_]
    local = datetime.combine(day, end, z) if end else datetime.combine(day + timedelta(days=1), time(0, 0), z)
    return local if local > created_at else local + timedelta(days=1)


def _meal_end(plan: MealPlan, tz: str) -> datetime:
    return meal_end(plan.meal, plan.created_at, tz)


def _live_cook_plan_ids(session: Session, deps: MealDeps, plan_ids: Sequence[uuid.UUID]) -> set[uuid.UUID]:
    ids = list(dict.fromkeys(plan_ids))
    if not ids:
        return set()
    fn = deps.has_live_cook_session
    if getattr(fn, "__module__", None) == "tastoria.modules.cooking.service":
        return set(
            session.execute(
                text(
                    "SELECT DISTINCT meal_plan_id FROM cook_sessions "
                    "WHERE meal_plan_id = ANY(:ids) AND status = 'in_progress'"
                ),
                {"ids": ids},
            ).scalars()
        )
    return {pid for pid in ids if fn(session, pid)}


def _lock_user_sweep(session: Session, user_id: uuid.UUID) -> None:
    session.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": f"meal_sweep:{user_id}"})


def _effective_statuses(
    session: Session, deps: MealDeps, plans: Sequence[MealPlan], tz: str, now: datetime
) -> dict[uuid.UUID, str]:
    """Compute effective plan status without mutating DB or taking row locks (for read paths)."""
    past_accepted = [
        p.id for p in plans if p.status == "accepted" and now >= _meal_end(p, tz)
    ]
    live = _live_cook_plan_ids(session, deps, past_accepted)
    out: dict[uuid.UUID, str] = {}
    for p in plans:
        if p.status in ("proposed", "accepted") and now >= _meal_end(p, tz):
            if p.status == "proposed":
                out[p.id] = "expired"
            else:
                out[p.id] = "accepted" if p.id in live else "abandoned"
        else:
            out[p.id] = p.status
    return out


def _settle(session: Session, deps: MealDeps, plans: Iterable[MealPlan], tz: str) -> None:
    """Past the meal's end a proposed plan is expired and an accepted one without a live cook session is abandoned."""
    plan_list = list(plans)
    now = utcnow()
    eff = _effective_statuses(session, deps, plan_list, tz, now)
    changed = False
    for p in plan_list:
        nxt = eff[p.id]
        if nxt != p.status:
            p.status, p.updated_at = nxt, now
            changed = True
    if changed:
        session.flush()


def _sweep(session: Session, deps: MealDeps, user_id: uuid.UUID, tz: str) -> None:
    _lock_user_sweep(session, user_id)
    rows = list(
        session.scalars(
            select(MealPlan)
            .where(MealPlan.user_id == user_id, MealPlan.status.in_(("proposed", "accepted")))
            .order_by(MealPlan.id)
            .with_for_update()
        )
    )
    _settle(session, deps, rows, tz)


def _supersede(session: Session, deps: MealDeps, user_id: uuid.UUID, meal: str, tz: str, keep: uuid.UUID) -> None:
    """A new plan for the same meal (same day's lunch or dinner) replaces the open one (FR-15-37, FR-15-38)."""
    _lock_user_sweep(session, user_id)
    now = utcnow()
    target = meal_end(meal, now, tz)
    rows = list(
        session.scalars(
            select(MealPlan)
            .where(
                MealPlan.user_id == user_id,
                MealPlan.meal == meal,
                MealPlan.id != keep,
                MealPlan.status.in_(("proposed", "accepted")),
            )
            .order_by(MealPlan.id)
            .with_for_update()
        )
    )
    candidates = [p for p in rows if _meal_end(p, tz) == target]
    live = _live_cook_plan_ids(session, deps, [p.id for p in candidates if p.status == "accepted"])
    for p in candidates:
        if p.status == "proposed":
            p.status, p.updated_at = "expired", now
        elif p.id not in live:
            p.status, p.updated_at = "abandoned", now
    session.flush()


def _owned_plan(session: Session, user_id: uuid.UUID, plan_id: uuid.UUID, *, lock: bool = False) -> MealPlan:
    q = select(MealPlan).where(MealPlan.id == plan_id, MealPlan.user_id == user_id)
    plan = session.scalars(q.with_for_update() if lock else q).one_or_none()
    if plan is None:
        raise ApiError(404, ProblemCode.not_found)  # BOLA: someone else's plan looks missing
    return plan


def _tz(session: Session, user_id: uuid.UUID) -> str:
    return profile.get_settings_tz(session, user_id)


# ---------------------------------------------------------------- output


def _items(session: Session, plan_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, list[MealPlanItem]]:
    out: dict[uuid.UUID, list[MealPlanItem]] = defaultdict(list)
    for it in session.scalars(
        select(MealPlanItem)
        .where(MealPlanItem.meal_plan_id.in_(list(plan_ids)))
        .order_by(MealPlanItem.created_at, MealPlanItem.id)
    ):
        out[it.meal_plan_id].append(it)
    return out


def _subs_of(session: Session, item_ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, list[MealPlanItemSubstitution]]:
    out: dict[uuid.UUID, list[MealPlanItemSubstitution]] = defaultdict(list)
    if item_ids:
        for s in session.scalars(
            select(MealPlanItemSubstitution).where(MealPlanItemSubstitution.item_id.in_(list(item_ids)))
        ):
            out[s.item_id].append(s)
    return out


def _item_out(it: MealPlanItem, name: str, subs: list[MealPlanItemSubstitution]) -> MealPlanItemOut:
    return MealPlanItemOut(
        id=it.id,
        slot=it.slot,
        recipe_id=it.recipe_id,
        recipe_name_vi=name,
        status=it.status,  # type: ignore[arg-type]
        replaced_item_id=it.replaced_item_id,
        swap_reason=it.swap_reason,  # type: ignore[arg-type]
        rank_score=float(it.rank_score),
        servings_scale=float(it.servings_scale),
        kcal_per_person=float(it.kcal_per_person) if it.kcal_per_person is not None else None,
        substitutions=[
            SubstitutionOut(
                original_ingredient_id=s.original_ingredient_id,
                substitute_ingredient_id=s.substitute_ingredient_id,
                grams=float(s.grams),
                origin=s.origin,
                created_at=s.created_at,
            )
            for s in subs
        ],  # type: ignore[arg-type]
        created_at=it.created_at,
    )


def _num(v: Decimal | None) -> float | None:
    return float(v) if v is not None else None


def plan_out(session: Session, plan: MealPlan, *, status_override: str | None = None) -> MealPlanOut:
    items = _items(session, [plan.id]).get(plan.id, [])
    subs = _subs_of(session, [i.id for i in items])
    names = {r.id: r.name_vi for r in catalog.recipes_by_ids(session, [i.recipe_id for i in items]).values()}
    coeaters = sorted(
        session.scalars(
            select(MealPlanCoeaterAllergen.allergen_code).where(MealPlanCoeaterAllergen.meal_plan_id == plan.id)
        )
    )
    pins = list(session.scalars(select(MealPlanPin.lot_id).where(MealPlanPin.meal_plan_id == plan.id)))
    return MealPlanOut(
        id=plan.id,
        meal=plan.meal,
        persons=plan.persons,
        max_minutes=plan.max_minutes,
        status=status_override or plan.status,  # type: ignore[arg-type]
        e_target_kcal=_num(plan.e_target_kcal),
        kcal_low=_num(plan.kcal_low),
        kcal_high=_num(plan.kcal_high),
        rice_bowls_per_person=_num(plan.rice_bowls_per_person),
        reason_vi=plan.reason_vi,
        ranker_version_id=plan.ranker_version_id,
        params_version=plan.params_version,
        coeater_allergen_codes=coeaters,
        pinned_lot_ids=pins,
        items=[_item_out(i, names.get(i.recipe_id, ""), subs.get(i.id, [])) for i in items],
        created_at=plan.created_at,
        updated_at=plan.updated_at,
    )


# ---------------------------------------------------------------- UC15: create


@dataclass(frozen=True)
class Created:
    """A new plan (201) or the infeasible answer (422), which the router stores under the Idempotency-Key too (SD03)."""

    plan: MealPlanOut | None = None
    error: ApiError | None = None


def _infeasible(session: Session, ctx: _Plan, problem: cmp.Problem, structures, code: ProblemCode) -> ApiError:  # noqa: ANN001
    if code == ProblemCode.pin_unsatisfiable:
        unmet = cmp.unmet_pins(problem, structures)
        return ApiError(
            422,
            code,
            "Không mâm nào dùng được ít nhất 50% lô ghim; thử bỏ ghim.",
            extra={"unmet_pinned_lot_ids": [str(i) for i in unmet], "shortfalls": []},
        )
    ignoring = cmp.compose(problem, structures, use_stock=False, use_pins=False, expand=False)[:3]
    names = {
        k: v.name_vi
        for k, v in catalog.ingredients_by_ids(
            session, {i for t in ignoring for i, _, _ in cmp.shortfall(problem, t)}
        ).items()
    }
    shortfalls = [
        {
            "rank": n,
            "recipe_ids": [str(r) for r in t.recipe_ids],
            "missing": [
                {
                    "ingredient_id": str(i),
                    "name_vi": names.get(i, ""),
                    "need_g": round(g, 1),
                    "available_g_min": round(a, 1),
                }
                for i, g, a in cmp.shortfall(problem, t)
            ],
        }
        for n, t in enumerate(ignoring, 1)
    ]
    detail = "Không có mâm khả thi với đồ đang có" + ("" if ignoring else " trong thời gian đã chọn") + "."
    return ApiError(422, code, detail, extra={"shortfalls": shortfalls, "unmet_pinned_lot_ids": []})


def create_plan(session: Session, deps: MealDeps, user: AuthUser, body: MealPlanCreate) -> Created:
    if len(set(body.pinned_lot_ids)) != len(body.pinned_lot_ids) or len(set(body.coeater_allergen_codes)) != len(
        body.coeater_allergen_codes
    ):
        raise ApiError(
            422,
            ProblemCode.validation_error,
            errors=[{"pointer": "/pinned_lot_ids", "code": "unique_items", "message": "Phần tử lặp."}],
        )
    unknown = catalog.unknown_allergen_codes(session, body.coeater_allergen_codes)
    if unknown:
        raise ApiError(422, ProblemCode.unknown_code, extra={"unknown": unknown})  # FR-15-03
    pins = pantry.owned_lots(session, user.id, body.pinned_lot_ids)
    bad = [str(i) for i in body.pinned_lot_ids if i not in pins or pins[i].status != "in_stock"]
    if bad:  # FR-15-02
        raise ApiError(
            422,
            ProblemCode.validation_error,
            extra={"lot_ids": bad},
            errors=[
                {
                    "pointer": "/pinned_lot_ids",
                    "code": "lot_not_usable",
                    "message": "Lô không có hoặc không còn trong kho.",
                }
            ],
        )
    ctx = _context(session, user.id, body.meal, body.persons, body.max_minutes, body.coeater_allergen_codes)

    allowed = [r for r in catalog.published_recipes(session) if ctx.allows(r)]
    s_prime, ranker_vid = _scores(session, deps, ctx, allowed)
    options: dict[str, list[cmp.Option]] = defaultdict(list)
    for r in allowed:
        options[r.slot].append(_option(r, s_prime[r.id], ctx.persons))
    pin_views = [pins[i] for i in body.pinned_lot_ids]
    problem = _problem(ctx, deps, options, pin_views)
    structures = STRUCTURE_3 if ctx.persons >= 2 else STRUCTURE_2
    best, second = _verify(cmp.compose(problem, structures), ctx.burners, ctx.max_minutes)
    two_dish = False
    if best is None and ctx.persons >= 2:  # BR-TRAY-06: a 2-dish tray before giving up
        best, second = _verify(cmp.compose(problem, STRUCTURE_2), ctx.burners, ctx.max_minutes)
        two_dish = best is not None
    if best is None:
        every = (*structures, *(STRUCTURE_2 if ctx.persons >= 2 else ()))
        no_pins = cmp.compose(problem, every, use_pins=False) if pin_views else []
        code = ProblemCode.pin_unsatisfiable if no_pins else ProblemCode.no_feasible_tray
        return Created(error=_infeasible(session, ctx, problem, every, code))

    now = utcnow()
    plan = MealPlan(
        id=uuid.uuid4(),
        user_id=user.id,
        meal=ctx.meal,
        persons=ctx.persons,
        max_minutes=ctx.max_minutes,
        status="proposed",
        e_target_kcal=Decimal(str(round(ctx.e_target, 1))) if ctx.e_target else None,
        kcal_low=None,
        kcal_high=None,
        rice_bowls_per_person=Decimal(str(best.bowls)) if best.bowls is not None else None,
        reason_vi=_reason(session, ctx, best, second, two_dish),
        ranker_version_id=ranker_vid,
        params_version=deps.params.version,
        created_at=now,
        updated_at=now,
    )
    session.add(plan)
    session.flush()
    _set_kcal_range(session, plan, _dishes_kcal(best))
    session.add_all(
        MealPlanCoeaterAllergen(meal_plan_id=plan.id, allergen_code=c) for c in sorted(set(body.coeater_allergen_codes))
    )
    session.add_all(MealPlanPin(meal_plan_id=plan.id, lot_id=i) for i in body.pinned_lot_ids)
    items = []
    for d in sorted(best.dishes, key=lambda d: ("man", "rau", "canh").index(d.slot)):
        it = MealPlanItem(
            id=uuid.uuid4(),
            meal_plan_id=plan.id,
            slot=d.slot,
            recipe_id=d.recipe.id,
            status="active",
            rank_score=d.s_prime,
            servings_scale=Decimal(str(round(ctx.persons / d.recipe.servings, 4))),
            kcal_per_person=Decimal(str(round(d.kcal_pp, 1))) if d.kcal_pp is not None else None,
            created_at=now,
        )
        items.append(it)
    session.add_all(items)
    session.flush()
    _sweep(session, deps, user.id, ctx.tz)
    _supersede(session, deps, user.id, ctx.meal, ctx.tz, keep=plan.id)
    events.record(
        session,
        user.id,
        [
            Event(
                "served",
                it.recipe_id,
                now,
                plan.id,
                it.id,
                position=n,
                ranker_version_id=plan.ranker_version_id,
                propensity=1.0,
            )
            for n, it in enumerate(items)
        ],
        consented=ctx.consented,
    )  # FR-15-26
    return Created(plan=plan_out(session, plan))


def _set_kcal_range(session: Session, plan: MealPlan, dishes_kcal: float | None) -> None:
    """FR-15-22: [E(m)·(1 − h), E(m)·(1 + h)] with E(m) = Σ kcal_per_person of the active dishes and h the calibrated
    half width (BR-NUT-06); NULL while h is not calibrated ("đang hiệu chỉnh")."""
    h = catalog.kcal_half_width(session)
    if h is None or dishes_kcal is None:
        plan.kcal_low = plan.kcal_high = None
    else:
        plan.kcal_low = Decimal(str(round(dishes_kcal * (1 - h), 1)))
        plan.kcal_high = Decimal(str(round(dishes_kcal * (1 + h), 1)))


def kcal_half_width(session: Session) -> float | None:
    return catalog.kcal_half_width(session)


def _dishes_kcal(tray: cmp.Tray) -> float | None:
    k = [d.kcal_pp for d in tray.dishes]
    return sum(x for x in k if x is not None) if any(x is not None for x in k) else None


# ---------------------------------------------------------------- UC15: read, accept


def get_plan(session: Session, deps: MealDeps, user: AuthUser, plan_id: uuid.UUID) -> MealPlanOut:
    plan = _owned_plan(session, user.id, plan_id)
    eff = _effective_statuses(session, deps, [plan], _tz(session, user.id), utcnow())[plan.id]
    return plan_out(session, plan, status_override=eff)


def latest_plan(session: Session, deps: MealDeps, user: AuthUser, meal: str | None) -> MealPlanOut:
    tz = _tz(session, user.id)
    z = ZoneInfo(tz)
    now = utcnow()
    start = datetime.combine(now.astimezone(z).date(), time(0, 0), z)
    q = select(MealPlan).where(
        MealPlan.user_id == user.id, MealPlan.status.in_(("proposed", "accepted")), MealPlan.created_at >= start
    )
    if meal:
        q = q.where(MealPlan.meal == meal)
    candidates = list(session.scalars(q.order_by(MealPlan.created_at.desc(), MealPlan.id.desc())))
    eff = _effective_statuses(session, deps, candidates, tz, now)
    plan = next((p for p in candidates if eff[p.id] in ("proposed", "accepted")), None)
    if plan is None:
        raise ApiError(404, ProblemCode.not_found)
    return plan_out(session, plan, status_override=eff[plan.id])


def list_plans(
    session: Session,
    deps: MealDeps,
    user: AuthUser,
    *,
    statuses: list[str],
    date_from: date | None,
    date_to: date | None,
    cursor: str | None,
    limit: int,
) -> MealPlanSummaryPage:
    tz = _tz(session, user.id)
    z = ZoneInfo(tz)
    now = utcnow()
    q = select(MealPlan).where(MealPlan.user_id == user.id)
    if statuses:
        db_statuses = set(statuses)
        if "expired" in db_statuses:
            db_statuses.add("proposed")
        if "abandoned" in db_statuses:
            db_statuses.add("accepted")
        q = q.where(MealPlan.status.in_(db_statuses))
    if date_from:
        q = q.where(MealPlan.created_at >= datetime.combine(date_from, time(0, 0), z))
    if date_to:
        q = q.where(MealPlan.created_at < datetime.combine(date_to + timedelta(days=1), time(0, 0), z))
    after = pagination.decode_created(cursor)
    wanted_set = set(statuses)
    matched: list[tuple[MealPlan, str]] = []
    chunk_size = max(limit + 1, 50) if statuses else (limit + 1)
    while len(matched) < limit + 1:
        chunk_q = q
        if after is not None:
            chunk_q = chunk_q.where(tuple_(MealPlan.created_at, MealPlan.id) < after)
        rows = list(session.scalars(chunk_q.order_by(MealPlan.created_at.desc(), MealPlan.id.desc()).limit(chunk_size)))
        if not rows:
            break
        eff = _effective_statuses(session, deps, rows, tz, now)
        for p in rows:
            st = eff[p.id]
            if not wanted_set or st in wanted_set:
                matched.append((p, st))
                if len(matched) >= limit + 1:
                    break
        if len(rows) < chunk_size:
            break
        after = (rows[-1].created_at, rows[-1].id)
    page = matched[:limit]
    items = _items(session, [p.id for p, _ in page])
    names = {
        r.id: r.name_vi
        for r in catalog.recipes_by_ids(session, [i.recipe_id for v in items.values() for i in v]).values()
    }
    out = [
        MealPlanSummary(
            id=p.id,
            meal=p.meal,
            persons=p.persons,
            status=st,  # type: ignore[arg-type]
            recipe_names_vi=[names[i.recipe_id] for i in items.get(p.id, []) if i.status == "active"],
            created_at=p.created_at,
        )
        for p, st in page
    ]
    nxt = pagination.encode_created(page[-1][0].created_at, page[-1][0].id) if len(matched) > limit else None
    return MealPlanSummaryPage(items=out, next_cursor=nxt)


def accept_plan(session: Session, deps: MealDeps, user: AuthUser, plan_id: uuid.UUID) -> MealPlanOut:
    plan = _owned_plan(session, user.id, plan_id, lock=True)
    _settle(session, deps, [plan], _tz(session, user.id))
    if plan.status == "proposed":
        plan.status, plan.updated_at = "accepted", utcnow()
    elif plan.status != "accepted":  # FR-15-32 / FR-15-33
        raise ApiError(409, ProblemCode.conflict_state, extra={"plan_status": plan.status})
    session.flush()
    return plan_out(session, plan)


# ---------------------------------------------------------------- UC16: swap


def _open_item(
    session: Session,
    deps: MealDeps,
    user: AuthUser,
    plan_id: uuid.UUID,
    item_id: uuid.UUID,
    *,
    allow_cooking: bool = False,
    lock: bool = True,
) -> tuple[MealPlan, MealPlanItem]:
    plan = _owned_plan(session, user.id, plan_id, lock=lock)
    item_q = select(MealPlanItem).where(MealPlanItem.id == item_id, MealPlanItem.meal_plan_id == plan.id)
    item = session.scalars(item_q.with_for_update() if lock else item_q).one_or_none()
    if item is None:
        raise ApiError(404, ProblemCode.not_found)
    tz = _tz(session, user.id)
    if lock:
        _settle(session, deps, [plan], tz)
        status = plan.status
    else:
        status = _effective_statuses(session, deps, [plan], tz, utcnow())[plan.id]
    if status not in ("proposed", "accepted") or item.status != "active":
        raise ApiError(409, ProblemCode.conflict_state, extra={"plan_status": status, "item_status": item.status})
    if not allow_cooking and status == "accepted" and deps.has_live_cook_session(session, plan.id):
        raise ApiError(409, ProblemCode.conflict_state, "Đang nấu mâm này.")
    return plan, item


def _plan_subs(session: Session, items: Sequence[MealPlanItem]) -> dict[uuid.UUID, dict[uuid.UUID, _Sub]]:
    rows = _subs_of(session, [i.id for i in items])
    views = catalog.ingredients_by_ids(session, [s.substitute_ingredient_id for v in rows.values() for s in v])
    return {
        it: {s.original_ingredient_id: _Sub(views[s.substitute_ingredient_id], float(s.grams)) for s in v}
        for it, v in rows.items()
    }


def _plan_ctx(session: Session, plan: MealPlan) -> _Plan:
    coeaters = list(
        session.scalars(
            select(MealPlanCoeaterAllergen.allergen_code).where(MealPlanCoeaterAllergen.meal_plan_id == plan.id)
        )
    )
    ctx = _context(session, plan.user_id, plan.meal, plan.persons, plan.max_minutes, coeaters)
    ctx.e_target = float(plan.e_target_kcal) if plan.e_target_kcal is not None else None  # the snapshot of creation
    return ctx


def swap_item(
    session: Session, deps: MealDeps, user: AuthUser, plan_id: uuid.UUID, item_id: uuid.UUID, reason: str
) -> MealPlanOut:
    # Run read-only checks & CP-SAT composition without holding FOR UPDATE row locks across solver execution.
    plan, item = _open_item(session, deps, user, plan_id, item_id, lock=False)
    ctx = _plan_ctx(session, plan)
    all_items = _items(session, [plan.id])[plan.id]
    active = [i for i in all_items if i.status == "active"]
    active_ids_before = [i.id for i in active]
    excluded = {i.recipe_id for i in all_items if i.status == "swapped_out"} | {item.recipe_id}  # BR-SWAP-01
    recipes = catalog.recipes_by_ids(session, [i.recipe_id for i in active])
    allowed = [r for r in catalog.published_recipes(session) if ctx.allows(r)]
    s_prime, _ = _scores(session, deps, ctx, allowed)
    subs = _plan_subs(session, active)
    fixed = [
        _option(
            recipes[i.recipe_id],
            float(i.rank_score),
            plan.persons,
            subs.get(i.id),
            float(i.kcal_per_person) if i.kcal_per_person is not None else None,
        )
        for i in active
        if i.id != item.id
    ]
    cands = [_option(r, s_prime[r.id], plan.persons) for r in allowed if r.slot == item.slot and r.id not in excluded]
    pins = list(
        pantry.owned_lots(
            session, user.id, session.scalars(select(MealPlanPin.lot_id).where(MealPlanPin.meal_plan_id == plan.id))
        ).values()
    )
    problem = _problem(ctx, deps, {item.slot: cands}, pins)
    structure = (tuple(i.slot for i in active),)
    best, second = _verify(cmp.compose(problem, structure, fixed=fixed), ctx.burners, plan.max_minutes)
    if best is None:  # FR-16-14
        raise ApiError(
            422,
            ProblemCode.no_alternative,
            "Không còn món khác phù hợp với đồ đang có.",
            extra={"shortfalls": [], "unmet_pinned_lot_ids": []},
        )
    new_opt = next(d for d in best.dishes if d.slot == item.slot and d.recipe.id not in {f.recipe.id for f in fixed})
    # Acquire row locks only for the state transition and re-verify active set before mutating.
    plan, item = _open_item(session, deps, user, plan_id, item_id, lock=True)
    current_all = _items(session, [plan.id])[plan.id]
    current_active = [i for i in current_all if i.status == "active"]
    if [i.id for i in current_active] != active_ids_before:
        raise ApiError(409, ProblemCode.conflict_state, "Mâm vừa thay đổi, vui lòng thử lại.")
    active = current_active
    now = utcnow()
    item.status, item.swap_reason = "swapped_out", reason
    session.flush()
    new = MealPlanItem(
        id=uuid.uuid4(),
        meal_plan_id=plan.id,
        slot=item.slot,
        recipe_id=new_opt.recipe.id,
        status="active",
        replaced_item_id=item.id,
        rank_score=new_opt.s_prime,
        servings_scale=Decimal(str(round(plan.persons / new_opt.recipe.servings, 4))),
        kcal_per_person=Decimal(str(round(new_opt.kcal_pp, 1))) if new_opt.kcal_pp is not None else None,
        created_at=now,
    )
    session.add(new)
    session.flush()
    plan.rice_bowls_per_person = Decimal(str(best.bowls)) if best.bowls is not None else None
    _set_kcal_range(session, plan, _dishes_kcal(best))
    plan.reason_vi = _reason(session, ctx, best, second, two_dish=len(active) == 2 and plan.persons >= 2)
    plan.updated_at = now
    position = [i.id for i in active].index(item.id)
    events.record(
        session,
        user.id,
        [  # FR-16-12, FR-16-13: no `disliked`; khong_hop_gu is the negative signal
            Event("swapped", item.recipe_id, now, plan.id, item.id, swap_reason=reason),
            Event(
                "served",
                new.recipe_id,
                now,
                plan.id,
                new.id,
                position=position,
                ranker_version_id=plan.ranker_version_id,
                propensity=1.0,
            ),
        ],
        consented=ctx.consented,
    )
    session.flush()
    return plan_out(session, plan)


# ---------------------------------------------------------------- UC17: substitutes


def _availability(lots: Iterable[LotView]) -> dict[uuid.UUID, tuple[float, float]]:
    out: dict[uuid.UUID, list[float]] = defaultdict(lambda: [0.0, 0.0])
    for x in lots:
        if x.available:
            out[x.ingredient_id][0] += x.g_min
            out[x.ingredient_id][1] += x.g_max
    return {k: (v[0], v[1]) for k, v in out.items()}


def list_substitutes(
    session: Session,
    deps: MealDeps,
    user: AuthUser,
    plan_id: uuid.UUID,
    item_id: uuid.UUID,
    ingredient_id: uuid.UUID | None,
) -> SubstituteListOut:
    plan, item = _open_item(session, deps, user, plan_id, item_id, allow_cooking=True, lock=False)
    ctx = _plan_ctx(session, plan)
    active = [i for i in _items(session, [plan.id])[plan.id] if i.status == "active"]
    recipes = catalog.recipes_by_ids(session, [i.recipe_id for i in active])
    subs = _plan_subs(session, active)
    totals: dict[uuid.UUID, float] = defaultdict(float)
    for i in active:
        for k, g in _needs(recipes[i.recipe_id], plan.persons, subs.get(i.id))[0].items():
            totals[k] += g
    avail = _availability(ctx.lots)
    recipe = recipes[item.recipe_id]
    mine = {ln.ingredient.id: ln for ln in recipe.lines}
    if ingredient_id is not None and ingredient_id not in mine:
        raise ApiError(
            422,
            ProblemCode.validation_error,
            errors=[
                {
                    "pointer": "#/query/ingredient_id",
                    "code": "not_in_recipe",
                    "message": "Nguyên liệu không có trong món.",
                }
            ],
        )
    wanted: list[tuple[IngredientView, float, float]] = []  # (ingredient, need, available)
    item_subs = subs.get(item.id, {})
    for iid, ln in mine.items():
        if iid in item_subs:
            continue  # already replaced
        need = line_need(ln.grams, ln.ingredient, plan.persons, recipe.servings)
        have = avail.get(iid, (0.0, 0.0))[0]
        if ingredient_id is not None:
            if iid == ingredient_id:
                wanted.append((ln.ingredient, need, have))
        elif not ln.ingredient.is_staple and not ln.is_optional and totals.get(iid, 0.0) > have + cmp.EPS:
            wanted.append((ln.ingredient, need, have))  # FR-17-01: missing after sharing with the other dishes
    out = []
    for ing, need, have in wanted:
        cands = substitute.candidates(
            session,
            ing.id,
            slot=recipe.slot,
            method=recipe.method_code,
            allergens=ctx.banned,
            excluded_groups=ctx.excluded_groups,
        )
        out.append(
            MissingIngredientOut(
                original_ingredient_id=ing.id,
                name_vi=ing.name_vi,
                need_g=round(need, 1),
                available_g_min=round(have, 1),
                candidates=[
                    SubstituteCandidateOut(
                        substitute_ingredient_id=c.substitute.id,
                        name_vi=c.substitute.name_vi,
                        ratio=c.ratio,
                        grams=round(pantry.round_up_to_unit(need * c.ratio, c.substitute.rounding_unit_g), 1),
                        score=c.score,
                        origin=c.origin,
                        in_pantry=avail.get(c.substitute.id, (0.0, 0.0))[0] > 0,  # type: ignore[arg-type]
                        available_g_min=round(avail.get(c.substitute.id, (0.0, 0.0))[0], 1),
                        available_g_max=round(avail.get(c.substitute.id, (0.0, 0.0))[1], 1),
                    )
                    for c in cands
                ],
            )
        )
    return SubstituteListOut(items=out)


def _item_kcal(
    session: Session, recipe: RecipeView, persons: int, rows: Sequence[MealPlanItemSubstitution]
) -> float | None:
    """BR-NUT-05 after substitutions: the dish's kcal per serving, minus each original, plus its substitute."""
    if recipe.kcal_per_serving is None:
        return None
    lines = {ln.ingredient.id: ln for ln in recipe.lines}
    nut = catalog.ingredient_nutrition(
        session, [r.original_ingredient_id for r in rows] + [r.substitute_ingredient_id for r in rows]
    )
    kcal = recipe.kcal_per_serving
    for r in rows:
        ln = lines.get(r.original_ingredient_id)
        if ln is None or ln.is_optional:
            continue
        e_orig = nut[r.original_ingredient_id].per_100g_purchased.get("energy_kcal", 0.0)
        e_sub = nut[r.substitute_ingredient_id].per_100g_purchased.get("energy_kcal", 0.0)
        kcal += (float(r.grams) / persons * e_sub - ln.grams / recipe.servings * e_orig) / 100
    return max(0.0, kcal)


def apply_substitution(
    session: Session, deps: MealDeps, user: AuthUser, plan_id: uuid.UUID, item_id: uuid.UUID, body: SubstitutionCreate
) -> MealPlanItemOut:
    plan, item = _open_item(session, deps, user, plan_id, item_id, allow_cooking=True)
    ctx = _plan_ctx(session, plan)
    recipe = catalog.recipes_by_ids(session, [item.recipe_id])[item.recipe_id]
    lines = {ln.ingredient.id: ln for ln in recipe.lines}
    orig = lines.get(body.original_ingredient_id)

    def bad(code: str, msg: str) -> ApiError:
        return ApiError(
            422,
            ProblemCode.validation_error,
            errors=[{"pointer": "/substitute_ingredient_id", "code": code, "message": msg}],
        )

    if orig is None:
        raise ApiError(
            422,
            ProblemCode.validation_error,
            errors=[
                {
                    "pointer": "/original_ingredient_id",
                    "code": "not_in_recipe",
                    "message": "Nguyên liệu không có trong món.",
                }
            ],
        )
    sub = catalog.ingredients_by_ids(session, [body.substitute_ingredient_id]).get(body.substitute_ingredient_id)
    if sub is None or not sub.is_active:
        raise bad("inactive", "Nguyên liệu thay không dùng được.")
    if sub.id == orig.ingredient.id:
        raise bad("same_ingredient", "Đồ thay trùng nguyên liệu gốc.")
    if sub.food_group_code != orig.ingredient.food_group_code:
        raise bad("other_food_group", "Đồ thay phải cùng nhóm thực phẩm (FR-17-05).")
    if sub.allergen_codes & ctx.banned:
        raise bad("allergen", f"Thuộc nhóm dị ứng: {', '.join(sorted(sub.allergen_codes & ctx.banned))} (BR-ALG-01).")
    if sub.food_group_code in ctx.excluded_groups:
        raise bad("diet", "Trái chế độ ăn (BR-DIET-01).")
    ratio = substitute.pair_ratio(session, orig.ingredient.id, sub.id, slot=recipe.slot, method=recipe.method_code)
    need = line_need(orig.grams, orig.ingredient, plan.persons, recipe.servings)
    grams = pantry.round_up_to_unit(need * ratio, sub.rounding_unit_g)
    now = utcnow()
    grams_d = Decimal(str(round(grams, 1)))
    cur = session.get(MealPlanItemSubstitution, (item.id, orig.ingredient.id))
    if cur is None or (cur.substitute_ingredient_id, cur.grams, cur.origin) != (sub.id, grams_d, body.origin):
        if cur is not None:  # choosing again replaces the row of (item, original) (FR-17-11)
            session.execute(
                delete(MealPlanItemSubstitution).where(
                    MealPlanItemSubstitution.item_id == item.id,
                    MealPlanItemSubstitution.original_ingredient_id == orig.ingredient.id,
                )
            )
            session.expunge(cur)
        session.add(
            MealPlanItemSubstitution(
                item_id=item.id,
                original_ingredient_id=orig.ingredient.id,
                substitute_ingredient_id=sub.id,
                grams=grams_d,
                origin=body.origin,
                created_at=now,
            )
        )
    session.flush()
    rows = _subs_of(session, [item.id]).get(item.id, [])
    kcal = _item_kcal(session, recipe, plan.persons, rows)
    item.kcal_per_person = Decimal(str(round(kcal, 1))) if kcal is not None else None
    _refresh_energy(session, plan)
    session.flush()
    return _item_out(item, recipe.name_vi, rows)


def _refresh_energy(session: Session, plan: MealPlan) -> None:
    active = [i for i in _items(session, [plan.id])[plan.id] if i.status == "active"]
    dish = sum(float(i.kcal_per_person or 0) for i in active)
    rice = catalog.rice_bowl_kcal(session)
    if plan.e_target_kcal is not None and rice:
        bowls = min(3.0, max(0.5, cmp.round_half((float(plan.e_target_kcal) - dish) / rice)))
        plan.rice_bowls_per_person = Decimal(str(bowls))
    _set_kcal_range(session, plan, dish)
    plan.updated_at = utcnow()


# ---------------------------------------------------------------- for substitute, cooking, journal


def plan_owned(session: Session, user_id: uuid.UUID, plan_id: uuid.UUID) -> bool:
    return session.scalar(select(MealPlan.id).where(MealPlan.id == plan_id, MealPlan.user_id == user_id)) is not None


def plan_ids_of(session: Session, user_id: uuid.UUID) -> list[uuid.UUID]:
    return list(session.scalars(select(MealPlan.id).where(MealPlan.user_id == user_id)))


def item_owned(session: Session, user_id: uuid.UUID, item_id: uuid.UUID) -> bool:
    return (
        session.scalar(
            select(MealPlanItem.id)
            .join(MealPlan, MealPlan.id == MealPlanItem.meal_plan_id)
            .where(MealPlanItem.id == item_id, MealPlan.user_id == user_id)
        )
        is not None
    )


def plan_for_cooking(
    session: Session, deps: MealDeps, user_id: uuid.UUID, plan_id: uuid.UUID, *, lock: bool = True
) -> CookPlan:
    plan = _owned_plan(session, user_id, plan_id, lock=lock)
    tz = _tz(session, user_id)
    if lock:
        _settle(session, deps, [plan], tz)
        status = plan.status
    else:
        status = _effective_statuses(session, deps, [plan], tz, utcnow())[plan.id]
    active = [i for i in _items(session, [plan.id])[plan.id] if i.status == "active"]
    recipes = catalog.recipes_by_ids(session, [i.recipe_id for i in active])
    pins = tuple(session.scalars(select(MealPlanPin.lot_id).where(MealPlanPin.meal_plan_id == plan.id)))
    return CookPlan(
        plan.id,
        plan.user_id,
        status,
        plan.persons,
        plan.max_minutes,
        profile.get_meal_constraints(session, user_id).burners,
        tuple(PlanDish(i.id, recipes[i.recipe_id], float(i.servings_scale)) for i in active),
        pins,
    )


def schedule_plan(plan: CookPlan, burners: int) -> tuple[sch.Schedule, list[PlanDish]]:
    dishes = list(plan.dishes)
    return sch.solve([_sched_dish(d.recipe) for d in dishes], burners), dishes


def consumption(session: Session, plan: CookPlan) -> list[Need]:
    """What cooking the plan uses (FR-20-05): every line for the plan's persons, substitutions applied."""
    items = session.scalars(select(MealPlanItem).where(MealPlanItem.id.in_([d.item_id for d in plan.dishes])))
    subs = _plan_subs(session, list(items))
    total: dict[uuid.UUID, float] = defaultdict(float)
    checked: set[uuid.UUID] = set()
    for d in plan.dishes:
        stock, use, _ = _needs(d.recipe, plan.persons, subs.get(d.item_id))
        checked |= set(stock) | (
            {d.recipe.make_ahead.item.id} if d.recipe.make_ahead and d.recipe.make_ahead.whole_dish else set()
        )
        for k, g in use.items():
            total[k] += g
    return [Need(k, g, report_short=k in checked) for k, g in total.items()]


def set_cooked(session: Session, plan_id: uuid.UUID, cooked: bool) -> None:
    """accepted → cooked when a session completes (FR-20-01); back to accepted on undo (FR-21-07), unless the plan
    has moved on (expired / abandoned stay, UC21 5a)."""
    plan = session.get(MealPlan, plan_id, with_for_update=True)
    assert plan is not None
    if cooked and plan.status in ("proposed", "accepted"):
        plan.status, plan.updated_at = "cooked", utcnow()
    elif not cooked and plan.status == "cooked":
        plan.status, plan.updated_at = "accepted", utcnow()
    session.flush()


def plan_status(session: Session, plan_id: uuid.UUID) -> str | None:
    return session.scalar(select(MealPlan.status).where(MealPlan.id == plan_id))


def rice_bowl_kcal(session: Session) -> float | None:
    return catalog.rice_bowl_kcal(session)


def cooked_meal_details(session: Session, plan_ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, CookedMealDetail]:
    wanted = list(dict.fromkeys(plan_ids))
    if not wanted:
        return {}
    plans = {p.id: p for p in session.scalars(select(MealPlan).where(MealPlan.id.in_(wanted)))}
    items_by_plan = _items(session, wanted)
    active_items = [it for lst in items_by_plan.values() for it in lst if it.status == "active"]
    recipe_ids = {it.recipe_id for it in active_items}
    recipes = catalog.recipes_by_ids(session, recipe_ids)
    rec_macros = catalog.recipe_macros(session, recipe_ids)
    subs = _subs_of(session, [it.id for it in active_items])
    sub_ing_ids = [
        s.original_ingredient_id for rows in subs.values() for s in rows
    ] + [
        s.substitute_ingredient_id for rows in subs.values() for s in rows
    ]
    ing_nut = catalog.ingredient_nutrition(session, sub_ing_ids) if sub_ing_ids else {}
    rice = catalog.rice_bowl_macros(session)

    out: dict[uuid.UUID, CookedMealDetail] = {}
    for pid, plan in plans.items():
        active = [it for it in items_by_plan.get(pid, []) if it.status == "active"]
        dishes: list[CookedDishInfo] = []
        dish_kcal_sum = 0.0
        has_dish_kcal = False
        protein = 0.0
        carbs = 0.0
        fat = 0.0
        fiber = 0.0
        for it in active:
            rec = recipes.get(it.recipe_id)
            rm = rec_macros.get(it.recipe_id, {})
            dk = float(it.kcal_per_person) if it.kcal_per_person is not None else rm.get("energy_kcal")
            if dk is not None:
                dish_kcal_sum += dk
                has_dish_kcal = True
            dp = rm.get("protein_g", 0.0)
            dc = rm.get("glucid_g", 0.0)
            df = rm.get("lipid_g", 0.0)
            dfib = rm.get("fiber_g", 0.0)
            item_subs = subs.get(it.id, [])
            if item_subs and rec is not None:
                lines = {ln.ingredient.id: ln for ln in rec.lines}
                for s in item_subs:
                    ln = lines.get(s.original_ingredient_id)
                    if ln is None or ln.is_optional:
                        continue
                    orig_nut = ing_nut[s.original_ingredient_id].per_100g_purchased
                    sub_nut = ing_nut[s.substitute_ingredient_id].per_100g_purchased
                    sf = float(s.grams) / plan.persons
                    of = ln.grams / rec.servings
                    dp += (sf * sub_nut.get("protein_g", 0.0) - of * orig_nut.get("protein_g", 0.0)) / 100
                    dc += (sf * sub_nut.get("glucid_g", 0.0) - of * orig_nut.get("glucid_g", 0.0)) / 100
                    df += (sf * sub_nut.get("lipid_g", 0.0) - of * orig_nut.get("lipid_g", 0.0)) / 100
                    dfib += (sf * sub_nut.get("fiber_g", 0.0) - of * orig_nut.get("fiber_g", 0.0)) / 100
            protein += max(0.0, dp)
            carbs += max(0.0, dc)
            fat += max(0.0, df)
            fiber += max(0.0, dfib)
            dishes.append(
                CookedDishInfo(
                    recipe_id=it.recipe_id,
                    name_vi=rec.name_vi if rec else "",
                    slot=it.slot,  # type: ignore[arg-type]
                    kcal_per_person=round(dk, 1) if dk is not None else None,
                )
            )
        bowls = float(plan.rice_bowls_per_person) if plan.rice_bowls_per_person is not None else None
        total_kcal: float | None = dish_kcal_sum if has_dish_kcal else None
        if bowls is not None and rice:
            if total_kcal is not None:
                total_kcal += bowls * rice["energy_kcal"]
            protein += bowls * rice["protein_g"]
            carbs += bowls * rice["carbs_g"]
            fat += bowls * rice["fat_g"]
            fiber += bowls * rice["fiber_g"]
        out[pid] = CookedMealDetail(
            meal_plan_id=pid,
            meal=plan.meal,  # type: ignore[arg-type]
            persons=plan.persons,
            rice_bowls_per_person=bowls,
            kcal_per_person=round(total_kcal, 1) if total_kcal is not None else None,
            protein_g=round(protein, 1),
            carbs_g=round(carbs, 1),
            fat_g=round(fat, 1),
            fiber_g=round(fiber, 1),
            dishes=tuple(dishes),
        )
    return out


class MealSubjectData:
    name = "meal"

    def export(self, session: Session, user_id: uuid.UUID) -> dict[str, list[dict[str, Any]]]:
        plans = list(session.scalars(select(MealPlan).where(MealPlan.user_id == user_id).order_by(MealPlan.created_at)))
        items = _items(session, [p.id for p in plans])
        return {
            "meal_plans": [
                {
                    "id": str(p.id),
                    "meal": p.meal,
                    "persons": p.persons,
                    "status": p.status,
                    "e_target_kcal": _num(p.e_target_kcal),
                    "reason_vi": p.reason_vi,
                    "created_at": p.created_at.isoformat(),
                }
                for p in plans
            ],
            "meal_plan_items": [
                {
                    "id": str(i.id),
                    "meal_plan_id": str(i.meal_plan_id),
                    "slot": i.slot,
                    "recipe_id": str(i.recipe_id),
                    "status": i.status,
                    "swap_reason": i.swap_reason,
                }
                for p in plans
                for i in items.get(p.id, [])
            ],
        }

    def erase_purpose(self, session: Session, user_id: uuid.UUID, purpose: str) -> None:
        return None

    def erase_files(self, user_id: uuid.UUID) -> None:
        return None


# ---------------------------------------------------------------- quick cook (Nấu nhanh 1–2 món, ML module A)


def _quick_ing(ln: Any) -> QuickIngredient:
    return QuickIngredient(ingredient_id=ln.ingredient.id, name_vi=ln.ingredient.name_vi, role=ln.role)


# Nấu nhanh shows dishes the pantry covers at least this much (IDF-weighted share, substitutes by their score);
# fully covered dishes always show. Below it a dish is more shopping than cooking.
QUICK_MIN_COVERED = 0.5


@dataclass(frozen=True)
class ExtraLimits:
    """What the user said in the kitchen assistant's chat, for that conversation only (PLAN-ML v3 §4.3, `khai_bao`):
    limits added to the profile's ("tôi dị ứng lạc", "không ăn đồ chiên") and food just bought but not yet in the
    pantry ("mẹ vừa mua bắp cải"), counted as available."""

    allergens: frozenset[str] = frozenset()
    methods: frozenset[str] = frozenset()
    ingredient_ids: frozenset[uuid.UUID] = frozenset()
    also_have: frozenset[uuid.UUID] = frozenset()


@dataclass(frozen=True)
class Limits:
    """Everything that keeps a dish off the user's table: profile allergens and diet (BR-ALG-01, BR-DIET-01), cooking
    methods the diet or the user avoids, and the chat's ExtraLimits."""

    banned: frozenset[str]
    excluded_groups: frozenset[str]
    methods: frozenset[str]
    ingredient_ids: frozenset[uuid.UUID]

    def ingredient_ok(self, ing: IngredientView) -> bool:
        return catalog.ingredient_allowed(ing, self.banned, self.excluded_groups) and ing.id not in self.ingredient_ids

    def why_not(self, r: RecipeView) -> str | None:
        """None when the user may eat it, else "cach_nau" (an avoided cooking method, said first: "fried" is the
        plainer reason) or "nguyen_lieu" (allergen, diet group or an ingredient said in chat). Never which allergen:
        the reason goes to the external LLM."""
        if not catalog.method_allowed(r, self.methods):
            return "cach_nau"
        if not catalog.recipe_allowed(r, self.banned, self.excluded_groups) or any(
            ln.ingredient.id in self.ingredient_ids for ln in r.lines
        ):
            return "nguyen_lieu"
        return None


def user_limits(session: Session, user_id: uuid.UUID, extra: ExtraLimits | None = None) -> Limits:
    c = profile.get_meal_constraints(session, user_id)
    x = extra or ExtraLimits()
    return Limits(
        banned=frozenset(c.allergen_codes) | x.allergens,
        excluded_groups=catalog.excluded_food_groups(session, c.diet_code),
        methods=catalog.avoided_methods(c.diet_code, c.avoid_fried) | x.methods,
        ingredient_ids=x.ingredient_ids,
    )


@dataclass(frozen=True)
class _QuickContext:
    recipes: list[RecipeView]  # published and allowed for the user (BR-ALG-01, BR-DIET-01)
    idf: dict[str, float]
    unseen: float
    available: set[uuid.UUID]
    match: Callable[[RecipeView], quick.Match]


def _quick_context(
    session: Session, deps: MealDeps, user: AuthUser, extra: ExtraLimits | None = None
) -> _QuickContext:
    lim = user_limits(session, user.id, extra)
    published = catalog.published_recipes(session)
    model = deps.quick_model
    idf, unseen = (dict(model.idf), model.idf_unseen) if model is not None else quick.idf_from_recipes(published)
    available = pantry.available_ingredient_ids(session, user.id) | (extra.also_have if extra else frozenset())
    pairs = substitute.lookup_pairs(session)
    subs = catalog.ingredients_by_ids(session, {p.substitute_id for ps in pairs.values() for p in ps})

    def match(v: RecipeView) -> quick.Match:
        return quick.match(
            v, available, pairs, subs.get, lim.ingredient_ok, substitute.context_rank, idf, unseen, model
        )

    recipes = [v for v in published if lim.why_not(v) is None]
    return _QuickContext(recipes, idf, unseen, available, match)


def _quick_item(ctx: _QuickContext, m: quick.Match) -> QuickCookItem:
    return QuickCookItem(
        recipe=catalog.recipe_summary(m.recipe, ctx.available),
        score=round(m.score, 6),
        covered_share=round(m.covered_share, 4),
        fully_covered=m.fully_covered,
        have=[_quick_ing(ln) for ln in m.have],
        substituted=[
            QuickSubstitution(
                original=_quick_ing(s.line),
                substitute_id=s.substitute.id,
                substitute_name_vi=s.substitute.name_vi,
                score=round(s.score, 4),
            )
            for s in m.substituted
        ],
        missing=[_quick_ing(ln) for ln in quick.missing_in_order(m, ctx.idf, ctx.unseen)],
    )


def quick_cook(
    session: Session,
    deps: MealDeps,
    user: AuthUser,
    *,
    slot: str | None,
    max_minutes: int | None,
    only_enough: bool,
    offset: int,
    limit: int,
    min_covered: float = QUICK_MIN_COVERED,
    tags: Iterable[str] = (),
    main_groups: Iterable[str] = (),
    extra: ExtraLimits | None = None,
    recipe_ids: Iterable[uuid.UUID] | None = None,
) -> QuickCookPage:
    """Every published recipe the user may eat (BR-ALG-01, BR-DIET-01), ranked by how well the pantry covers it.

    `tags`: the dish has every one (vị/kết cấu/dịp, e.g. chua, dam_da). `main_groups`: one of its main ingredients
    is in one of these food groups (e.g. thit, gia_cam) — used by the kitchen assistant, with `extra` (limits said in
    the chat) and `recipe_ids` (rank only these, e.g. dishes with the ingredient the user asked for).
    """
    ctx = _quick_context(session, deps, user, extra)
    want_tags, want_groups = frozenset(tags), frozenset(main_groups)
    only = None if recipe_ids is None else frozenset(recipe_ids)
    recipes = [
        v
        for v in ctx.recipes
        if (only is None or v.id in only)
        and (slot is None or v.slot == slot)
        and (max_minutes is None or sum(st.minutes for st in v.steps) <= max_minutes)
        and want_tags <= v.tag_codes
        and (
            not want_groups
            or any(
                ln.role == "main" and not ln.ingredient.is_staple and ln.ingredient.food_group_code in want_groups
                for ln in v.lines
            )
        )
    ]
    ranked = quick.rank_matches(ctx.match(v) for v in recipes)
    if only_enough:
        ranked = [m for m in ranked if m.fully_covered]
    else:
        ranked = [m for m in ranked if m.fully_covered or m.covered_share >= min_covered]
    items = [_quick_item(ctx, m) for m in ranked[offset : offset + limit]]
    nxt = offset + limit if offset + limit < len(ranked) else None
    model = deps.quick_model
    version = model.version if model else None
    return QuickCookPage(items=items, total=len(ranked), next_offset=nxt, model_version=version)


def quick_match_recipes(
    session: Session,
    deps: MealDeps,
    user: AuthUser,
    recipe_ids: Iterable[uuid.UUID],
    extra: ExtraLimits | None = None,
) -> dict[uuid.UUID, QuickCookItem]:
    """Have / substituted / missing for given recipes, the user may eat only (for the kitchen assistant)."""
    wanted = set(recipe_ids)
    ctx = _quick_context(session, deps, user, extra)
    return {v.id: _quick_item(ctx, ctx.match(v)) for v in ctx.recipes if v.id in wanted}


def allowed_recipes(session: Session, user: AuthUser, extra: ExtraLimits | None = None) -> list[RecipeView]:
    """Published recipes the user may eat (BR-ALG-01, BR-DIET-01, avoided cooking methods, limits said in chat)."""
    lim = user_limits(session, user.id, extra)
    return [v for v in catalog.published_recipes(session) if lim.why_not(v) is None]
