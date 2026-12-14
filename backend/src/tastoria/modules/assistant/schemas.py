"""Request/response bodies of /assistant (ML module B)."""

from __future__ import annotations

import uuid
from typing import Literal

from pydantic import BaseModel, Field

MAX_TURNS = 40
MAX_CHARS = 4000
MAX_MEMORY = 24_000


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=MAX_CHARS)


class AssistantMessageIn(BaseModel):
    """The conversation so far (kept on the device), the last turn being the user's new message."""

    messages: list[ChatTurn] = Field(min_length=1, max_length=MAX_TURNS)
    # The user agreed, in the app, that the conversation and fridge contents go to the external LLM provider.
    share_with_external_ai: bool = False
    # What the assistant remembers of this chat (dishes looked up, limits said), signed by the server; the app sends
    # back the `memory` of the previous reply. Missing or altered: the assistant starts afresh.
    memory: str | None = Field(default=None, max_length=MAX_MEMORY)


class AssistantToolUse(BaseModel):
    name: str
    summary_vi: str


class AssistantRecipe(BaseModel):
    """A catalog dish the reply talks about: the app shows it as a button to the recipe page."""

    id: uuid.UUID
    name_vi: str
    covered_share: float | None = None
    fully_covered: bool | None = None


class AssistantNutrition(BaseModel):
    """The user's own energy today, shown by the app under the reply; never sent to the external LLM."""

    bua: Literal["trua", "toi"]
    da_an_kcal: int
    muc_tieu_ngay_kcal: int | None = None  # only with the health consent
    con_lai_ngay_kcal: int | None = None
    bua_nay_kcal: int | None = None
    da_an_macros: dict[str, int] = Field(default_factory=dict)  # dam_g, beo_g, bot_g, xo_g


class AssistantProfileSuggestion(BaseModel):
    """Limits the user said in the chat; the app offers a "Lưu vào hồ sơ" button (nothing is saved without it)."""

    allergen_codes: list[str] = Field(default_factory=list)
    avoid_fried: bool = False
    text_vi: str


class AssistantReplyOut(BaseModel):
    reply: str
    tools_used: list[AssistantToolUse]
    recipes: list[AssistantRecipe]
    model: str
    memory: str | None = None
    intent: str | None = None  # what the router understood (y_dinh), for the app and the evaluation
    nutrition: AssistantNutrition | None = None
    profile_suggestion: AssistantProfileSuggestion | None = None
