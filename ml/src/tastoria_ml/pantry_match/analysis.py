"""Phân tích bổ sung cho báo cáo module A, với lựa chọn ĐÃ CHỐT trên dev (đọc từ ``results.json``; không chọn lại).

Chạy sau ``run`` (từ gốc repo)::

    uv run --package tastoria-ml python -m tastoria_ml.pantry_match.analysis

Ghi ``data/processed/pantry_match/analysis.json``:
  1. ``phan_loai``      LR / GBDT nhìn như bộ phân loại nhị phân trên cặp (tủ, món) của test: 1 món đích + 15 mẫu âm khó
                        + 15 mẫu âm ngẫu nhiên mỗi truy vấn. ROC-AUC, accuracy, balanced accuracy ở ngưỡng 0,5, kèm mốc
                        "đoán tất cả là âm" — accuracy thô dễ gây hiểu lầm vì tỉ lệ 1 : 30.
  2. ``duong_hoc``      MRR test theo số món đích dùng để huấn luyện (10–100 % tập train).
  3. ``theo_nhom``      MRR / R@1 của S0 và S3 theo: số nguyên liệu bị bỏ (0/1/2), có đổi sang đồ thay hay không, loại
                        món (mặn / rau / canh).
  4. ``hoan_vi``        độ quan trọng hoán vị: MRR giảm bao nhiêu khi xáo một đặc trưng giữa các món của cùng truy vấn.
  5. ``khac_dem``       S3 khác phép đếm "% đồ" ở đâu: tỉ lệ truy vấn có top-1 khác, độ trùng top-10.
"""

from __future__ import annotations

import json
import time
from collections import defaultdict

import numpy as np
from sklearn.metrics import accuracy_score, balanced_accuracy_score, roc_auc_score

from tastoria_ml.kb.recipe_table import load_rows
from tastoria_ml.pantry_match import metrics as M
from tastoria_ml.pantry_match.features import FEATURES, idf_table
from tastoria_ml.pantry_match.run import (
    GBDT_GRID,
    OUT_DIR,
    SEEDS,
    VARIANTS,
    build,
    evaluate,
    fit_gb,
    fit_lr,
    lr_fn,
    masked,
    training_set,
)
from tastoria_ml.pantry_match.simulate import Simulator, split_recipes
from tastoria_ml.pantry_match.substitutes import SubstitutionTable

FRACTIONS = (0.1, 0.25, 0.5, 0.75, 1.0)


def _pairs(blocks, seed):
    """Tập cặp test cùng cách lấy mẫu âm như lúc huấn luyện (seed khác)."""
    return training_set(blocks, np.random.default_rng(seed + 99))


def _clf(x, y, model_fn_proba):
    p = model_fn_proba(x)
    pred = (p >= 0.5).astype(int)
    return {
        "roc_auc": roc_auc_score(y, p),
        "accuracy": accuracy_score(y, pred),
        "balanced_accuracy": balanced_accuracy_score(y, pred),
        "recall_lop_duong": float(pred[y == 1].mean()),
        "dung_lop_am": float(1 - pred[y == 0].mean()),
    }


def _proba_lr(model):
    idx, sc, lr = model
    return lambda z: lr.predict_proba(sc.transform(z[:, idx]))[:, 1]


def _proba_gb(model):
    idx, gb = model
    return lambda z: gb.predict_proba(z[:, idx])[:, 1]


def _group_scores(blocks, queries, rows, fn):
    stats = [M.rank_stats(fn(x), t) for x, t in blocks]
    keys = defaultdict(list)
    for (g, tie), q, (_, t) in zip(stats, queries, blocks, strict=True):
        rr, r1 = M.expected_rr(g, tie), M.expected_recall_at(g, tie, 1)
        keys[f"bo_{len(q.dropped)}_nguyen_lieu"].append((rr, r1))
        keys["co_doi_do_thay" if q.swapped else "khong_doi_do_thay"].append((rr, r1))
        keys[f"loai_{rows[t].slot}"].append((rr, r1))
    return {
        k: (
            float(np.mean([a for a, _ in v])),
            float(np.mean([b for _, b in v])),
            len(v),
        )
        for k, v in keys.items()
    }


def _permutation(blocks, fn, cols, rng):
    base = evaluate(blocks, fn)[0]["mrr"]
    out = {}
    for name in cols:
        j = FEATURES.index(name)
        shuffled = []
        for x, t in blocks:
            x2 = x.copy()
            x2[:, j] = rng.permutation(x2[:, j])
            shuffled.append((x2, t))
        out[name] = base - evaluate(shuffled, fn)[0]["mrr"]
    return out


def _vs_count(blocks, s3):
    diff_top1, overlap = [], []
    for x, _ in blocks:
        a, b = masked(lambda z: z[:, 0])(x), s3(x)
        rng_tie = (
            np.random.default_rng(0).random(len(x)) * 1e-9
        )  # hòa điểm ở phép đếm: xếp ngẫu nhiên
        top_a, top_b = np.argsort(-(a + rng_tie))[:10], np.argsort(-b)[:10]
        diff_top1.append(top_a[0] != top_b[0])
        overlap.append(len(set(top_a) & set(top_b)) / 10)
    return float(np.mean(diff_top1)), float(np.mean(overlap))


