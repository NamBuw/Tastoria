"""Recall@K và MRR có xử lý hòa điểm: kỳ vọng khi các món bằng điểm được xếp ngẫu nhiên.

Phép đếm "% đồ" cho rất nhiều món bằng điểm (vd. hàng chục món 100%); nếu luôn xếp món đích lên đầu nhóm hòa thì
mốc so sánh được lợi, luôn xếp cuối thì bị thiệt. Kỳ vọng dưới cách xếp ngẫu nhiên là công bằng cho mọi phương pháp.
"""

from __future__ import annotations

import numpy as np


def rank_stats(scores: np.ndarray, target: int) -> tuple[int, int]:
    """(số món điểm cao hơn hẳn, số món bằng điểm kể cả món đích)."""
    t = scores[target]
    return int((scores > t).sum()), int((scores == t).sum())


def expected_recall_at(greater: int, tied: int, k: int) -> float:
    return float(np.clip((k - greater) / tied, 0.0, 1.0))


def expected_rr(greater: int, tied: int) -> float:
    return float(np.mean(1.0 / (greater + np.arange(1, tied + 1))))


def summarize(stats: list[tuple[int, int]], ks: tuple[int, ...] = (1, 5, 10)) -> dict[str, float]:
    out = {f"recall@{k}": float(np.mean([expected_recall_at(g, t, k) for g, t in stats])) for k in ks}
    out["mrr"] = float(np.mean([expected_rr(g, t) for g, t in stats]))
    return {k: round(v, 4) for k, v in out.items()}


def paired_bootstrap(a: np.ndarray, b: np.ndarray, *, n: int = 2000, seed: int = 0) -> dict[str, float]:
    """Hiệu trung bình b − a theo từng truy vấn, khoảng tin cậy 95% bằng bootstrap có ghép cặp."""
    rng = np.random.default_rng(seed)
    d = b - a
    boots = np.array([d[rng.integers(0, len(d), len(d))].mean() for _ in range(n)])
    return {
        "mean_diff": round(float(d.mean()), 4),
        "ci95_low": round(float(np.quantile(boots, 0.025)), 4),
        "ci95_high": round(float(np.quantile(boots, 0.975)), 4),
    }
