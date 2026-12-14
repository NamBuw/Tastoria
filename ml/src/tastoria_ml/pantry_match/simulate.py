"""Tủ lạnh mô phỏng: dữ liệu huấn luyện và đánh giá tự giám sát (không cần người dùng thật).

Một truy vấn = (món đích, tủ lạnh). Tủ lạnh được dựng từ nguyên liệu của món đích:
- bỏ 0–2 nguyên liệu bắt buộc (luôn giữ lại ít nhất một);
- với xác suất ``P_SWAP``, đổi một nguyên liệu sang đồ thay thế hợp ngữ cảnh (vd. thịt băm → thịt lợn xay tươi);
- giữ mỗi nguyên liệu tùy chọn với xác suất 1/2;
- thêm 3–8 nguyên liệu "nhiễu", rút theo tần suất xuất hiện trong kho món (đồ phổ biến như hành lá hay gặp hơn).
Đáp án của truy vấn là món đích. Hạn chế: món khác cũng nấu được bằng tủ đó vẫn bị tính là sai.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np

from tastoria_ml.kb.recipe_table import RecipeRow
from tastoria_ml.pantry_match.substitutes import SubstitutionTable

DROP_P = (0.30, 0.45, 0.25)  # bỏ 0 / 1 / 2 nguyên liệu
P_SWAP = 0.35
NOISE_RANGE = (3, 8)


@dataclass(frozen=True)
class Query:
    target: str  # slug
    pantry: frozenset[str]
    dropped: tuple[str, ...]
    swapped: tuple[tuple[str, str], ...]


class Simulator:
    def __init__(
        self,
        all_rows: Sequence[RecipeRow],
        subs: SubstitutionTable,
        seed: int,
        *,
        drop_p: tuple[float, float, float] = DROP_P,
        p_swap: float = P_SWAP,
        noise_range: tuple[int, int] = NOISE_RANGE,
    ):
        self.subs = subs
        self.rng = np.random.default_rng(seed)
        self.drop_p, self.p_swap, self.noise_range = drop_p, p_swap, noise_range
        freq = Counter(ln.name for r in all_rows for ln in r.lines)
        self.pool = np.array(sorted(freq))
        counts = np.array([freq[n] for n in self.pool], dtype=float)
        self.pool_p = counts / counts.sum()

    def query(self, r: RecipeRow) -> Query | None:
        req = [ln.name for ln in r.required]
        if not req:
            return None
        rng = self.rng
        k = min(int(rng.choice(3, p=self.drop_p)), len(req) - 1)
        dropped = tuple(rng.choice(req, size=k, replace=False)) if k else ()
        kept = [x for x in req if x not in dropped]
        swapped: list[tuple[str, str]] = []
        if rng.random() < self.p_swap:
            swappable = [x for x in kept if self.subs.options(x, r.slot, r.method)]
            if swappable:
                x = str(rng.choice(swappable))
                opts = self.subs.options(x, r.slot, r.method)
                s = opts[int(rng.integers(len(opts)))].substitute
                kept = [s if y == x else y for y in kept]
                swapped.append((x, s))
        optional = [ln.name for ln in r.lines if ln.optional and rng.random() < 0.5]
        own = set(req) | {ln.name for ln in r.lines}
        n_noise = int(rng.integers(self.noise_range[0], self.noise_range[1] + 1))
        noise: set[str] = set()
        while len(noise) < n_noise:
            name = str(rng.choice(self.pool, p=self.pool_p))
            if name not in own:
                noise.add(name)
        return Query(r.slug, frozenset(kept) | frozenset(optional) | noise, tuple(map(str, dropped)), tuple(swapped))

    def queries(self, targets: Sequence[RecipeRow], per_recipe: int) -> list[Query]:
        out = []
        for r in targets:
            for _ in range(per_recipe):
                if (q := self.query(r)) is not None:
                    out.append(q)
        return out


def split_recipes(rows: Sequence[RecipeRow], seed: int, dev: float = 0.2, test: float = 0.2):
    """Chia món đích thành train / dev / test (ứng viên xếp hạng luôn là cả kho)."""
    idx = np.random.default_rng(seed).permutation(len(rows))
    n_test, n_dev = round(len(rows) * test), round(len(rows) * dev)
    pick = lambda ids: [rows[i] for i in sorted(ids)]  # noqa: E731
    return pick(idx[n_test + n_dev :]), pick(idx[n_test : n_test + n_dev]), pick(idx[:n_test])
