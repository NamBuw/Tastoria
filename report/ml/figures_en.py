"""English figures for the combined Machine Learning report (report/Tastoria-ML-Report-Group1.docx).

Module A (clusters 1-3) figures are redrawn from the values in the module A report and its figures; module B and C
figures are read from the result files in data/processed. Output: report/ml/fig/*.png at 300 dpi.

    python report/ml/figures_en.py
"""

from __future__ import annotations

import json
import statistics
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

REPO = Path(__file__).resolve().parents[2]
PROC = REPO / "data" / "processed"
OUT = Path(__file__).resolve().parent / "fig"

# Okabe-Ito based palette (colour-blind safe), as in the module A figures
BLUE, GREEN, ORANGE, SKY, YELLOW, GREY = "#0072B2", "#009E73", "#D55E00", "#56B4E9", "#E69F00", "#595959"
# Palette of the module B/C figures: blue = comparisons, orange = the shipped model
CMP, MAIN, INK, INK2, GRID, SURF = "#2a78d6", "#eb6834", "#0b0b0b", "#52514e", "#e6e5e0", "#ffffff"

plt.rcParams.update({
    "figure.facecolor": SURF, "axes.facecolor": SURF, "savefig.facecolor": SURF,
    "axes.edgecolor": INK2, "axes.labelcolor": INK, "xtick.color": INK2, "ytick.color": INK2,
    "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.8, "axes.axisbelow": True,
    "axes.spines.top": False, "axes.spines.right": False, "font.size": 10, "legend.frameon": True,
    "legend.framealpha": 0.9, "legend.edgecolor": "#cccccc", "hatch.linewidth": 0.8,
})  # fmt: skip


def load(rel: str) -> dict:
    return json.loads((PROC / rel).read_text(encoding="utf-8"))


def save(fig, name: str) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    fig.savefig(OUT / name, dpi=300, bbox_inches="tight")
    plt.close(fig)


def bar_labels(ax, bars, fmt="{:.3f}", dy=0.008, bold=True, size=8.5):
    for b in bars:
        h = b.get_height()
        ax.text(b.get_x() + b.get_width() / 2, h + dy, fmt.format(h), ha="center", va="bottom",
                fontsize=size, fontweight="bold" if bold else "normal")  # fmt: skip


def grouped(ax, groups, series, width=0.36):
    """series: list of (label, values, color, hatch)."""
    x = np.arange(len(groups))
    out = []
    n = len(series)
    for i, (label, vals, color, hatch) in enumerate(series):
        off = (i - (n - 1) / 2) * width
        out.append(ax.bar(x + off, vals, width, label=label, color=color, hatch=hatch, edgecolor="#222222",
                          linewidth=0.6))  # fmt: skip
    ax.set_xticks(x, groups)
    ax.grid(axis="x", visible=False)
    return out


