"""PNG figures for the module A / B report (docs/reports/hoc-may/bao-cao-module-a-b.md).

Reads only data/processed/pantry_match/{results,analysis}.json and data/processed/nim_probe.json; never recomputes.
Same palette and style as ``tastoria_ml.recsys.figures``.

    PYTHONPATH=ml/src python -m tastoria_ml.pantry_match.figures
"""

from __future__ import annotations

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

from tastoria_ml.recsys.figures import INK2, SERIES, _load, _save

METHODS = [
    ("S0_dem_phan_tram", "S0 đếm % đồ (cách cũ)"),
    ("S1_idf", "S1 % có trọng số IDF"),
    ("S2_idf_thay_the", "S2 IDF + đồ thay"),
    ("S3_khong_thay", "S3 LR, tắt lớp đồ thay"),
    ("S4_gradient_boosting", "S4 Gradient Boosting"),
    ("S3_uu_tien_du_do", "S3 LR + luật đủ đồ trước"),
    ("S3_logistic", "S3 Logistic Regression"),
]
FEATURE_VI = {
    "ti_le_co_idf_thay": "tỉ lệ có (IDF, tính đồ thay)",
    "thieu_chinh": "số nguyên liệu chính thiếu",
    "thieu_phu": "số nguyên liệu phụ thiếu",
    "thieu_gia_vi": "số gia vị thiếu",
    "so_thay": "số nguyên liệu phải dùng đồ thay",
    "diem_thay_thap_nhat": "điểm thay thấp nhất",
    "ti_le_chinh_co": "tỉ lệ nguyên liệu chính có",
    "so_nguyen_lieu": "số nguyên liệu của món",
    "gio_nau": "thời gian nấu (giờ)",
}
BASE, MAIN = (
    SERIES[0],
    SERIES[1],
)  # blue: baselines / comparisons, orange: the shipped model


def methods(res: dict) -> None:
    t = res["test_mean_std_over_seeds"]
    rows = [(k, lab) for k, lab in METHODS if k in t]
    fig, axes = plt.subplots(1, 2, figsize=(10, 3.8), sharey=True)
    y = np.arange(len(rows))
    for ax, metric, title in (
        (axes[0], "mrr", "MRR"),
        (axes[1], "recall@10", "Recall@10"),
    ):
        mean = [t[k][metric][0] for k, _ in rows]
        sd = [t[k][metric][1] for k, _ in rows]
        colors = [MAIN if k == "S3_logistic" else BASE for k, _ in rows]
        ax.barh(
            y,
            mean,
            xerr=sd,
            color=colors,
            height=0.6,
            error_kw={"ecolor": INK2, "capsize": 3},
        )
        for yy, v in zip(y, mean, strict=True):
            ax.text(v + 0.01, yy - 0.3, f"{v:.3f}", fontsize=8, color=INK2)
        ax.set_xlabel(f"{title} trên test (trung bình ± sd, 5 seed)")
        ax.set_xlim(0, 1)
    axes[0].set_yticks(y, [lab for _, lab in rows])
    fig.suptitle(
        "Module A: xếp đúng món đích giữa 569 món", fontsize=10, x=0.02, ha="left"
    )
    _save(fig, "module_a_methods.png")


def learning_curve(res: dict, an: dict) -> None:
    curve = {k: v for k, v in an["duong_hoc"].items() if k != "mo_ta"}
    xs = [int(k.rstrip("%")) for k in curve]
    n_train = round(res["n_recipes"] * 0.6)
    mean = np.array([v[0] for v in curve.values()])
    sd = np.array([v[1] for v in curve.values()])
    fig, ax = plt.subplots(figsize=(6.4, 3.4))
    ax.fill_between(xs, mean - sd, mean + sd, color=MAIN, alpha=0.18, linewidth=0)
    ax.plot(
        xs, mean, color=MAIN, marker="o", markersize=6, label="S3 Logistic Regression"
    )
    s0 = res["test_mean_std_over_seeds"]["S0_dem_phan_tram"]["mrr"][0]
    ax.axhline(
        s0, color=BASE, linestyle="--", linewidth=1.5, label="S0 đếm % đồ (không học)"
    )
    ax.set_xticks(xs, [f"{x}%\n({round(n_train * x / 100)} món)" for x in xs])
    ax.set_xlabel("Phần món đích của tập train dùng để huấn luyện")
    ax.set_ylabel("MRR test")
    ax.set_ylim(0, max(mean + sd) + 0.08)
    ax.legend(loc="lower right")
    ax.set_title(
        "Đường học: mô hình cần ít dữ liệu, vượt cách đếm ngay từ 10 %",
        fontsize=10,
        loc="left",
    )
    _save(fig, "module_a_learning_curve.png")


def importance(res: dict, an: dict) -> None:
    perm = {k: v for k, v in an["hoan_vi"].items() if k != "mo_ta"}
    coef = res["final_coef"]
    names = sorted(perm, key=lambda k: perm[k][0])
    fig, axes = plt.subplots(1, 2, figsize=(10, 3.6), sharey=True)
    y = np.arange(len(names))
    axes[0].barh(y, [perm[k][0] for k in names], xerr=[perm[k][1] for k in names], color=MAIN, height=0.6,
                 error_kw={"ecolor": INK2, "capsize": 3})  # fmt: skip
    axes[0].set_xlabel("MRR giảm khi xáo đặc trưng (hoán vị)")
    axes[0].set_yticks(y, [FEATURE_VI.get(k, k) for k in names])
    axes[1].barh(y, [coef[k] for k in names], color=BASE, height=0.6)
    axes[1].axvline(0, color=INK2, linewidth=1)
    axes[1].set_xlabel("Hệ số LR (đặc trưng đã chuẩn hoá)")
    fig.suptitle(
        "Module A: mô hình dựa vào đặc trưng nào", fontsize=10, x=0.02, ha="left"
    )
    _save(fig, "module_a_importance.png")


def main() -> int:
    res, an = _load("pantry_match/results.json"), _load("pantry_match/analysis.json")
    if res:
        methods(res)
    if res and an:
        learning_curve(res, an)
        importance(res, an)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
