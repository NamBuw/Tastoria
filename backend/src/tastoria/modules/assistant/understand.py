"""Step 1 of the kitchen assistant (PLAN-ML v3 §4.2): the LLM reads the whole message and says what the user wants.

No rules and no keyword lists decide the route: the LLM reads the message with the conversation and the memory and
returns one JSON object (intent, conditions, what the user declared, whether the fridge must be read again). Its
JSON is checked here; unknown codes are dropped, a broken answer is asked once more, then the caller falls back.
"""

from __future__ import annotations

import json
import re
from typing import Any, Literal, Protocol

from pydantic import BaseModel, Field, ValidationError, field_validator

from tastoria.modules.assistant import prompts

Intent = Literal[
    "chao_hoi",
    "goi_y_mon",
    "mon_cu_the",
    "hoi_tiep",
    "cach_nau",
    "dinh_duong",
    "suc_khoe",
    "liet_ke_tu",
    "khai_bao",
    "mon_ngoai",
    "hoi_chat",
    "khac",
]
# How much of the conversation the LLM re-reads each turn (it keeps nothing between calls): the whole chat up to a
# budget, newest first (~3 characters a token in Vietnamese: about 4k tokens for the router), long assistant replies
# cut. What must outlive the budget is in the memory: dishes, limits said in chat and the router's own notes.
ROUTER_HISTORY_CHARS = 12_000
ASSISTANT_TURN_CHARS = 800
MAX_NOTES_PER_TURN = 5
NOTE_CHARS = 120


def _keep(values: Any, allowed: dict[str, str] | set[str]) -> list[str]:
    if not isinstance(values, list):
        return []
    return list(dict.fromkeys(str(v) for v in values if str(v) in allowed))


def _names(values: Any, limit: int) -> list[str]:
    if not isinstance(values, list):
        return []
    return [str(v).strip()[:80] for v in values if str(v).strip()][:limit]


class Conditions(BaseModel):
    loai_mon: Literal["man", "rau", "canh"] | None = None
    cac_loai: list[str] = Field(default_factory=list)  # one dish of each kind ("1 món mặn 1 canh")
    the_mon: list[str] = Field(default_factory=list)
    nguyen_lieu_chinh: list[str] = Field(default_factory=list)
    dinh_duong: list[str] = Field(default_factory=list)
    tranh_cach_nau: list[str] = Field(default_factory=list)
    toi_da_phut: int | None = Field(default=None, ge=5, le=600)
    so_mon: int | None = Field(default=None, ge=1, le=8)
    nang_luong: Literal["binh_thuong", "cho_phep_nhieu_hon", "nhe_hon"] = "binh_thuong"

    @field_validator("loai_mon", mode="before")
    @classmethod
    def _slot(cls, v: Any) -> Any:
        return v if v in ("man", "rau", "canh") else None

    @field_validator("cac_loai", mode="before")
    @classmethod
    def _kinds(cls, v: Any) -> list[str]:
        return _keep(v, {"man", "rau", "canh"})

    @field_validator("the_mon", mode="before")
    @classmethod
    def _tags(cls, v: Any) -> list[str]:
        return _keep(v, prompts.TAGS_VI)

    @field_validator("nguyen_lieu_chinh", mode="before")
    @classmethod
    def _groups(cls, v: Any) -> list[str]:
        return _keep(v, prompts.GROUPS_VI)

    @field_validator("dinh_duong", mode="before")
    @classmethod
    def _nutrition(cls, v: Any) -> list[str]:
        return _keep(v, prompts.NUTRITION_VI)

    @field_validator("tranh_cach_nau", mode="before")
    @classmethod
    def _methods(cls, v: Any) -> list[str]:
        return _keep(v, prompts.METHODS_VI)

    @field_validator("toi_da_phut", "so_mon", mode="before")
    @classmethod
    def _int(cls, v: Any) -> Any:
        return int(v) if isinstance(v, int | float) and v > 0 else None

    @field_validator("nang_luong", mode="before")
    @classmethod
    def _appetite(cls, v: Any) -> Any:
        return v if v in ("cho_phep_nhieu_hon", "nhe_hon") else "binh_thuong"


