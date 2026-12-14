"""HTTP layer of the kitchen assistant: POST /assistant/messages (ML module B)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Request

from tastoria.core.auth import CurrentUser
from tastoria.core.db import Uow
from tastoria.core.ratelimit import enforce_rate_limit
from tastoria.modules.assistant import service
from tastoria.modules.assistant.schemas import AssistantMessageIn, AssistantReplyOut
from tastoria.modules.assistant.service import AssistantDeps, assistant_deps

router = APIRouter(prefix="/assistant", tags=["assistant"])
Deps = Annotated[AssistantDeps, Depends(assistant_deps)]


@router.post("/messages", operation_id="assistant_reply", response_model=AssistantReplyOut)
def assistant_reply(
    body: AssistantMessageIn, request: Request, user: CurrentUser, uow: Uow, deps: Deps
) -> AssistantReplyOut:
    enforce_rate_limit(request, bucket="assistant_reply", subject=str(user.id), limit=20, window_s=60)
    return service.reply(uow.session, deps, user, body)