# ----------------------------------------------------------------------------------------------- module A (Nam)
def a1_cluster1() -> None:
    fig, axes = plt.subplots(1, 2, figsize=(10.4, 4.4))
    ax = axes[0]
    groups = ["Generation 1\n(13 classes)", "Generation 2\n(30 classes)", "Generation 5b\n(36/37 classes,\ndeployed)"]
    b1, b2 = grouped(ax, groups, [("mAP@50", [0.414, 0.514, 0.580], BLUE, None),
                                  ("mAP@50:95", [0.268, 0.396, 0.428], GREEN, "//")])  # fmt: skip
    bar_labels(ax, b1)
    bar_labels(ax, b2)
    ax.set_ylim(0, 0.86)
    ax.set_ylabel("Detection average precision (AP)")
    ax.set_title("(a) Raw-ingredient detection and counting across generations", fontweight="bold", fontsize=9.3)
    ax.legend(loc="upper left")
    ax.text(0.98, 0.97, "Counting error (MAE, lower is better):\n• Generation 1 (13 classes): 1.670\n"
            "• Generation 5b (deployed): 0.568\n• 61-class trial (rejected): 0.773\n"
            "  (core coverage fell to 27/37 classes)", transform=ax.transAxes, ha="right", va="top", fontsize=8.5,
            bbox={"boxstyle": "round", "fc": "#f6f7f9", "ec": "#bbbbbb"})  # fmt: skip
    ax = axes[1]
    groups = ["RBF-SVM\n(HSV+LBP+GLCM)", "MobileNetV3\nSmall (v1)", "ConvNeXt-Atto\nCORAL (Phase 1)",
              "ConvNeXt-Atto\nCORAL v2\n(deployed)"]  # fmt: skip
    b1, b2 = grouped(ax, groups, [("Macro-F1", [0.766, 0.828, 0.977, 0.995], BLUE, None),
                                  ("Quadratic weighted kappa (QWK)", [0.837, 0.898, 0.987, 0.993], ORANGE, "..")])  # fmt: skip
    bar_labels(ax, b1)
    bar_labels(ax, b2)
    ax.set_ylim(0, 1.12)
    ax.set_ylabel("Ordinal classification score")
    ax.set_title("(b) Produce freshness (leakage-free D8 pHash cluster splits)", fontweight="bold", fontsize=9.3)
    ax.axvline(1.5, color="#555555", ls="--", lw=1.0)
    ax.text(0.5, 1.07, "v1 test set (9,182 images)", ha="center", fontsize=8.5, color="#333333")
    ax.text(2.5, 1.07, "v2 test set (n = 6,843)", ha="center", fontsize=8.5, color="#333333")
    ax.legend(loc="lower right")
    for a in axes:
        a.tick_params(axis="x", labelsize=7.8)
    fig.tight_layout()
    save(fig, "a1_cluster1.png")


def a2_calorie() -> None:
    fig, axes = plt.subplots(1, 2, figsize=(10.4, 4.4))
    ax = axes[0]
    groups = ["Sample median\n(baseline)", "MobileNetV3\nLarge", "ConvNeXt-Tiny\nv3 (deployed)",
              "v4 + 3D depth\n(rejected)"]  # fmt: skip
    x = np.arange(4)
    kcal = [167.7, 52.4, 47.0, 49.1]
    grams = [117.2, 32.3, 28.5, 32.2]
    colors = [GREY, SKY, GREEN, YELLOW]
    hatches = [None, None, None, "//"]
    w = 0.36
    for i in range(4):
        b = ax.bar(x[i] - w / 2, kcal[i], w, color=colors[i], hatch=hatches[i], edgecolor="#222222", linewidth=0.6,
                   label="Energy MAE (kcal)" if i == 2 else None)  # fmt: skip
        bar_labels(ax, b, "{:.1f}", dy=2)
        b = ax.bar(x[i] + w / 2, grams[i], w, color=BLUE if i == 2 else "#a9bcd6", hatch="..",
                   edgecolor="#222222", linewidth=0.6, label="Mass MAE (g)" if i == 2 else None)  # fmt: skip
        bar_labels(ax, b, "{:.1f} g", dy=2, bold=False)
    ax.set_xticks(x, groups)
    ax.grid(axis="x", visible=False)
    ax.set_ylim(0, 200)
    ax.set_ylabel("Mean absolute error (lower is better)")
    ax.set_title("(a) Weighed plates, Nutrition5k test_clean (n = 458)", fontweight="bold", fontsize=9.3)
    ax.legend(loc="upper right")
    ax = axes[1]
    groups = ["Fixed KB lookup\n(one standard portion)", "Pure visual\nregression (v3)", "M2 fusion\n(deployed)"]
    b1, b2 = grouped(ax, groups, [("Unseen free-portion plates (MM-Food, n = 160)", [225.5, 123.0, 128.2], ORANGE, None),
                                  ("Blind Vietnamese dishes (n = 500)", [6.2, 55.5, 11.4], BLUE, "//")])  # fmt: skip
    bar_labels(ax, b1, "{:.1f}", dy=3)
    bar_labels(ax, b2, "{:.1f}", dy=3)
    ax.set_ylim(0, 320)
    ax.set_ylabel("Energy MAE in kcal (lower is better)")
    ax.set_title("(b) Free-portion plates versus standard Vietnamese dishes", fontweight="bold", fontsize=9.3)
    ax.legend(loc="upper right")
    ax.annotate("−97.4 kcal vs. KB lookup\n95% CI [−126.4; −71.2]", xy=(1.82, 145), xytext=(1.28, 205), fontsize=9,
                fontweight="bold", arrowprops={"arrowstyle": "->", "color": "#333333"},
                bbox={"boxstyle": "round", "fc": "#fff6e5", "ec": ORANGE})  # fmt: skip
    for a in axes:
        a.tick_params(axis="x", labelsize=7.8)
    fig.tight_layout()
    save(fig, "a2_calorie.png")


