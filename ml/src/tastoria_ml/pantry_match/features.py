"""So khớp một món với tủ lạnh (có / thay / thiếu) và đặc trưng cho mô hình xếp hạng (Lớp 2)."""

from __future__ import annotations

import math
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np

from tastoria_ml.kb.recipe_table import RecipeRow
from tastoria_ml.pantry_match.substitutes import SubstitutionTable

FEATURES: tuple[str, ...] = (
    "ti_le_co",  # = "% đồ" của app hiện tại (S0)
    "ti_le_co_idf",  # có trọng số độ hiếm (S1)
    "ti_le_co_idf_thay",  # S1 + đồ thay tính theo điểm thay (S2)
    "thieu_chinh",  # số nguyên liệu vai trò main còn thiếu
    "thieu_phu",  # side
    "thieu_gia_vi",  # seasoning (không phải gia vị nền)
    "so_thay",  # số nguyên liệu phải dùng đồ thay
    "diem_thay_thap_nhat",  # 1 nếu không phải thay
    "ti_le_chinh_co",  # nguyên liệu chính có hoặc thay được / tổng nguyên liệu chính
    "so_nguyen_lieu",  # số nguyên liệu món cần
    "gio_nau",  # tổng thời gian / 60
)


@dataclass(frozen=True)
class Match:
    have: tuple[str, ...]
    substituted: tuple[tuple[str, str, float], ...]  # (nguyên liệu món cần, đồ thay trong tủ, điểm thay)
    missing: tuple[str, ...]


def idf_table(rows: Sequence[RecipeRow]) -> dict[str, float]:
    """idf = log(N / số món cần nguyên liệu đó) + 1, tính trên kho món (không dùng nhãn nào)."""
    df = Counter(name for r in rows for name in {ln.name for ln in r.required})
    n = len(rows)
    return {name: math.log(n / c) + 1.0 for name, c in df.items()}


def match(row: RecipeRow, pantry: frozenset[str], subs: SubstitutionTable) -> Match:
    have, substituted, missing = [], [], []
    for ln in row.required:
        if ln.name in pantry:
            have.append(ln.name)
        elif (p := subs.best_in(ln.name, pantry, row.slot, row.method)) is not None:
            substituted.append((ln.name, p.substitute, p.score))
        else:
            missing.append(ln.name)
    return Match(tuple(have), tuple(substituted), tuple(missing))


def features(row: RecipeRow, m: Match, idf: dict[str, float]) -> np.ndarray:
    req = row.required
    n = len(req)
    if n == 0:
        return np.array([1, 1, 1, 0, 0, 0, 0, 1, 1, 0, row.minutes / 60], dtype=float)
    w = {ln.name: idf.get(ln.name, 1.0) for ln in req}
    total = sum(w.values())
    have_w = sum(w[x] for x in m.have)
    sub_w = sum(w[x] * s for x, _, s in m.substituted)
    role = {ln.name: ln.role for ln in req}
    miss_roles = Counter(role[x] for x in m.missing)
    mains = [ln.name for ln in req if ln.role == "main"]
    covered = set(m.have) | {x for x, _, _ in m.substituted}
    return np.array(
        [
            len(m.have) / n,
            have_w / total,
            (have_w + sub_w) / total,
            miss_roles["main"],
            miss_roles["side"],
            miss_roles["seasoning"],
            len(m.substituted),
            min((s for _, _, s in m.substituted), default=1.0),
            (sum(x in covered for x in mains) / len(mains)) if mains else 1.0,
            n,
            row.minutes / 60,
        ],
        dtype=float,
    )


def feature_matrix(
    rows: Sequence[RecipeRow], pantry: frozenset[str], subs: SubstitutionTable, idf: dict[str, float]
) -> tuple[np.ndarray, list[Match]]:
    matches = [match(r, pantry, subs) for r in rows]
    return np.vstack([features(r, m, idf) for r, m in zip(rows, matches, strict=True)]), matches
