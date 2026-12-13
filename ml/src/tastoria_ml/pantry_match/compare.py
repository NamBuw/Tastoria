"""So sánh thêm các họ mô hình cho module A trên đúng dữ liệu và quy trình của ``run.py`` (báo cáo, mục "chọn mô hình").

Không ghi đè ``serving.json`` / ``golden.json``: mô hình chạy thật vẫn do ``run.py`` chọn. Mỗi họ mô hình chọn cấu hình
theo MRR dev TRUNG BÌNH qua 5 seed (cùng cách chia món đích, cùng tủ lạnh mô phỏng, cùng mẫu âm 15 khó + 15 ngẫu
nhiên), rồi chạy test một lần. Ghi ``data/processed/pantry_match/model_compare.json``.

    PYTHONPATH=ml/src python -m tastoria_ml.pantry_match.compare

XGBoost không có trong phụ thuộc của ``tastoria-ml``; cài riêng (``pip install xgboost``) để chạy họ đó.
"""

from __future__ import annotations

import argparse
import json
import time
import warnings
from pathlib import Path

import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.exceptions import ConvergenceWarning
from sklearn.linear_model import LogisticRegression
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler

from tastoria_ml.kb.recipe_table import load_rows
from tastoria_ml.pantry_match.features import idf_table
from tastoria_ml.pantry_match.run import OUT_DIR, SEEDS, cols, evaluate, masked, prepare
from tastoria_ml.pantry_match.substitutes import SubstitutionTable

VARIANT = "day_du"  # bộ 9 đặc trưng mà run.py đã chọn

# Mỗi họ: tên → danh sách cấu hình; hàm dựng mô hình nhận (cấu hình, seed). Lưới nhỏ, như run.py.
FAMILIES = {
    "logistic_regression": [{"C": c} for c in (0.003, 0.01, 0.03, 0.1, 0.3, 1.0)],
    "random_forest": [
        {"n_estimators": 300, "min_samples_leaf": 5, "max_features": "sqrt"},
        {"n_estimators": 300, "min_samples_leaf": 20, "max_features": "sqrt"},
        {"n_estimators": 300, "min_samples_leaf": 50, "max_features": 0.5},
    ],
    "hist_gradient_boosting": [
        {"max_iter": 100, "max_leaf_nodes": 7, "learning_rate": 0.1},
        {"max_iter": 200, "max_leaf_nodes": 15, "learning_rate": 0.05},
        {"max_iter": 300, "max_leaf_nodes": 31, "learning_rate": 0.05},
    ],
    "xgboost": [
        {"n_estimators": 200, "max_depth": 3, "learning_rate": 0.1},
        {"n_estimators": 400, "max_depth": 4, "learning_rate": 0.05},
        {"n_estimators": 600, "max_depth": 6, "learning_rate": 0.03},
    ],
    "mlp": [
        {"hidden_layer_sizes": (16,), "alpha": 1e-3},
        {"hidden_layer_sizes": (32, 16), "alpha": 1e-3},
        {"hidden_layer_sizes": (64, 32), "alpha": 1e-2},
    ],
}


def build(family: str, cfg: dict, seed: int):
    if family == "logistic_regression":
        return LogisticRegression(max_iter=5000, class_weight="balanced", **cfg)
    if family == "random_forest":
        return RandomForestClassifier(
            class_weight="balanced_subsample", n_jobs=-1, random_state=seed, **cfg
        )
    if family == "hist_gradient_boosting":
        return HistGradientBoostingClassifier(random_state=seed, **cfg)
    if family == "xgboost":
        from xgboost import XGBClassifier  # optional: not a dependency of tastoria-ml

        # 1 dương : 30 âm → scale_pos_weight 30 (tương đương class_weight="balanced"); subsample như bản thường dùng
        return XGBClassifier(
            scale_pos_weight=30.0,
            subsample=0.8,
            colsample_bytree=1.0,
            tree_method="hist",
            n_jobs=8,
            random_state=seed,
            **cfg,
        )
    # MLP: Adam, lr khởi tạo 1e-3, batch 256, tối đa 200 epoch, dừng sớm khi 10 epoch liền không cải thiện
    return MLPClassifier(
        learning_rate_init=1e-3,
        batch_size=256,
        max_iter=200,
        early_stopping=True,
        validation_fraction=0.1,
        n_iter_no_change=10,
        random_state=seed,
        **cfg,
    )


