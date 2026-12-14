"""Simplest-alternative check for module B (dish ranking): hand-written rules versus the learned ranker.

The parsimony question is whether learning is needed at all. Three rule families, weights tuned on DEV with the same
protocol as the logistic regression (mean dev MRR over the 5 seeds), then run once on TEST:

    role rule   S2 - a * missing_main - b * missing_side - c * missing_seasoning
    count rule  matched - k * missing + S2            (matched = required ingredients present or substituted)
    size rule   S2 + d * n_ingredients - a * missing_main - b * missing_side - c * missing_seasoning

Also runs the logistic regression without n_ingredients, the feature that the simulator could inflate.
Writes ``data/processed/pantry_match/rule_baseline.json``. Does not touch ``serving.json``.

    PYTHONPATH=ml/src python -m tastoria_ml.pantry_match.rule_baseline
"""

from __future__ import annotations

import itertools
import json
import time

import numpy as np

from tastoria_ml.kb.recipe_table import load_rows
from tastoria_ml.pantry_match import metrics as M
from tastoria_ml.pantry_match.features import FEATURES, idf_table
from tastoria_ml.pantry_match.run import HARD_SETS, OUT_DIR, SEEDS, evaluate, fit_lr, lr_fn, masked, prepare
from tastoria_ml.pantry_match.substitutes import SubstitutionTable

S2, SIZE = FEATURES.index("ti_le_co_idf_thay"), FEATURES.index("so_nguyen_lieu")
MISS = [FEATURES.index(f) for f in ("thieu_chinh", "thieu_phu", "thieu_gia_vi")]
PEN = (0.0, 0.01, 0.02, 0.05, 0.1, 0.25, 0.5)


def role_rule(w):
    return lambda x: x[:, S2] - x[:, MISS] @ np.array(w)


def count_rule(w):
    (k,) = w

    def score(x):
        missing = x[:, MISS].sum(axis=1)
        return x[:, SIZE] - missing - k * missing + x[:, S2]

    return score


def size_rule(w):
    return lambda x: x[:, S2] + w[0] * x[:, SIZE] - x[:, MISS] @ np.array(w[1:])


FAMILIES = {
    "role_rule": (role_rule, list(itertools.product(PEN, repeat=3))),
    "count_rule": (count_rule, [(k,) for k in (0.0, 0.25, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 4.0, 6.0)]),
    # one weight for size, then the same penalty grid for each role
    "size_rule": (size_rule, list(itertools.product((0.02, 0.05, 0.1, 0.2), *[(0.05, 0.1, 0.2, 0.4, 0.8)] * 3))),
}


def main() -> int:
    t0 = time.time()
    rows = load_rows()
    subs, no_subs = SubstitutionTable.load(), SubstitutionTable.empty()
    idf = idf_table(rows)
    datas = {s: prepare(s, rows, subs, no_subs, idf, 5) for s in SEEDS}
    print(f"data · {time.time() - t0:.0f}s", flush=True)

    best, dev_info = {}, {}
    for name, (fn, grid) in FAMILIES.items():
        score = {w: np.mean([evaluate(datas[s]["dev"], masked(fn(w)))[0]["mrr"] for s in SEEDS]) for w in grid}
        top = sorted(score.items(), key=lambda t: -t[1])[:5]
        best[name] = top[0][0]
        dev_info[name] = {
            "grid_size": len(grid),
            "weights": list(top[0][0]),
            "dev_mrr": round(float(top[0][1]), 4),
            "top5": [[list(w), round(float(m), 4)] for w, m in top],
        }
        print(name, dev_info[name], f"{time.time() - t0:.0f}s", flush=True)

    splits = ["test", *(f"test_{n}" for n in HARD_SETS)]
    res: dict = {}
    rr: dict = {}
    for s in SEEDS:
        x, y = datas[s]["xy"]
        methods = {name: FAMILIES[name][0](best[name]) for name in FAMILIES}
        methods["lr"] = lr_fn(fit_lr(x, y, "day_du", 0.01))
        methods["lr_without_n_ingredients"] = lr_fn(fit_lr(x, y, "bo_so_nguyen_lieu", 0.01))
        methods["s0"] = lambda z: z[:, 0]
        methods["s2"] = lambda z: z[:, S2]
        for split in splits:
            for name, fn in methods.items():
                summary, r, _ = evaluate(datas[s][split], masked(fn))
                res.setdefault(split, {}).setdefault(name, []).append(summary)
                rr.setdefault((split, name), []).append(r)

    out = {
        "description": "Hand-written rules (weights tuned on dev) vs logistic regression C=0.01, same data and protocol",
        "dev": dev_info,
        "test": {
            split: {
                name: {k: [round(float(np.mean(v := [p[k] for p in ps])), 4), round(float(np.std(v)), 4)] for k in ps[0]}
                for name, ps in d.items()
            }
            for split, d in res.items()
        },
        "lr_minus_mrr": {
            split: {
                name: M.paired_bootstrap(np.concatenate(rr[split, name]), np.concatenate(rr[split, "lr"]))
                for name in (*FAMILIES, "lr_without_n_ingredients", "s2")
            }
            for split in splits
        },
        "seconds": round(time.time() - t0, 1),
    }
    (OUT_DIR / "rule_baseline.json").write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({k: out[k] for k in ("test", "lr_minus_mrr")}, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