def main() -> int:
    t0 = time.time()
    res = json.loads((OUT_DIR / "results.json").read_text(encoding="utf-8"))
    pick = res["dev_selection"]
    lr_pick = (pick["picked_logistic"]["variant"], pick["picked_logistic"]["C"])
    gb_variant, gb_cfg = pick["picked_gbdt"]["variant"], pick["picked_gbdt"]["config"]
    per_recipe = res["per_recipe"]
    rows = load_rows()
    subs = SubstitutionTable.load()
    idf = idf_table(rows)

    clf, curve, groups, perm, vs = (
        defaultdict(list),
        defaultdict(list),
        defaultdict(list),
        defaultdict(list),
        [],
    )
    for seed in SEEDS[: len(res["seeds"])]:
        train_r, dev_r, test_r = split_recipes(rows, seed)
        sim = Simulator(
            rows, subs, seed
        )  # cùng thứ tự gọi như run.prepare → cùng truy vấn
        q_train, _q_dev, q_test = (
            sim.queries(s, per_recipe) for s in (train_r, dev_r, test_r)
        )
        b_train, b_test = (
            build(q_train, rows, subs, idf),
            build(q_test, rows, subs, idf),
        )
        x, y = training_set(b_train, np.random.default_rng(seed))
        lr = fit_lr(x, y, *lr_pick)
        gb = fit_gb(x, y, gb_variant, gb_cfg, seed)
        s3 = masked(lr_fn(lr))

        xt, yt = _pairs(b_test, seed)
        clf["S3_logistic"].append(_clf(xt, yt, _proba_lr(lr)))
        clf["S4_gradient_boosting"].append(_clf(xt, yt, _proba_gb(gb)))
        clf["doan_tat_ca_am"].append(
            {"roc_auc": 0.5, "accuracy": float((yt == 0).mean()), "balanced_accuracy": 0.5,
             "recall_lop_duong": 0.0, "dung_lop_am": 1.0}
        )  # fmt: skip

        for frac in FRACTIONS:
            k = max(1, round(len(train_r) * frac)) * per_recipe
            xs, ys = training_set(b_train[:k], np.random.default_rng(seed))
            curve[frac].append(
                evaluate(b_test, masked(lr_fn(fit_lr(xs, ys, *lr_pick))))[0]["mrr"]
            )

        for name, fn in (
            ("S0_dem_phan_tram", masked(lambda z: z[:, 0])),
            ("S3_logistic", s3),
        ):
            for key, val in _group_scores(b_test, q_test, rows, fn).items():
                groups[(name, key)].append(val)
        for name, d in _permutation(
            b_test, s3, VARIANTS[lr_pick[0]], np.random.default_rng(seed)
        ).items():
            perm[name].append(d)
        vs.append(_vs_count(b_test, s3))
        print(f"seed {seed} · {time.time() - t0:.0f}s", flush=True)

    ms = lambda v: [round(float(np.mean(v)), 4), round(float(np.std(v)), 4)]
    out = {
        "ghi_chu": "mean ± std qua các seed; lựa chọn mô hình lấy từ results.json (đã chốt trên dev)",
        "seeds": res["seeds"],
        "lua_chon": {"logistic": lr_pick, "gbdt": [gb_variant, gb_cfg]},
        "phan_loai": {
            "mo_ta": "cặp (tủ, món) của test: 1 dương + 15 âm khó + 15 âm ngẫu nhiên mỗi truy vấn; ngưỡng 0,5",
            **{
                name: {k: ms([r[k] for r in rs]) for k in rs[0]}
                for name, rs in clf.items()
            },
        },
        "duong_hoc": {
            "mo_ta": "MRR test của S3 khi chỉ dùng một phần món đích của train",
            **{f"{int(f * 100)}%": ms(v) for f, v in curve.items()},
        },
        "theo_nhom": {
            f"{name}|{key}": {
                "mrr": ms([v[0] for v in vals]),
                "recall@1": ms([v[1] for v in vals]),
                "so_truy_van_moi_seed": round(float(np.mean([v[2] for v in vals])), 1),
            }
            for (name, key), vals in sorted(groups.items())
        },
        "hoan_vi": {
            "mo_ta": "MRR test giảm khi xáo một đặc trưng giữa các món trong cùng truy vấn (lớn = mô hình dựa nhiều)",
            **{
                k: ms(v)
                for k, v in sorted(perm.items(), key=lambda kv: -np.mean(kv[1]))
            },
        },
        "khac_dem": {
            "ti_le_top1_khac_S0": ms([a for a, _ in vs]),
            "do_trung_top10_voi_S0": ms([b for _, b in vs]),
        },
        "ten_cau_hinh_gbdt": GBDT_GRID.index(gb_cfg) if gb_cfg in GBDT_GRID else None,
    }
    (OUT_DIR / "analysis.json").write_text(
        json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(json.dumps(out, ensure_ascii=False, indent=1))
    print(f"→ {OUT_DIR / 'analysis.json'} ({time.time() - t0:.0f}s)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