class Declared(BaseModel):
    di_ung: list[str] = Field(default_factory=list)
    tranh_nguyen_lieu: list[str] = Field(default_factory=list)
    tranh_cach_nau: list[str] = Field(default_factory=list)
    vua_mua: list[str] = Field(default_factory=list)

    @field_validator("di_ung", mode="before")
    @classmethod
    def _allergens(cls, v: Any) -> list[str]:
        return _keep(v, prompts.ALLERGENS_VI)

    @field_validator("tranh_cach_nau", mode="before")
    @classmethod
    def _methods(cls, v: Any) -> list[str]:
        return _keep(v, prompts.METHODS_VI)

    @field_validator("tranh_nguyen_lieu", "vua_mua", mode="before")
    @classmethod
    def _names(cls, v: Any) -> list[str]:
        return _names(v, 20)

    def any(self) -> bool:
        return bool(self.di_ung or self.tranh_nguyen_lieu or self.tranh_cach_nau)


class DishLabel(BaseModel):
    """What the LLM knows of the dish named first in `mon`, as codes: how it is cooked, its main food groups and the
    allergens of its main ingredients. General food knowledge, nothing about the user; the server compares the codes
    with the profile (a dish outside the catalog has no data of its own)."""

    cach_nau: str | None = None
    nhom_chinh: list[str] = Field(default_factory=list)
    di_ung_chinh: list[str] = Field(default_factory=list)

    @field_validator("cach_nau", mode="before")
    @classmethod
    def _method(cls, v: Any) -> Any:
        return v if isinstance(v, str) and v in prompts.METHODS_VI else None

    @field_validator("nhom_chinh", mode="before")
    @classmethod
    def _groups(cls, v: Any) -> list[str]:
        return _keep(v, prompts.FOOD_GROUPS_VI)

    @field_validator("di_ung_chinh", mode="before")
    @classmethod
    def _allergens(cls, v: Any) -> list[str]:
        return _keep(v, prompts.ALLERGENS_VI)


class ExpectedIngredient(BaseModel):
    """One ingredient the dish usually needs, with its food group and allergens (the LLM's labels)."""

    ten: str
    nhom: str | None = None
    di_ung: list[str] = Field(default_factory=list)

    @field_validator("nhom", mode="before")
    @classmethod
    def _group(cls, v: Any) -> Any:
        return v if isinstance(v, str) and v in prompts.FOOD_GROUPS_VI else None

    @field_validator("di_ung", mode="before")
    @classmethod
    def _allergens(cls, v: Any) -> list[str]:
        return _keep(v, prompts.ALLERGENS_VI)


class OutsideIdea(BaseModel):
    """One dish the LLM proposes from general knowledge (dessert, drink, something to buy): the server checks its labels
    against the user's limits before the writer sees it."""

    ten: str
    cach_nau: str | None = None
    nhom: list[str] = Field(default_factory=list)
    di_ung: list[str] = Field(default_factory=list)

    @field_validator("cach_nau", mode="before")
    @classmethod
    def _method(cls, v: Any) -> Any:
        return v if isinstance(v, str) and v in prompts.METHODS_VI else None

    @field_validator("nhom", mode="before")
    @classmethod
    def _groups(cls, v: Any) -> list[str]:
        return _keep([v] if isinstance(v, str) else v, prompts.FOOD_GROUPS_VI)

    @field_validator("di_ung", mode="before")
    @classmethod
    def _allergens(cls, v: Any) -> list[str]:
        return _keep(v, prompts.ALLERGENS_VI)


def _expected(values: Any) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for v in values if isinstance(values, list) else []:
        item = {"ten": v} if isinstance(v, str) else v if isinstance(v, dict) else None
        if item and isinstance(item.get("ten"), str) and item["ten"].strip():
            out.append({**item, "ten": item["ten"].strip()[:80]})
    return out[:30]


