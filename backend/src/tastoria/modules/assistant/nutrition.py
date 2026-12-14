"""Nutrition for the kitchen assistant (PLAN-ML v3 §5): "clean calorie" labels of a dish and the user's energy today.

Every number comes from the catalog (recipe_nutrition, per serving) or the journal; the LLM only words them. Labels
use the WHO healthy-diet thresholds (fat ≤ 30 % of energy; sodium < 2 000 mg a day, so ≤ 600 mg in one dish) and the
usual "source of" levels (protein ≥ 20 % of energy, fibre ≥ 5 g).

Privacy: the user's own numbers (daily target, eaten, left) go to the app in a card, never to the external LLM; the
LLM gets words ("bữa này còn vừa", "món vừa bữa"). A dish's nutrition is not personal data and may be sent.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Literal
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from tastoria.core.clock import utcnow
from tastoria.modules.catalog import service as catalog
from tastoria.modules.catalog.schemas import RecipeView
from tastoria.modules.journal import service as journal
from tastoria.modules.profile import service as profile

LABEL_VI = {
    "it_beo": "ít béo",
    "nhieu_dam": "nhiều đạm",
    "nhieu_xo": "nhiều xơ",
    "it_muoi": "ít muối",
    "it_tinh_bot": "ít tinh bột",
}
FAT_SHARE_MAX = 0.30
PROTEIN_SHARE_MIN = 0.20
CARB_SHARE_MAX = 0.40
FIBER_MIN_G = 5.0
SODIUM_MAX_MG = 600.0

FIT_VI = {"vua_bua": "vừa bữa", "hoi_nhieu": "hơi nhiều", "nhieu": "nhiều"}
# A dish with one bowl of rice, against the energy left for this meal.
FIT_OK, FIT_HIGH = 1.10, 1.40
# "Hôm nay đói, ăn nhiều chút cũng được" / "ăn nhẹ thôi" (router `nang_luong`) moves the meal's budget for this turn.
APPETITE = {"binh_thuong": 1.0, "cho_phep_nhieu_hon": 1.3, "nhe_hon": 0.8}

Fit = Literal["vua_bua", "hoi_nhieu", "nhieu"]


def dish_labels(r: RecipeView) -> list[str]:
    """Clean-calorie labels of one serving; none when the catalog has no energy for it."""
    kcal = r.kcal_per_serving
    if not kcal or kcal <= 0:
        return []
    out = []
    if r.fat_g is not None and r.fat_g * 9 / kcal <= FAT_SHARE_MAX:
        out.append("it_beo")
    if r.protein_g is not None and r.protein_g * 4 / kcal >= PROTEIN_SHARE_MIN:
        out.append("nhieu_dam")
    if r.fiber_g is not None and r.fiber_g >= FIBER_MIN_G:
        out.append("nhieu_xo")
    if r.sodium_mg is not None and r.sodium_mg <= SODIUM_MAX_MG:
        out.append("it_muoi")
    if r.carbs_g is not None and r.carbs_g * 4 / kcal <= CARB_SHARE_MAX:
        out.append("it_tinh_bot")
    return out


def dish_numbers(r: RecipeView) -> dict[str, float]:
    """Per serving, rounded, only what the catalog has."""
    raw = {"kcal": r.kcal_per_serving, "dam_g": r.protein_g, "beo_g": r.fat_g, "bot_g": r.carbs_g, "xo_g": r.fiber_g}
    out = {k: round(v) for k, v in raw.items() if v is not None}
    if r.sodium_mg is not None:
        out["natri_mg"] = round(r.sodium_mg)
    return out


@dataclass(frozen=True)
class Energy:
    """The user's energy today, server side only."""

    meal: Literal["trua", "toi"]
    eaten_kcal: float | None  # cooked trays + meal logs of the local day (journal)
    eaten_macros: dict[str, float]
    day_target: int | None  # None without the health consent or without a target
    meal_target: int | None
    meal_budget: float | None  # what one person may still eat this meal, see budget()
    rice_kcal: float

    @property
    def day_left(self) -> float | None:
        if self.day_target is None:
            return None
        return self.day_target - (self.eaten_kcal or 0.0)

    def word(self) -> str | None:
        """For the LLM: how much is left for this meal, in words."""
        if self.meal_budget is None or self.meal_target is None:
            return None
        share = self.meal_budget / self.meal_target
        return "còn nhiều" if share >= 0.9 else "còn vừa" if share >= 0.6 else "còn ít"

    def fit(self, kcal_per_serving: float | None, appetite: str = "binh_thuong") -> Fit | None:
        if self.meal_budget is None or kcal_per_serving is None:
            return None
        budget = self.meal_budget * APPETITE.get(appetite, 1.0)
        ratio = (kcal_per_serving + self.rice_kcal) / max(budget, 1.0)
        return "vua_bua" if ratio <= FIT_OK else "hoi_nhieu" if ratio <= FIT_HIGH else "nhieu"


def budget(meal_target: int, day_left: float | None) -> float:
    """This meal's share, less when the day is already mostly eaten, never below 30 % of the meal (a light meal is
    still a meal; the app never advises eating under the safe floor)."""
    if day_left is None:
        return float(meal_target)
    return float(min(meal_target, max(day_left, 0.3 * meal_target)))


def energy_today(session: Session, user_id: uuid.UUID, now: datetime | None = None) -> Energy:
    c = profile.get_meal_constraints(session, user_id)
    tz = ZoneInfo(c.timezone)
    local = (now or utcnow()).astimezone(tz)
    meal: Literal["trua", "toi"] = "trua" if local.hour < 15 else "toi"
    week = journal.get_week(session, user_id, None)
    day = next((d for d in week.days if d.date == local.date()), None)
    eaten = day.kcal_per_person if day is not None else None
    macros = (
        {
            k: v
            for k, v in (("dam_g", day.protein_g), ("beo_g", day.fat_g), ("bot_g", day.carbs_g), ("xo_g", day.fiber_g))
            if v is not None
        }
        if day is not None
        else {}
    )
    meal_target = c.e_meal_kcal["lunch" if meal == "trua" else "dinner"] if c.e_meal_kcal else None
    day_left = None if c.e_day_kcal is None else c.e_day_kcal - (eaten or 0.0)
    return Energy(
        meal=meal,
        eaten_kcal=eaten,
        eaten_macros=macros,
        day_target=c.e_day_kcal,
        meal_target=meal_target,
        meal_budget=budget(meal_target, day_left) if meal_target is not None else None,
        rice_kcal=catalog.rice_bowl_kcal(session) or 0.0,
    )
