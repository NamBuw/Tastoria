"""PNG figures for the module A / B report (docs/reports/hoc-may/bao-cao-module-a-b.md).

Reads only data/processed/pantry_match/{results,analysis,model_compare}.json and
data/processed/assistant_eval_{glm,ultra,lightning}.json; never recomputes a model.
Same palette and style as ``tastoria_ml.recsys.figures``; saved at 300 dpi like the main report's figures.

    PYTHONPATH=ml/src python -m tastoria_ml.pantry_match.figures
"""

from __future__ import annotations

import statistics

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

from tastoria_ml.recsys.figures import FIG, INK2, SERIES, _load


def _save(fig, name: str) -> None:
    FIG.mkdir(parents=True, exist_ok=True)
    fig.savefig(FIG / name, dpi=300, bbox_inches="tight")
    plt.close(fig)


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


FAMILY_VI = [  # bottom to top
    ("xgboost", "XGBoost"),
    ("random_forest", "Random Forest"),
    ("hist_gradient_boosting", "HistGradientBoosting"),
    ("mlp", "MLP (mạng nơ-ron)"),
    ("logistic_regression", "Logistic Regression (chọn)"),
]


def families(res: dict, cmp: dict) -> None:
    """Test MRR and Recall@1 of the best dev configuration of each family, with the counting baseline."""
    fam = cmp["families"]
    rows = [("S0", "S0 đếm % đồ (mốc, không học)")] + [
        (k, lab) for k, lab in FAMILY_VI if k in fam
    ]
    s0 = res["test_mean_std_over_seeds"]["S0_dem_phan_tram"]

    def get(key: str, metric: str) -> list[float]:
        return s0[metric] if key == "S0" else fam[key]["test_mean_std"][metric]

    fig, axes = plt.subplots(1, 2, figsize=(10, 3.4), sharey=True)
    y = np.arange(len(rows))
    for ax, metric, title in (
        (axes[0], "mrr", "MRR"),
        (axes[1], "recall@1", "Recall@1 (top-1)"),
    ):
        mean = [get(k, metric)[0] for k, _ in rows]
        sd = [get(k, metric)[1] for k, _ in rows]
        colors = [MAIN if k == "logistic_regression" else BASE for k, _ in rows]
        ax.barh(
            y,
            mean,
            xerr=sd,
            color=colors,
            height=0.6,
            error_kw={"ecolor": INK2, "capsize": 3},
        )
        for yy, v in zip(y, mean, strict=True):
            ax.text(v + 0.012, yy - 0.3, f"{v:.3f}", fontsize=8, color=INK2)
        ax.set_xlabel(f"{title} trên test (trung bình ± sd, 5 seed)")
        ax.set_xlim(0, 0.62)
    axes[0].set_yticks(y, [lab for _, lab in rows])
    fig.suptitle(
        "Module A: năm họ mô hình, mỗi họ lấy cấu hình tốt nhất trên dev",
        fontsize=10,
        x=0.02,
        ha="left",
    )
    _save(fig, "module_a_families.png")


# backend/scripts/assistant_eval.py: 18 scenarios, 44 questions. A failed call ends its scenario, so the rows of a run
# can be fewer than 44; the unanswered questions count as not understood.
EVAL_QUESTIONS = 44
LLMS = [
    ("lightning", "Nemotron 3.5 Lightning 30B"),
    ("ultra", "Nemotron 3 Ultra 550B"),
    ("glm", "GLM-5.3 Flash (chọn)"),
]


def llm_compare(evals: dict[str, dict]) -> None:
    """Share of the 44 questions understood, and answer time (median and p90), per model, no fallback model."""
    rows = [(k, lab) for k, lab in LLMS if k in evals]
    y = np.arange(len(rows))
    fig, axes = plt.subplots(1, 2, figsize=(10, 2.9), sharey=True)
    acc, med, p90 = [], [], []
    for k, _ in rows:
        r = evals[k]["rows"]
        acc.append(sum(bool(x.get("intent_ok")) for x in r) / EVAL_QUESTIONS)
        t = sorted(x["time_s"] for x in r if x["status"] == 200)
        med.append(statistics.median(t))
        p90.append(t[int(0.9 * (len(t) - 1))])
    colors = [MAIN if k == "glm" else BASE for k, _ in rows]
    axes[0].barh(y, acc, color=colors, height=0.6)
    for yy, v in zip(y, acc, strict=True):
        axes[0].text(
            v + 0.01, yy - 0.08, f"{v:.0%}".replace("%", " %"), fontsize=8, color=INK2
        )
    axes[0].set_xlim(0, 1.12)
    axes[0].set_xlabel("Câu hiểu đúng ý định / 44 câu")
    axes[0].set_yticks(y, [lab for _, lab in rows])
    for yy, a, b, c in zip(y, med, p90, colors, strict=True):
        axes[1].plot([a, b], [yy, yy], color=c, linewidth=2)
        axes[1].plot(a, yy, "o", color=c, markersize=8)
        axes[1].plot(
            b,
            yy,
            "o",
            markerfacecolor="white",
            markeredgecolor=c,
            markeredgewidth=2,
            markersize=8,
        )
        axes[1].text(a, yy + 0.22, f"{a:.1f}", fontsize=8, color=INK2, ha="center")
        axes[1].text(b, yy + 0.22, f"{b:.1f}", fontsize=8, color=INK2, ha="center")
    axes[1].set_xlim(0, max(p90) * 1.15)
    axes[1].set_ylim(-0.6, len(rows) - 0.3)
    axes[1].set_xlabel("Giây mỗi câu: ● trung vị, ○ p90")
    fig.suptitle(
        "Module B: ba mô hình trên bộ thử 44 câu, không có mô hình dự phòng",
        fontsize=10,
        x=0.02,
        ha="left",
    )
    _save(fig, "module_b_llm_compare.png")


def main() -> int:
    res, an = _load("pantry_match/results.json"), _load("pantry_match/analysis.json")
    cmp = _load("pantry_match/model_compare.json")
    if res:
        methods(res)
    if res and an:
        learning_curve(res, an)
        importance(res, an)
    if res and cmp:
        families(res, cmp)
    evals = {k: e for k, _ in LLMS if (e := _load(f"assistant_eval_{k}.json"))}
    if evals:
        llm_compare(evals)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
