"""Last step of the kitchen assistant (PLAN-ML v3 §4.5): the server reads the written answer before the user does.

Three checks, all against what the server knows, none about wording:
1. a catalog dish the user may not eat is named, and it is not one the server itself reported as excluded;
2. an ingredient flagged ``khong_hop_ho_so`` is named on a line that does not say to leave it out;
3. an energy number (kcal) that is in none of the data the writer was given.
"""

from __future__ import annotations

import json
import re
import unicodedata
from collections.abc import Iterable
from typing import Any

from tastoria.modules.catalog.schemas import RecipeView

_KCAL = re.compile(r"(\d+(?:[.,]\d+)?)\s*(?:kcal|calo|cal)\b", re.IGNORECASE)
_NUM = re.compile(r"\d+(?:\.\d+)?")
_AVOID = re.compile(r"\b(không|tránh|bỏ|thay|loại|kiêng|trừ|chưa hợp|không hợp)\b", re.IGNORECASE)


def _fold(s: str) -> str:
    return " ".join(unicodedata.normalize("NFC", s).lower().split())


def forbidden_dishes(
    reply: str, not_allowed: Iterable[RecipeView], excused: set[str], allowed: Iterable[str] = ()
) -> list[str]:
    text = _fold(reply)
    # "Gà rán mắm tỏi" reported as excluded is not "Gà rán"; "Trứng gà luộc", which is allowed, is not "Gà luộc".
    for n in sorted({*excused, *allowed}, key=len, reverse=True):
        text = text.replace(_fold(n), " | ")
    return sorted({r.name_vi for r in not_allowed if len(r.name_vi.split()) >= 2 and _fold(r.name_vi) in text})


def banned_ingredients(reply: str, names: set[str]) -> list[str]:
    found = set()
    for line in reply.splitlines():
        low = _fold(line)
        if _AVOID.search(low):
            continue
        found |= {n for n in names if len(n) >= 2 and re.search(rf"(?<!\w){re.escape(_fold(n))}(?!\w)", low)}
    return sorted(found)


_REFUSED = re.compile(
    r"\b(không|chưa|chẳng)\s+(thật\s+)?(hợp|phù hợp|nên|gợi ý|ăn được)\b|\b(tránh|kiêng)\b"
)


def unsaid_exclusions(reply: str, facts: dict[str, Any]) -> list[str]:
    """Dishes the user asked for and may not eat, when the reply does not say so (it may invite them to cook it)."""
    names = [r["bi_loai"]["ten"] for r in facts.get("ket_qua", []) if isinstance(r, dict) and r.get("bi_loai")]
    return [] if _REFUSED.search(_fold(reply)) else names


def numbers_in(data: Any) -> set[float]:
    return {float(x) for x in _NUM.findall(json.dumps(data, ensure_ascii=False))}


def unknown_kcal(reply: str, known: set[float]) -> list[str]:
    bad = []
    for m in _KCAL.finditer(reply):
        v = float(m.group(1).replace(",", "."))
        if not any(abs(v - k) <= max(5.0, 0.03 * k) for k in known):
            bad.append(m.group(0))
    return bad


def problems(
    reply: str,
    *,
    not_allowed: Iterable[RecipeView],
    excused: set[str],
    banned: set[str],
    data: Any,
    allowed: Iterable[str] = (),
) -> list[str]:
    out = []
    if dishes := forbidden_dishes(reply, not_allowed, excused, allowed):
        out.append("đã gợi ý món không hợp hồ sơ người dùng: " + ", ".join(dishes) + " (không được nhắc tới)")
    if ings := banned_ingredients(reply, banned):
        out.append("đã đề xuất dùng nguyên liệu không hợp hồ sơ: " + ", ".join(ings) + " (bỏ hoặc thay bằng thứ khác)")
    if nums := unknown_kcal(reply, numbers_in(data)):
        out.append("có con số năng lượng không có trong dữ liệu: " + ", ".join(nums) + " (chỉ dùng số trong KẾT QUẢ)")
    return out