def a3_openvocab_mushroom() -> None:
    fig, axes = plt.subplots(1, 2, figsize=(10.4, 4.4))
    ax = axes[0]
    groups = ["Raw vectors\n(no alignment)", "Zero-shot\nteacher", "Token\nprojector", "Residual MLP\nprojector\n(deployed)"]
    bars = grouped(ax, groups, [("Top-1 (%)", [16.2, 37.6, 42.8, 49.9], BLUE, None),
                                ("MRR × 100", [22.7, 50.6, 55.7, 62.2], GREEN, "//"),
                                ("Top-5 (%)", [28.7, 66.7, 72.8, 77.7], SKY, "..")], width=0.26)  # fmt: skip
    for b in bars:
        bar_labels(ax, b, "{:.1f}", dy=1, size=8)
    ax.set_ylim(0, 92)
    ax.set_ylabel("Open-vocabulary retrieval score (%)")
    ax.set_title("(a) Open vocabulary of 1,220 dishes, Vietnamese test set (n = 1,200)", fontweight="bold", fontsize=9.3)
    ax.legend(loc="upper left")
    ax = axes[1]
    groups = ["MobileNetV3\nLarge (16.1 MB)", "EfficientNet-B0\n(15.3 MB)", "ConvNeXt-Atto\n(12.9 MB, chosen)"]
    b1, b2 = grouped(ax, groups, [("Validation macro-F1 (%)", [76.1, 79.1, 79.2], GREEN, None),
                                  ("Validation top-1 (%)", [84.2, 86.2, 84.9], BLUE, "//")])  # fmt: skip
    bar_labels(ax, b1, "{:.1f}%", dy=1.0)
    bar_labels(ax, b2, "{:.1f}%", dy=1.0)
    ax.set_ylim(0, 125)
    ax.set_ylabel("8-class mushroom classification (%)")
    ax.set_title("(b) Mushroom species architectures and asymmetric safety gate", fontweight="bold", fontsize=9.3)
    ax.legend(loc="lower right")
    ax.text(0.02, 0.97, "Safety-gate check on the test set (n = 544):\n• Unknown / out-of-domain mushrooms "
            "blocked: 98.73%\n• Accuracy when an edible label is accepted: 90.67%\n• Calibration error (test ECE): "
            "0.0219", transform=ax.transAxes, ha="left", va="top", fontsize=8.5,
            bbox={"boxstyle": "round", "fc": "#f6f7f9", "ec": "#bbbbbb"})  # fmt: skip
    for a in axes:
        a.tick_params(axis="x", labelsize=7.8)
    fig.tight_layout()
    save(fig, "a3_openvocab_mushroom.png")


