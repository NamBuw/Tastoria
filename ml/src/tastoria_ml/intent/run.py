"""Huấn luyện bộ phân loại 12 ý định và chấm trên tập test viết tay (tác giả khác với tập train).

Quy trình (đặt trước khi chạy): chọn cấu hình theo macro-F1 trung bình của kiểm chứng chéo 5 phần trên train (phần chia
theo lời gọi LLM), huấn luyện lại trên toàn bộ train, chấm test đúng một lần. Mốc so sánh: nhãn phổ biến nhất và luật từ
khóa viết tay. Không đụng tới app: router chạy thật vẫn là LLM.

    uv run python -m tastoria_ml.intent.run

Ghi ``data/processed/intent/results.json``.
"""

from __future__ import annotations

import json
import time
import warnings
from collections import Counter

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.naive_bayes import ComplementNB
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import FeatureUnion, Pipeline
from sklearn.svm import LinearSVC

from tastoria_ml.intent import rules
from tastoria_ml.intent.data import DIR, load_scenarios, load_test, load_train, strip_accents
from tastoria_ml.intent.labels import LABELS

SEED = 0
FOLDS = 5
CURVE = (0.1, 0.2, 0.4, 0.6, 0.8, 1.0)
FAMILIES: dict[str, list[dict]] = {
    "naive_bayes": [{"alpha": a} for a in (0.1, 0.3, 1.0)],
    "logistic_regression": [{"C": c} for c in (1.0, 3.0, 10.0, 30.0)],
    "linear_svm": [{"C": c} for c in (0.1, 0.3, 1.0, 3.0)],
    "mlp": [{"hidden_layer_sizes": (64,), "alpha": a} for a in (1e-4, 1e-2)],
}
FEATURES = ("tu", "ky_tu", "tu_ky_tu")  # từ 1–2 gram; cụm 2–5 ký tự; cả hai


def features(kind: str) -> FeatureUnion:
    """TF-IDF trên chữ đã bỏ dấu: một phần câu gõ không dấu, và "tôi"/"toi" phải là một."""
    word = TfidfVectorizer(
        preprocessor=strip_accents, token_pattern=r"\w+", ngram_range=(1, 2), sublinear_tf=True, min_df=2
    )
    char = TfidfVectorizer(
        preprocessor=strip_accents, analyzer="char_wb", ngram_range=(2, 5), sublinear_tf=True, min_df=2
    )
    parts = {"tu": [("w", word)], "ky_tu": [("c", char)], "tu_ky_tu": [("w", word), ("c", char)]}
    return FeatureUnion(parts[kind])


def build(family: str, cfg: dict, feat: str, seed: int = SEED) -> Pipeline:
    model = {
        "naive_bayes": lambda: ComplementNB(**cfg),
        "logistic_regression": lambda: LogisticRegression(max_iter=3000, **cfg),
        "linear_svm": lambda: LinearSVC(random_state=seed, **cfg),
        "mlp": lambda: MLPClassifier(early_stopping=True, max_iter=200, random_state=seed, **cfg),
    }[family]()
    return Pipeline([("tfidf", features(feat)), ("model", model)])


def scores(y, p) -> dict[str, float]:
    return {
        "accuracy": round(float(accuracy_score(y, p)), 4),
        "macro_f1": round(float(f1_score(y, p, average="macro", labels=LABELS, zero_division=0)), 4),
    }


def wilson(k: int, n: int, z: float = 1.96) -> list[float]:
    p = k / n
    c, h = p + z * z / (2 * n), z * ((p * (1 - p) / n + z * z / (4 * n * n)) ** 0.5)
    return [round((c - h) / (1 + z * z / n), 4), round((c + h) / (1 + z * z / n), 4)]


def paired_bootstrap(y, a, b, n: int = 10_000) -> list[float]:
    """Khoảng 95% của accuracy(a) − accuracy(b), lấy mẫu lại theo câu."""
    d = (np.asarray(a) == np.asarray(y)).astype(float) - (np.asarray(b) == np.asarray(y)).astype(float)
    idx = np.random.default_rng(SEED).integers(0, len(d), (n, len(d)))
    return [round(float(x), 4) for x in np.percentile(d[idx].mean(1), [2.5, 97.5])]


def folds(x, y, g):
    return list(StratifiedGroupKFold(FOLDS, shuffle=True, random_state=SEED).split(x, y, g))


