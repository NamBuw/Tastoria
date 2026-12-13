"""Huấn luyện và đánh giá module A trên nhiều seed, xuất mô hình chạy thật (``serving.json``) và tệp đối chiếu
(``golden.json``) để backend kiểm tra mình tính đúng như ``ml``.

Chạy từ gốc repo::

    uv run --package tastoria-ml python -m tastoria_ml.pantry_match.run
    PYTHONPATH=ml/src python -m tastoria_ml.pantry_match.run --pantry "cà chua,hành lá,trứng gà,thịt lợn xay tươi"

Quy trình (mỗi seed: chia món đích mới + tủ lạnh mô phỏng mới):
  1. chia món đích train / dev / test (60 / 20 / 20); ứng viên xếp hạng luôn là cả kho;
  2. trên dev chọn: bộ đặc trưng (đủ / bỏ ``so_nguyen_lieu`` — cột này có thể chỉ học thói quen của bộ mô phỏng),
     C của Logistic Regression, cấu hình Gradient Boosting — lựa chọn lấy theo MRR dev TRUNG BÌNH qua các seed;
  3. test chỉ chạy một lần với lựa chọn đã chốt: tập chuẩn + hai tập khó (nhiều đồ nhiễu; không bỏ nguyên liệu nào);
  4. mô hình chạy thật: lựa chọn đã chốt, huấn luyện lại trên train + dev của seed đầu.

Phương pháp: S0 đếm % (app hiện tại) · S1 % có trọng số IDF · S2 S1 + đồ thay (Lớp 1) · S3 Logistic Regression (Lớp 2)
· S3_khong_thay (tắt Lớp 1) · S3_uu_tien_du_do (S3 + luật hiển thị: món đủ đồ đứng trước) · S4 Gradient Boosting.
Mọi phương pháp cùng bỏ món không có nguyên liệu nào trong tủ (không phải "gần nấu được").
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler

from tastoria_ml.kb.recipe_table import REPO, load_rows, load_staples
from tastoria_ml.pantry_match import metrics as M
from tastoria_ml.pantry_match.features import FEATURES, feature_matrix, idf_table
from tastoria_ml.pantry_match.simulate import Simulator, split_recipes
from tastoria_ml.pantry_match.substitutes import SubstitutionTable

SEEDS = (20261213, 20261214, 20261215, 20261216, 20261217)
OUT_DIR = REPO / "data" / "processed" / "pantry_match"
N_HARD, N_RANDOM = 15, 15  # mẫu âm cho mỗi truy vấn huấn luyện
C_GRID = (0.003, 0.01, 0.03, 0.1, 0.3, 1.0)
GBDT_GRID = (
    {"max_iter": 100, "max_leaf_nodes": 7, "learning_rate": 0.1},
    {"max_iter": 200, "max_leaf_nodes": 15, "learning_rate": 0.05},
    {"max_iter": 300, "max_leaf_nodes": 31, "learning_rate": 0.05},
)
NEVER_MODEL = ("ti_le_co", "ti_le_co_idf")  # trùng thông tin với ti_le_co_idf_thay, làm hệ số khó đọc
VARIANTS = {
    "day_du": [f for f in FEATURES if f not in NEVER_MODEL],
    "bo_so_nguyen_lieu": [f for f in FEATURES if f not in (*NEVER_MODEL, "so_nguyen_lieu")],
}
HARD_SETS = {
    "nhieu_do_nhieu": {"noise_range": (10, 18)},
    "khong_bo_nguyen_lieu": {"drop_p": (1.0, 0.0, 0.0)},
}
COVERED = FEATURES.index("ti_le_co_idf_thay")
MISSING = [FEATURES.index(f) for f in ("thieu_chinh", "thieu_phu", "thieu_gia_vi")]


# ---------------------------------------------------------------- scoring rules shared by every method


def eligible(x: np.ndarray) -> np.ndarray:
    """Món có ít nhất một nguyên liệu trong tủ (có hoặc thay được)."""
    return x[:, COVERED] > 0


def fully_covered(x: np.ndarray) -> np.ndarray:
    return x[:, MISSING].sum(axis=1) == 0


def masked(fn):
    return lambda x: np.where(eligible(x), fn(x), -np.inf)


def tiered(fn):
    """Luật hiển thị: món đủ đồ trước, trong mỗi nhóm xếp theo điểm mô hình."""

    def score(x):
        raw = fn(x)
        span = float(np.ptp(raw)) + 1.0
        return np.where(eligible(x), raw + fully_covered(x) * span * 10, -np.inf)

    return score


# ---------------------------------------------------------------- data


def build(queries, rows, subs, idf):
    pos = {r.slug: i for i, r in enumerate(rows)}
    return [(feature_matrix(rows, q.pantry, subs, idf)[0], pos[q.target]) for q in queries]


def training_set(blocks, rng):
    xs, ys = [], []
    for x, t in blocks:
        order = np.argsort(-x[:, COVERED], kind="stable")  # mẫu âm khó: điểm S2 cao nhất
        hard = [i for i in order[: N_HARD + 1] if i != t][:N_HARD]
        rest = np.setdiff1d(np.arange(len(x)), np.array([t, *hard]))
        rand = rng.choice(rest, size=N_RANDOM, replace=False)
        idx = [t, *hard, *rand]
        xs.append(x[idx])
        ys.append([1] + [0] * (len(idx) - 1))
    return np.vstack(xs), np.concatenate(ys)


# ---------------------------------------------------------------- models


def cols(variant: str) -> list[int]:
    return [FEATURES.index(f) for f in VARIANTS[variant]]


def fit_lr(x, y, variant, c):
    idx = cols(variant)
    sc = StandardScaler().fit(x[:, idx])
    lr = LogisticRegression(C=c, max_iter=5000, class_weight="balanced").fit(sc.transform(x[:, idx]), y)
    return idx, sc, lr


def lr_fn(model):
    idx, sc, lr = model
    return lambda x: lr.decision_function(sc.transform(x[:, idx]))


def fit_gb(x, y, variant, cfg, seed):
    idx = cols(variant)
    return idx, HistGradientBoostingClassifier(random_state=seed, **cfg).fit(x[:, idx], y)


def gb_fn(model):
    idx, gb = model
    return lambda x: gb.predict_proba(x[:, idx])[:, 1]


def evaluate(blocks, score_fn):
    stats = [M.rank_stats(score_fn(x), t) for x, t in blocks]
    rr = np.array([M.expected_rr(g, tie) for g, tie in stats])
    r10 = np.array([M.expected_recall_at(g, tie, 10) for g, tie in stats])
    return M.summarize(stats), rr, r10


# ---------------------------------------------------------------- one seed


def prepare(seed, rows, subs, no_subs, idf, per_recipe):
    train_r, dev_r, test_r = split_recipes(rows, seed)
    sim = Simulator(rows, subs, seed)
    q_train, q_dev, q_test = (sim.queries(s, per_recipe) for s in (train_r, dev_r, test_r))
    data = {
        "n": {"train": len(q_train), "dev": len(q_dev), "test": len(q_test)},
        "train": build(q_train, rows, subs, idf),
        "dev": build(q_dev, rows, subs, idf),
        "test": build(q_test, rows, subs, idf),
        "test_khong_thay": build(q_test, rows, no_subs, idf),
    }
    for name, kw in HARD_SETS.items():
        hard = Simulator(rows, subs, seed + 1000, **kw).queries(test_r, per_recipe)
        data[f"test_{name}"] = build(hard, rows, subs, idf)
    x, y = training_set(data["train"], np.random.default_rng(seed))
    data["xy"] = (x, y)
    return data


def dev_scores(data, seed):
    x, y = data["xy"]
    lr = {(v, c): evaluate(data["dev"], masked(lr_fn(fit_lr(x, y, v, c))))[0]["mrr"] for v in VARIANTS for c in C_GRID}
    gb = {
        (v, i): evaluate(data["dev"], masked(gb_fn(fit_gb(x, y, v, cfg, seed))))[0]["mrr"]
        for v in VARIANTS
        for i, cfg in enumerate(GBDT_GRID)
    }
    return lr, gb


def test_scores(data, seed, lr_pick, gb_pick):
    x, y = data["xy"]
    lr = fit_lr(x, y, *lr_pick)
    gb = fit_gb(x, y, gb_pick[0], GBDT_GRID[gb_pick[1]], seed)
    s3 = lr_fn(lr)
    methods = {
        "S0_dem_phan_tram": ("test", masked(lambda x: x[:, 0])),
        "S1_idf": ("test", masked(lambda x: x[:, 1])),
        "S2_idf_thay_the": ("test", masked(lambda x: x[:, 2])),
        "S3_logistic": ("test", masked(s3)),
        "S3_khong_thay": ("test_khong_thay", masked(s3)),
        "S3_uu_tien_du_do": ("test", tiered(s3)),
        "S4_gradient_boosting": ("test", masked(gb_fn(gb))),
    }
    for name in HARD_SETS:
        methods[f"S0_{name}"] = (f"test_{name}", masked(lambda x: x[:, 0]))
        methods[f"S3_{name}"] = (f"test_{name}", masked(s3))
    out, per_query = {}, {}
    for name, (split, fn) in methods.items():
        out[name], rr, r10 = evaluate(data[split], fn)
        per_query[name] = (rr, r10)
    coef = dict(zip(VARIANTS[lr_pick[0]], np.round(lr[2].coef_[0], 4).tolist(), strict=True))
    return out, per_query, coef


# ---------------------------------------------------------------- outputs


def mean_std(per_seed: list[dict[str, dict[str, float]]]) -> dict[str, dict[str, list[float]]]:
    out = {}
    for method in per_seed[0]:
        out[method] = {
            m: [round(float(np.mean([s[method][m] for s in per_seed])), 4), round(float(np.std([s[method][m] for s in per_seed])), 4)]
            for m in per_seed[0][method]
        }
    return out


def serving_payload(model, variant, c, staples, test_summary, idf, n_recipes):
    idx, sc, lr = model
    return {
        "kind": "pantry_match.serving.v1",
        "version": f"lr-{variant}-C{c}-n{n_recipes}",
        "features": VARIANTS[variant],
        "mean": sc.mean_.round(8).tolist(),
        "scale": sc.scale_.round(8).tolist(),
        "coef": lr.coef_[0].round(8).tolist(),
        "intercept": round(float(lr.intercept_[0]), 8),
        "idf_table": {
            "formula": "log(N / df) + 1; N = KB recipes, df = recipes whose required (non-staple, non-optional) lines use it",
            "n_recipes": n_recipes,
            "unseen": round(float(np.log(n_recipes) + 1.0), 8),
            "by_name": {k: round(v, 8) for k, v in sorted(idf.items())},
        },
        "rules": [
            "a line counts as have when its ingredient is in the pantry, else as substituted when a substitution pair "
            "for the recipe's context (exact > slot > method > none, then score) has its substitute in the pantry and "
            "the same food group, else as missing",
            "recipes with nothing covered are not shown",
            "fully covered recipes (no missing line) come first, then by score",
        ],
        "staples_excluded": sorted(staples),
        "trained": {"C": c, "variant": variant, "test_mean_std_over_seeds": test_summary},
    }


def golden_payload(rows, subs, idf, model, pantries: dict[str, frozenset[str]], k: int = 40):
    """Đặc trưng và điểm của vài món cho vài tủ lạnh — backend dùng để kiểm tra mình tính giống hệt."""
    fn = lr_fn(model)
    cases = []
    for name, pantry in pantries.items():
        x, matches = feature_matrix(rows, pantry, subs, idf)
        s = fn(x)
        top = [i for i in np.argsort(-np.where(eligible(x), s, -np.inf)) if eligible(x)[i]][:k]
        cases.append(
            {
                "name": name,
                "pantry": sorted(pantry),
                "recipes": [
                    {
                        "slug": rows[i].slug,
                        "features": dict(zip(FEATURES, np.round(x[i], 8).tolist(), strict=True)),
                        "score": round(float(s[i]), 6),
                        "have": list(matches[i].have),
                        "substituted": [[a, b] for a, b, _ in matches[i].substituted],
                        "missing": list(matches[i].missing),
                    }
                    for i in top
                ],
            }
        )
    return {"kind": "pantry_match.golden.v1", "cases": cases}


def demo(pantry, rows, subs, idf, model, top: int = 5) -> None:
    x, matches = feature_matrix(rows, pantry, subs, idf)
    s0, s3 = masked(lambda x: x[:, 0])(x), tiered(lr_fn(model))(x)
    print("\nTủ lạnh:", ", ".join(sorted(pantry)))
    for slot in ("man", "rau", "canh"):
        ids = [i for i, r in enumerate(rows) if r.slot == slot]
        print(f"\n== {slot}: hiện tại (đếm %)")
        for i in [i for i in sorted(ids, key=lambda i: -s0[i]) if np.isfinite(s0[i])][:top]:
            print(f"   {x[i, 0]:>4.0%}  {rows[i].name_vi}")
        print(f"== {slot}: module A")
        for i in [i for i in sorted(ids, key=lambda i: -s3[i]) if np.isfinite(s3[i])][:top]:
            m = matches[i]
            extra = []
            if m.substituted:
                extra.append("thay: " + ", ".join(f"{a}→{b}" for a, b, _ in m.substituted))
            if m.missing:
                extra.append("thiếu: " + ", ".join(m.missing))
            label = "Đủ đồ" if not m.missing else f"{x[i, COVERED]:.0%}"
            print(f"   {label:>6}  {rows[i].name_vi}   {' · '.join(extra)}")


DEMO_PANTRY = "cà chua,hành lá,rau muống,thịt lợn xay tươi,trứng gà"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, default=OUT_DIR)
    ap.add_argument("--per-recipe", type=int, default=5, help="số tủ lạnh mô phỏng cho mỗi món đích")
    ap.add_argument("--seeds", type=int, default=len(SEEDS), help="số seed (tối đa 5)")
    ap.add_argument("--pantry", type=str, default=None, help="tủ lạnh để xem thử, tên cách nhau bằng dấu phẩy")
    args = ap.parse_args(argv)

    t0 = time.time()
    rows = load_rows()
    subs, no_subs = SubstitutionTable.load(), SubstitutionTable.empty()
    idf = idf_table(rows)
    staples = load_staples()
    seeds = SEEDS[: max(1, min(args.seeds, len(SEEDS)))]

    datas, dev_lr, dev_gb = {}, [], []
    for seed in seeds:
        datas[seed] = prepare(seed, rows, subs, no_subs, idf, args.per_recipe)
        lr, gb = dev_scores(datas[seed], seed)
        dev_lr.append(lr)
        dev_gb.append(gb)
        print(f"seed {seed}: truy vấn {datas[seed]['n']} · {time.time() - t0:.0f}s")

    mean_lr = {k: float(np.mean([d[k] for d in dev_lr])) for k in dev_lr[0]}
    mean_gb = {k: float(np.mean([d[k] for d in dev_gb])) for k in dev_gb[0]}
    best = max(mean_lr.values())
    # Bộ đặc trưng gọn hơn được ưu tiên nếu kém không quá 0.003 MRR dev
    lr_pick = max(mean_lr, key=lambda k: (mean_lr[k] >= best - 0.003 and k[0] == "bo_so_nguyen_lieu", mean_lr[k]))
    gb_pick = max(mean_gb, key=mean_gb.get)

    per_seed, coefs, pooled = [], [], {}
    for seed in seeds:
        res, pq, coef = test_scores(datas[seed], seed, lr_pick, gb_pick)
        per_seed.append(res)
        coefs.append(coef)
        for name, arrs in pq.items():
            pooled.setdefault(name, []).append(arrs)
    summary = mean_std(per_seed)
    cat = {name: tuple(np.concatenate([a[i] for a in arrs]) for i in range(2)) for name, arrs in pooled.items()}
    boot = {
        "S3_minus_S0": {"mrr": M.paired_bootstrap(cat["S0_dem_phan_tram"][0], cat["S3_logistic"][0]),
                        "recall@10": M.paired_bootstrap(cat["S0_dem_phan_tram"][1], cat["S3_logistic"][1])},
        "S3_minus_S3_khong_thay": {"mrr": M.paired_bootstrap(cat["S3_khong_thay"][0], cat["S3_logistic"][0])},
        "S3_minus_S4": {"mrr": M.paired_bootstrap(cat["S4_gradient_boosting"][0], cat["S3_logistic"][0])},
    }

    # Mô hình chạy thật: lựa chọn đã chốt, huấn luyện lại trên train + dev của seed đầu
    d0 = datas[seeds[0]]
    x_dev, y_dev = training_set(d0["dev"], np.random.default_rng(seeds[0] + 1))
    x_all, y_all = np.vstack([d0["xy"][0], x_dev]), np.concatenate([d0["xy"][1], y_dev])
    final = fit_lr(x_all, y_all, *lr_pick)

    payload = {
        "seeds": list(seeds),
        "per_recipe": args.per_recipe,
        "n_recipes": len(rows),
        "n_queries_per_seed": d0["n"],
        "dev_selection": {
            "logistic": {f"{v}|C={c}": round(m, 4) for (v, c), m in mean_lr.items()},
            "gbdt": {f"{v}|cfg={i}": round(m, 4) for (v, i), m in mean_gb.items()},
            "picked_logistic": {"variant": lr_pick[0], "C": lr_pick[1]},
            "picked_gbdt": {"variant": gb_pick[0], "config": GBDT_GRID[gb_pick[1]]},
        },
        "test_mean_std_over_seeds": summary,
        "bootstrap_pooled_over_seeds": boot,
        "logistic_coef_per_seed": coefs,
        "final_coef": dict(zip(VARIANTS[lr_pick[0]], np.round(final[2].coef_[0], 4).tolist(), strict=True)),
    }
    demo_pantry = frozenset(DEMO_PANTRY.split(","))
    golden_pantries = {"demo": demo_pantry}
    for i, (x, t) in enumerate(d0["test"][:3]):
        golden_pantries[f"test_{i}"] = Simulator(rows, subs, seeds[0] + 7).query(rows[t]).pantry
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "results.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    (args.out / "serving.json").write_text(
        json.dumps(
            serving_payload(final, lr_pick[0], lr_pick[1], staples, summary["S3_uu_tien_du_do"], idf, len(rows)),
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    (args.out / "golden.json").write_text(
        json.dumps(golden_payload(rows, subs, idf, final, golden_pantries), ensure_ascii=False, indent=2), encoding="utf-8"
    )

    print(f"\nChọn trên dev (trung bình {len(seeds)} seed): LR {lr_pick} · GBDT {GBDT_GRID[gb_pick[1]]} ({gb_pick[0]})")
    print(f"{'phương pháp (test, mean ± std)':<34} {'R@1':>13} {'R@10':>13} {'MRR':>13}")
    for name, r in summary.items():
        f = lambda m: f"{r[m][0]:.3f}±{r[m][1]:.3f}"  # noqa: E731
        print(f"{name:<34} {f('recall@1'):>13} {f('recall@10'):>13} {f('mrr'):>13}")
    print("Bootstrap (gộp các seed):", json.dumps(boot, ensure_ascii=False))
    print("Hệ số mô hình chạy thật:", payload["final_coef"])
    print(f"→ {args.out}  ({time.time() - t0:.0f}s)")

    if args.pantry:
        demo(frozenset(x.strip() for x in args.pantry.split(",") if x.strip()) - staples, rows, subs, idf, final)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