# ---------------------------------------------------------------------------------------------- module B (Dũng)
METHODS = [
    ("S0_dem_phan_tram", "S0 ingredient-count % (old)"),
    ("S1_idf", "S1 IDF-weighted %"),
    ("S2_idf_thay_the", "S2 IDF + substitutes"),
    ("S3_khong_thay", "LR, substitutes off"),
    ("S4_gradient_boosting", "HistGradientBoosting"),
    ("S3_uu_tien_du_do", "LR + ready-to-cook-first rule"),
    ("S3_logistic", "Logistic regression (deployed)"),
]
FEATURE_EN = {
    "ti_le_co_idf_thay": "have ratio (IDF, with substitutes)",
    "thieu_chinh": "main ingredients missing",
    "thieu_phu": "secondary ingredients missing",
    "thieu_gia_vi": "seasonings missing",
    "so_thay": "ingredients substituted",
    "diem_thay_thap_nhat": "lowest substitution score",
    "ti_le_chinh_co": "share of main ingredients covered",
    "so_nguyen_lieu": "number of ingredients in dish",
    "gio_nau": "cooking time (hours)",
}
FAMILY_EN = [  # bottom to top
    ("xgboost", "XGBoost"),
    ("random_forest", "Random forest"),
    ("hist_gradient_boosting", "HistGradientBoosting"),
    ("mlp", "MLP (neural network)"),
    ("logistic_regression", "Logistic regression (deployed)"),
]


def _hbar(ax, y, mean, sd, colors):
    ax.barh(y, mean, xerr=sd, color=colors, height=0.6, error_kw={"ecolor": INK2, "capsize": 3})
    for yy, v in zip(y, mean, strict=True):
        ax.text(v + 0.012, yy - 0.3, f"{v:.3f}", fontsize=8, color=INK2)


def b1_families(res: dict, cmp: dict) -> None:
    fam = cmp["families"]
    rules = load("pantry_match/rule_baseline.json")["test"]["test"]
    rows = [("S0", "S0 ingredient-count % (old app)"), ("count_rule", "Count rule (1 tuned weight)"),
            ("size_rule", "Size-aware rule (4 tuned weights)")]  # fmt: skip
    rows += [(k, lab) for k, lab in FAMILY_EN if k in fam]
    s0 = res["test_mean_std_over_seeds"]["S0_dem_phan_tram"]

    def get(key, metric):
        return s0[metric] if key == "S0" else rules[key][metric] if key in rules else fam[key]["test_mean_std"][metric]

    fig, axes = plt.subplots(1, 2, figsize=(10, 4.1), sharey=True)
    y = np.arange(len(rows))
    for ax, metric, title in ((axes[0], "mrr", "MRR"), (axes[1], "recall@1", "Recall@1 (top-1)")):
        _hbar(ax, y, [get(k, metric)[0] for k, _ in rows], [get(k, metric)[1] for k, _ in rows],
              [MAIN if k == "logistic_regression" else CMP for k, _ in rows])  # fmt: skip
        ax.set_xlabel(f"Test {title} (mean ± sd, 5 seeds)")
        ax.set_xlim(0, 0.62)
    axes[0].set_yticks(y, [lab for _, lab in rows])
    fig.suptitle("Module B: five model families and tuned rules, best development configuration of each", fontsize=10, x=0.02,
                 ha="left")  # fmt: skip
    save(fig, "b1_families.png")


def b2_methods(res: dict) -> None:
    t = res["test_mean_std_over_seeds"]
    rows = [(k, lab) for k, lab in METHODS if k in t]
    fig, axes = plt.subplots(1, 2, figsize=(10, 3.8), sharey=True)
    y = np.arange(len(rows))
    for ax, metric, title in ((axes[0], "mrr", "MRR"), (axes[1], "recall@10", "Recall@10")):
        _hbar(ax, y, [t[k][metric][0] for k, _ in rows], [t[k][metric][1] for k, _ in rows],
              [MAIN if k == "S3_logistic" else CMP for k, _ in rows])  # fmt: skip
        ax.set_xlabel(f"Test {title} (mean ± sd, 5 seeds)")
        ax.set_xlim(0, 1)
    axes[0].set_yticks(y, [lab for _, lab in rows])
    fig.suptitle("Module B: ranking the target dish among 569 dishes", fontsize=10, x=0.02, ha="left")
    save(fig, "b2_methods.png")