def main() -> None:
    warnings.filterwarnings("ignore")
    test, sc = load_test(), load_scenarios()
    train, cleaning = load_train([r["text"] for r in test] + [r["text"] for r in sc])
    x = np.array([r["text"] for r in train], dtype=object)
    y = np.array([r["label"] for r in train])
    g = np.array([r["call"] for r in train])
    xt, yt = [r["text"] for r in test], np.array([r["label"] for r in test])
    cv = folds(x, y, g)
    print(cleaning, "test", len(test))

    grid = []
    for family, cfgs in FAMILIES.items():
        for cfg in cfgs:
            for feat in FEATURES:
                f = [
                    f1_score(y[va], build(family, cfg, feat).fit(x[tr], y[tr]).predict(x[va]), average="macro")
                    for tr, va in cv
                ]
                grid.append(
                    {"family": family, "cfg": cfg, "features": feat}
                    | {"cv_macro_f1": round(float(np.mean(f)), 4), "cv_std": round(float(np.std(f)), 4)}
                )
        print(max((r for r in grid if r["family"] == family), key=lambda r: r["cv_macro_f1"]), flush=True)

    def on_scenarios(predict) -> dict:
        ok = [p in r["accept"] for p, r in zip(predict([r["text"] for r in sc]), sc, strict=True)]
        return {"dung": int(sum(ok)), "tong": len(ok)}

    rule = np.array([rules.predict(t) for t in xt])
    common = Counter(y).most_common(1)[0][0]
    out = {
        "nhan_pho_bien": scores(yt, [common] * len(yt)),
        "luat_tu_khoa": scores(yt, rule)
        | {"cv_macro_f1": scores(y, [rules.predict(t) for t in x])["macro_f1"]}
        | {"bo_kich_ban": on_scenarios(lambda q: [rules.predict(t) for t in q])},
    }
    best = {f: max((r for r in grid if r["family"] == f), key=lambda r: r["cv_macro_f1"]) for f in FAMILIES}
    chosen = max(best, key=lambda f: best[f]["cv_macro_f1"])
    preds = {"luat_tu_khoa": rule.tolist()}
    for family, b in best.items():
        t0 = time.perf_counter()
        m = build(family, b["cfg"], b["features"]).fit(x, y)
        fit_s = time.perf_counter() - t0
        t0 = time.perf_counter()
        for t in xt:
            m.predict([t])
        ms = 1000 * (time.perf_counter() - t0) / len(xt)
        p = m.predict(xt)
        preds[family] = p.tolist()
        out[family] = (
            b | scores(yt, p) | {"accuracy_ci95": wilson(int((p == yt).sum()), len(yt))}
        ) | {"hon_luat_ci95": paired_bootstrap(yt, p, rule), "bo_kich_ban": on_scenarios(m.predict)}
        out[family] |= {"fit_s": round(fit_s, 2), "ms_moi_cau": round(ms, 2)}

    b, curve = best[chosen], []
    for share in CURVE:
        f = []
        for k, (tr, va) in enumerate(cv):
            calls = np.random.default_rng(k).permutation(np.unique(g[tr]))
            keep = tr[np.isin(g[tr], calls[: max(1, round(share * len(calls)))])]
            m = build(chosen, b["cfg"], b["features"]).fit(x[keep], y[keep])
            f.append((f1_score(y[va], m.predict(x[va]), average="macro"), len(keep)))
        curve.append(
            {"n_train": int(np.mean([n for _, n in f])), "cv_macro_f1": round(float(np.mean([v for v, _ in f])), 4)}
        )
    result = {
        "du_lieu": {"train": cleaning, "test": len(test), "test_theo_nhan": dict(Counter(yt.tolist()))},
        "luoi": grid,
        "chon": chosen,
        "ket_qua": out,
        "duong_hoc": curve,
        "nhan": LABELS,
        "ma_tran_nham_lan": confusion_matrix(yt, preds[chosen], labels=LABELS).tolist(),
        "du_doan_test": [{"text": t, "label": a} | {k: v[i] for k, v in preds.items()} for i, (t, a) in enumerate(zip(xt, yt.tolist(), strict=True))],
    }
    (DIR / "results.json").write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    for k, v in out.items():
        print(k, v)


if __name__ == "__main__":
    main()
