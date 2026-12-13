"""Request/response bodies of /assistant (ML module B)."""

from __future__ import annotations

import uuid
from typing import Literal

from pydantic import BaseModel, Field

MAX_TURNS = 40
MAX_CHARS = 4000


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=MAX_CHARS)


class AssistantMessageIn(BaseModel):
    """The conversation so far (kept on the device), the last turn being the user's new message."""

    messages: list[ChatTurn] = Field(min_length=1, max_length=MAX_TURNS)
    # The user agreed, in the app, that the conversation and fridge contents go to the external LLM provider.
    share_with_external_ai: bool = False


class AssistantToolUse(BaseModel):
    name: str
    summary_vi: str


class AssistantRecipe(BaseModel):
    """A catalog dish the reply talks about: the app shows it as a button to the recipe page."""

    id: uuid.UUID
    name_vi: str
    covered_share: float | None = None
    fully_covered: bool | None = None


class AssistantReplyOut(BaseModel):
    reply: str
    tools_used: list[AssistantToolUse]
    recipes: list[AssistantRecipe]
    model: str