def b3_learning_curve(res: dict, an: dict) -> None:
    curve = {k: v for k, v in an["duong_hoc"].items() if k != "mo_ta"}
    xs = [int(k.rstrip("%")) for k in curve]
    n_train = round(res["n_recipes"] * 0.6)
    mean = np.array([v[0] for v in curve.values()])
    sd = np.array([v[1] for v in curve.values()])
    fig, ax = plt.subplots(figsize=(6.4, 3.4))
    ax.fill_between(xs, mean - sd, mean + sd, color=MAIN, alpha=0.18, linewidth=0)
    ax.plot(xs, mean, color=MAIN, marker="o", markersize=6, linewidth=2, label="Logistic regression (deployed)")
    s0 = res["test_mean_std_over_seeds"]["S0_dem_phan_tram"]["mrr"][0]
    ax.axhline(s0, color=CMP, linestyle="--", linewidth=1.5, label="S0 ingredient-count % (no learning)")
    ax.set_xticks(xs, [f"{x}%\n({round(n_train * x / 100)})" for x in xs])
    ax.set_xlabel("Share (number) of training target dishes")
    ax.set_ylabel("Test MRR")
    ax.set_ylim(0, max(mean + sd) + 0.08)
    ax.legend(loc="lower right", frameon=False)
    ax.set_title("Learning curve: the model needs little data and beats counting from 10%", fontsize=10, loc="left")
    save(fig, "b3_learning_curve.png")


def b4_importance(res: dict, an: dict) -> None:
    perm = {k: v for k, v in an["hoan_vi"].items() if k != "mo_ta"}
    coef = res["final_coef"]
    names = sorted(perm, key=lambda k: perm[k][0])
    fig, axes = plt.subplots(1, 2, figsize=(10, 3.6), sharey=True)
    y = np.arange(len(names))
    axes[0].barh(y, [perm[k][0] for k in names], xerr=[perm[k][1] for k in names], color=MAIN, height=0.6,
                 error_kw={"ecolor": INK2, "capsize": 3})  # fmt: skip
    axes[0].set_xlabel("Drop in MRR when the feature is shuffled (permutation)")
    axes[0].set_yticks(y, [FEATURE_EN.get(k, k) for k in names])
    axes[1].barh(y, [coef[k] for k in names], color=CMP, height=0.6)
    axes[1].axvline(0, color=INK2, linewidth=1)
    axes[1].set_xlabel("Logistic regression coefficient (standardised features)")
    fig.suptitle("Module B: which features the model relies on", fontsize=10, x=0.02, ha="left")
    save(fig, "b4_importance.png")


# ------------------------------------------------------------------------------------------ module C (Duy Anh)
EVAL_QUESTIONS = 44
LLMS = [("lightning", "Nemotron 3.5 Lightning 30B"), ("ultra", "Nemotron 3 Ultra 550B"), ("glm", "GLM-5.3 Flash (chosen)")]