def fit(family: str, cfg: dict, x, y, seed: int):
    idx = cols(VARIANT)
    sc = StandardScaler().fit(x[:, idx])
    model = build(family, cfg, seed)
    t0 = time.perf_counter()
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", ConvergenceWarning)
        model.fit(sc.transform(x[:, idx]), y)
    fit_s = time.perf_counter() - t0
    if family == "logistic_regression":
        score = lambda m: model.decision_function(sc.transform(m[:, idx]))
    else:
        score = lambda m: model.predict_proba(sc.transform(m[:, idx]))[:, 1]
    extra = {"epochs": int(model.n_iter_)} if family == "mlp" else {}
    return score, fit_s, extra


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", type=Path, default=OUT_DIR / "model_compare.json")
    ap.add_argument("--seeds", type=int, default=len(SEEDS))
    args = ap.parse_args(argv)

    t0 = time.time()
    rows = load_rows()
    subs, no_subs = SubstitutionTable.load(), SubstitutionTable.empty()
    idf = idf_table(rows)
    seeds = SEEDS[: max(1, min(args.seeds, len(SEEDS)))]
    datas = {s: prepare(s, rows, subs, no_subs, idf, 5) for s in seeds}
    print(f"dữ liệu: {time.time() - t0:.0f}s", flush=True)

    dev: dict[str, list[list[float]]] = {
        f: [[] for _ in cfgs] for f, cfgs in FAMILIES.items()
    }
    for s in seeds:
        x, y = datas[s]["xy"]
        for fam, cfgs in FAMILIES.items():
            for i, cfg in enumerate(cfgs):
                score, _, _ = fit(fam, cfg, x, y, s)
                dev[fam][i].append(evaluate(datas[s]["dev"], masked(score))[0]["mrr"])
        print(f"dev seed {s}: {time.time() - t0:.0f}s", flush=True)

    out: dict[str, dict] = {"seeds": list(seeds), "variant": VARIANT, "families": {}}
    for fam, cfgs in FAMILIES.items():
        means = [float(np.mean(v)) for v in dev[fam]]
        pick = int(np.argmax(means))
        tests, fits, lat, extras = [], [], [], []
        for s in seeds:
            x, y = datas[s]["xy"]
            score, fit_s, extra = fit(fam, cfgs[pick], x, y, s)
            res = evaluate(datas[s]["test"], masked(score))[0]
            blocks = datas[s]["test"][:100]
            t1 = time.perf_counter()
            for xb, _ in blocks:
                score(xb)
            lat.append((time.perf_counter() - t1) / len(blocks) * 1000)
            tests.append(res)
            fits.append(fit_s)
            extras.append(extra)
        keys = tests[0].keys()
        out["families"][fam] = {
            "grid": [
                {**c, "hidden_layer_sizes": list(c["hidden_layer_sizes"])}
                if "hidden_layer_sizes" in c
                else c
                for c in cfgs
            ],
            "dev_mrr_mean": [round(m, 4) for m in means],
            "picked": pick,
            "test_mean_std": {
                k: [
                    round(float(np.mean([t[k] for t in tests])), 4),
                    round(float(np.std([t[k] for t in tests])), 4),
                ]
                for k in keys
            },
            "fit_seconds_mean": round(float(np.mean(fits)), 2),
            "score_ms_per_query_569_recipes": round(float(np.mean(lat)), 3),
            **({"epochs_run": [e["epochs"] for e in extras]} if fam == "mlp" else {}),
        }
        print(fam, out["families"][fam]["test_mean_std"].get("mrr"), flush=True)
    args.out.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"→ {args.out} · {time.time() - t0:.0f}s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
