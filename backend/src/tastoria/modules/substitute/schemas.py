"""substitute public types: /shopping-items bodies (openapi ShoppingItem*) and the substitution candidates."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from tastoria.modules.catalog.schemas import IngredientView
from tastoria.modules.pantry.schemas import PantryLotOut

ShopStatus = Literal["open", "bought", "dropped"]


class _Req(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ShoppingItemOut(BaseModel):
    id: uuid.UUID
    ingredient_id: uuid.UUID
    ingredient_name_vi: str
    qty_g: float | None
    note: str | None
    status: ShopStatus
    source_meal_plan_item_id: uuid.UUID | None
    pantry_lot_id: uuid.UUID | None = None
    created_at: datetime
    updated_at: datetime


class ShoppingItemPage(BaseModel):
    items: list[ShoppingItemOut]
    next_cursor: str | None


class ShoppingItemCreate(_Req):
    ingredient_id: uuid.UUID
    qty_g: float | None = Field(default=None, gt=0, le=100_000)
    note: str | None = Field(default=None, max_length=500)
    source_meal_plan_item_id: uuid.UUID | None = None


class ShoppingItemPatch(_Req):
    qty_g: float | None = Field(default=None, gt=0, le=100_000)
    note: str | None = Field(default=None, max_length=500)
    status: ShopStatus | None = None


class ShoppingItemToPantryRequest(_Req):
    qty_g: float | None = Field(default=None, gt=0, le=100_000)
    acquired_at: datetime | None = None


class ShoppingItemToPantryOut(BaseModel):
    shopping_item: ShoppingItemOut
    pantry_lot: PantryLotOut


@dataclass(frozen=True)
class CuratedPair:
    """One row of the curated lookup table, names already resolved (admin: `tastoria catalog substitutes import`)."""

    ingredient_id: uuid.UUID
    substitute_id: uuid.UUID
    context_slot: str | None
    context_method_code: str | None
    ratio: Decimal
    score: float
    source: str

    @property
    def key(self) -> tuple[uuid.UUID, uuid.UUID, str | None, str | None]:
        return (self.ingredient_id, self.substitute_id, self.context_slot, self.context_method_code)


@dataclass(frozen=True)
class Candidate:
    substitute: IngredientView
    ratio: float
    score: float
    origin: str  # lookup (curated table) | embedding (substitution model, not deployed yet)


@dataclass(frozen=True)
class PairView:
    """One lookup-table pair as the quick-cook ranking reads it (meal.quick): ids and context, no source text."""

    ingredient_id: uuid.UUID
    substitute_id: uuid.UUID
    context_slot: str | None
    context_method_code: str | None
    score: float