class Understanding(BaseModel):
    y_dinh: Intent
    mon: list[str] = Field(default_factory=list)
    mon_nhan: DishLabel = Field(default_factory=DishLabel)
    dieu_kien: Conditions = Field(default_factory=Conditions)
    khai_bao: Declared = Field(default_factory=Declared)
    doc_lai_tu: bool = False
    nguyen_lieu_du_kien: list[ExpectedIngredient] = Field(default_factory=list)
    goi_y_ngoai: list[OutsideIdea] = Field(default_factory=list)
    ghi_nho: list[str] = Field(default_factory=list)
    bo_ghi_nho: list[str] = Field(default_factory=list)
    can_hoi_lai: str | None = None
    tra_loi: str | None = None

    @field_validator("mon", mode="before")
    @classmethod
    def _dishes(cls, v: Any) -> list[str]:
        return _names(v if isinstance(v, list) else [v] if isinstance(v, str) else [], 4)

    @field_validator("nguyen_lieu_du_kien", "goi_y_ngoai", mode="before")
    @classmethod
    def _ingredients(cls, v: Any) -> list[dict[str, Any]]:
        return _expected(v)

    @field_validator("ghi_nho", "bo_ghi_nho", mode="before")
    @classmethod
    def _notes(cls, v: Any) -> list[str]:
        return [n[:NOTE_CHARS] for n in _names(v, MAX_NOTES_PER_TURN)]

    @field_validator("dieu_kien", "khai_bao", "mon_nhan", mode="before")
    @classmethod
    def _obj(cls, v: Any) -> Any:
        return v if isinstance(v, dict) else {}

    @field_validator("doc_lai_tu", mode="before")
    @classmethod
    def _bool(cls, v: Any) -> bool:
        return v is True or v == "true"

    @field_validator("can_hoi_lai", "tra_loi", mode="before")
    @classmethod
    def _text(cls, v: Any) -> str | None:
        return (v.strip()[:1500] or None) if isinstance(v, str) else None


class ChatClient(Protocol):
    model: str

    def chat(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]] | None = None, temperature: float = 0.3
    ) -> dict[str, Any]: ...


_THINK = re.compile(r"<think>.*?</think>", re.DOTALL)


def parse(text: str) -> Understanding | None:
    """The JSON object in the model's answer (fences, a stray sentence or <think> around it are ignored)."""
    t = _THINK.sub("", text or "")
    start, end = t.find("{"), t.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        data = json.loads(t[start : end + 1])
        return Understanding.model_validate(data) if isinstance(data, dict) else None
    except (ValueError, ValidationError):
        return None


def recent_turns(turns: list[tuple[str, str]], budget: int, assistant_chars: int) -> list[dict[str, str]]:
    """The latest turns that fit in `budget` characters (assistant replies cut to `assistant_chars`), oldest first,
    starting with a user turn. The newest user message is always kept."""
    picked: list[dict[str, str]] = []
    used = 0
    for role, content in reversed(turns):
        text = content if role == "user" else content[:assistant_chars]
        if picked and used + len(text) > budget:
            break
        picked.append({"role": role, "content": text})
        used += len(text)
    picked.reverse()
    while picked and picked[0]["role"] != "user":
        picked = picked[1:]
    return picked


def messages(turns: list[tuple[str, str]], memory_view: dict[str, Any]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = [{"role": "system", "content": prompts.ROUTER_PROMPT}]
    if memory_view:
        out.append({"role": "system", "content": "BỘ NHỚ CUỘC CHAT: " + json.dumps(memory_view, ensure_ascii=False)})
    return out + recent_turns(turns, ROUTER_HISTORY_CHARS, ASSISTANT_TURN_CHARS)


def understand(client: ChatClient, turns: list[tuple[str, str]], memory_view: dict[str, Any]) -> Understanding | None:
    msgs = messages(turns, memory_view)
    first = client.chat(msgs, None).get("content") or ""
    got = parse(first)
    if got is not None:
        return got
    msgs += [{"role": "assistant", "content": first[:2000]}, {"role": "system", "content": prompts.ROUTER_RETRY}]
    return parse(client.chat(msgs, None).get("content") or "")
