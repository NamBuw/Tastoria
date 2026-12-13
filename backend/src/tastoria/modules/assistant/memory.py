"""What the kitchen assistant remembers inside one conversation (PLAN-ML v3 §3): the dishes on the table.

The server keeps no conversation. The memory travels with the chat on the device: the server signs it (HMAC-SHA256,
bound to the user id) and the app sends it back with the next message, so a tampered or another user's memory is
ignored. It holds dish and ingredient names, the fridge version they were checked against, the limits the user
said in this chat and the router's notes of what the user said ("nấu cho 4 người"), so they outlive the part of the
chat that is re-sent to the LLM. The profile (allergies, diet, energy) is never in it: it is read every turn.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import uuid
from collections.abc import Iterable

from pydantic import BaseModel, Field, ValidationError

MAX_DISHES = 8
MAX_SUGGESTED = 8
MAX_NOTES = 15


class DishMemo(BaseModel):
    """One dish already looked up: catalog (`id`) or not (`ngoai_kho`), with what the fridge had for it."""

    ten: str
    id: uuid.UUID | None = None
    ngoai_kho: bool = False
    co: list[str] = Field(default_factory=list)
    thay: dict[str, str] = Field(default_factory=dict)
    thieu: list[str] = Field(default_factory=list)
    khong_hop: list[str] = Field(default_factory=list)  # ingredients the user may not eat (no reason)


class ChatLimits(BaseModel):
    """Limits the user said in this chat; the app offers to save them to the profile."""

    di_ung: list[str] = Field(default_factory=list)  # allergen group codes
    cach_nau: list[str] = Field(default_factory=list)  # cooking method codes
    nguyen_lieu: list[str] = Field(default_factory=list)  # ingredient names as said


class Memory(BaseModel):
    v: int = 1
    tu: str = ""  # fridge version the dishes were checked against
    goi_y: list[str] = Field(default_factory=list)  # last suggested dishes, in order ("món thứ hai")
    dang_noi: str | None = None  # the dish the conversation is about
    da_tra: list[DishMemo] = Field(default_factory=list)
    gioi_han: ChatLimits = Field(default_factory=ChatLimits)
    co_them: list[str] = Field(default_factory=list)  # food the user said they just bought, not yet in the pantry
    ghi_nho: list[str] = Field(default_factory=list)  # what the user said that later turns need (router's notes)

    def dish(self, name: str | None) -> DishMemo | None:
        if not name:
            return None
        key = _fold(name)
        return next((d for d in self.da_tra if _fold(d.ten) == key), None)

    def remember(self, memo: DishMemo) -> None:
        self.da_tra = [d for d in self.da_tra if _fold(d.ten) != _fold(memo.ten)] + [memo]
        self.da_tra = self.da_tra[-MAX_DISHES:]

    def note(self, new: Iterable[str], drop: Iterable[str] = ()) -> None:
        """Add the router's new notes and remove those the user took back; the oldest go first past MAX_NOTES."""
        gone = {_fold(n) for n in drop}
        kept = [n for n in self.ghi_nho if _fold(n) not in gone]
        known = {_fold(n) for n in kept}
        kept += [n for n in dict.fromkeys(new) if _fold(n) not in known]
        self.ghi_nho = kept[-MAX_NOTES:]

    def suggested(self, names: Iterable[str]) -> None:
        self.goi_y = list(dict.fromkeys(names))[:MAX_SUGGESTED]

    def for_llm(self) -> dict[str, object]:
        """The short view the router and the writer read."""
        out: dict[str, object] = {}
        if self.ghi_nho:
            out["ghi_nho"] = self.ghi_nho
        if self.goi_y:
            out["mon_vua_goi_y"] = {str(i + 1): n for i, n in enumerate(self.goi_y)}
        if self.dang_noi:
            out["mon_dang_noi"] = self.dang_noi
        if self.da_tra:
            out["da_tra"] = [d.model_dump(exclude_defaults=True, exclude={"id"}) for d in self.da_tra]
        if self.gioi_han != ChatLimits():
            out["gioi_han_trong_chat"] = self.gioi_han.model_dump(exclude_defaults=True)
        if self.co_them:
            out["vua_mua"] = self.co_them
        return out


def _fold(s: str) -> str:
    return " ".join(s.lower().split())


def same_name(a: str, b: str) -> bool:
    return _fold(a) == _fold(b)


def _mac(key: bytes, user_id: uuid.UUID, payload: str) -> str:
    return hmac.new(key, f"{user_id}.{payload}".encode(), hashlib.sha256).hexdigest()[:32]


def seal(key: bytes, user_id: uuid.UUID, memory: Memory) -> str:
    raw = json.dumps(memory.model_dump(mode="json", exclude_defaults=True), ensure_ascii=False, separators=(",", ":"))
    payload = base64.urlsafe_b64encode(raw.encode()).decode().rstrip("=")
    return f"{payload}.{_mac(key, user_id, payload)}"


def unseal(key: bytes, user_id: uuid.UUID, token: str | None) -> Memory:
    """The memory the app sent back, or an empty one when it is missing, altered or not this user's."""
    if not token or "." not in token:
        return Memory()
    payload, mac = token.rsplit(".", 1)
    if not hmac.compare_digest(mac, _mac(key, user_id, payload)):
        return Memory()
    try:
        raw = base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)).decode()
        return Memory.model_validate(json.loads(raw))
    except (ValueError, ValidationError):
        return Memory()


def derive_key(secret: str) -> bytes:
    """A key of its own for chat memories, derived from a server secret (the active JWT key)."""
    return hmac.new(secret.encode(), b"tastoria.assistant.memory.v1", hashlib.sha256).digest()


def fridge_version(ingredient_ids: Iterable[uuid.UUID]) -> str:
    """Changes when an ingredient comes into or goes out of the fridge."""
    return hashlib.sha256(",".join(sorted(str(i) for i in ingredient_ids)).encode()).hexdigest()[:16]