def c1_llm_compare() -> None:
    evals = {k: load(f"assistant_eval_{k}.json") for k, _ in LLMS}
    y = np.arange(len(LLMS))
    fig, axes = plt.subplots(1, 2, figsize=(10, 2.9), sharey=True)
    acc, med, p90 = [], [], []
    for k, _ in LLMS:
        r = evals[k]["rows"]
        acc.append(sum(bool(x.get("intent_ok")) for x in r) / EVAL_QUESTIONS)
        t = sorted(x["time_s"] for x in r if x["status"] == 200)
        med.append(statistics.median(t))
        p90.append(t[int(0.9 * (len(t) - 1))])
    colors = [MAIN if k == "glm" else CMP for k, _ in LLMS]
    axes[0].barh(y, acc, color=colors, height=0.6)
    for yy, v in zip(y, acc, strict=True):
        axes[0].text(v + 0.01, yy - 0.08, f"{v:.0%}", fontsize=8, color=INK2)
    axes[0].set_xlim(0, 1.12)
    axes[0].set_xlabel("Questions whose intent was understood / 44")
    axes[0].set_yticks(y, [lab for _, lab in LLMS])
    for yy, a, b, c in zip(y, med, p90, colors, strict=True):
        axes[1].plot([a, b], [yy, yy], color=c, linewidth=2)
        axes[1].plot(a, yy, "o", color=c, markersize=8)
        axes[1].plot(b, yy, "o", markerfacecolor="white", markeredgecolor=c, markeredgewidth=2, markersize=8)
        axes[1].text(a, yy + 0.22, f"{a:.1f}", fontsize=8, color=INK2, ha="center")
        axes[1].text(b, yy + 0.22, f"{b:.1f}", fontsize=8, color=INK2, ha="center")
    axes[1].set_xlim(0, max(p90) * 1.15)
    axes[1].set_ylim(-0.6, len(LLMS) - 0.3)
    axes[1].set_xlabel("Seconds per question: ● median, ○ p90")
    fig.suptitle("Module C: three LLMs on the 44-question test set, no fallback model", fontsize=10, x=0.02, ha="left")
    save(fig, "c1_llm_compare.png")


def c2_intent_models() -> None:
    res, ft, llm = (load(f"intent/{f}.json") for f in ("results", "finetune", "llm_router"))
    k, s = res["ket_qua"], llm["tom_tat"]
    rows = [
        ("Keyword rules", k["luat_tu_khoa"]["accuracy"]),
        ("Naive Bayes", k["naive_bayes"]["accuracy"]),
        ("MLP", k["mlp"]["accuracy"]),
        ("Logistic regression", k["logistic_regression"]["accuracy"]),
        ("Linear SVM", k["linear_svm"]["accuracy"]),
        ("Fine-tuned transformer", statistics.mean(r["accuracy"] for r in ft["chay"])),
        ("LLM router (deployed)", s["dung"] / s["tong"]),
    ]
    fig, axes = plt.subplots(1, 2, figsize=(10, 3.2), gridspec_kw={"width_ratios": [1.25, 1]})
    y = np.arange(len(rows))
    axes[0].barh(y, [v for _, v in rows], color=[CMP] * (len(rows) - 1) + [MAIN], height=0.62)
    for yy, (_, v) in zip(y, rows, strict=True):
        axes[0].text(v + 0.01, yy, f"{v + 1e-9:.1%}", fontsize=8, color=INK2, va="center")
    axes[0].set_yticks(y, [n for n, _ in rows])
    axes[0].set_xlim(0, 1.12)
    axes[0].set_xlabel(f"Test accuracy, {s['tong']} questions, 12 intents")
    curve = res["duong_hoc"]
    axes[1].plot([c["n_train"] for c in curve], [c["cv_macro_f1"] for c in curve], "-o", color=CMP, label="Cross-validation")
    axes[1].plot(
        res["du_lieu"]["train"]["con_lai"], k["linear_svm"]["macro_f1"], "X", color=MAIN, markersize=10, label="Test set"
    )
    axes[1].set_ylim(0, 1)
    axes[1].set_xlabel("Training questions (linear SVM)")
    axes[1].set_ylabel("Macro-F1")
    axes[1].legend(loc="lower right", fontsize=8)
    fig.tight_layout()
    save(fig, "c2_intent_models.png")


def main() -> None:
    a1_cluster1()
    a2_calorie()
    a3_openvocab_mushroom()
    res, an, cmp = load("pantry_match/results.json"), load("pantry_match/analysis.json"), load(
        "pantry_match/model_compare.json"
    )
    b1_families(res, cmp)
    b2_methods(res)
    b3_learning_curve(res, an)
    b4_importance(res, an)
    c1_llm_compare()
    c2_intent_models()
    print("figures →", OUT)


if __name__ == "__main__":
    main()
