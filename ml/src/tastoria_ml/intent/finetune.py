"""Tinh chỉnh một transformer đa ngữ (multilingual-e5-small, giấy phép MIT) cho bài 12 ý định, cùng dữ liệu với ``run.py``.

Chọn learning rate và số epoch theo macro-F1 trên phần kiểm chứng thứ nhất của ``run.folds``; sau đó huấn luyện lại trên
toàn bộ train với 3 seed và chấm test. PhoBERT không dùng được vì kho mô hình yêu cầu xin quyền;
bản e5-base quá nặng cho máy 16 GB (dừng giữa chừng, chưa chấm test).

Mỗi câu train có thêm một bản bỏ dấu: không có nó, trên phần kiểm chứng mô hình chỉ đúng 9% câu gõ không dấu (câu có
dấu bình thường: 97%).

torch và transformers KHÔNG nằm trong phụ thuộc của ``tastoria-ml``; cài trong môi trường riêng rồi chạy:

    pip install torch transformers scikit-learn httpx
    PYTHONPATH=ml/src python -m tastoria_ml.intent.finetune

Ghi ``data/processed/intent/finetune.json`` (không lưu trọng số: app không dùng mô hình này).
"""

from __future__ import annotations

import json
import time

import numpy as np
import torch
from sklearn.metrics import f1_score
from transformers import AutoModelForSequenceClassification, AutoTokenizer, get_linear_schedule_with_warmup

from tastoria_ml.intent.data import DIR, load_scenarios, load_test, load_train, strip_accents
from tastoria_ml.intent.labels import LABELS
from tastoria_ml.intent.run import folds, scores, wilson

MODEL = "intfloat/multilingual-e5-small"
LRS = (5e-5, 1e-4)
EPOCHS = 6
BATCH = 16
MAX_LEN = 96
SEEDS = (0, 1, 2)
DEVICE = "mps" if torch.backends.mps.is_available() else "cuda" if torch.cuda.is_available() else "cpu"
TOK = AutoTokenizer.from_pretrained(MODEL)


def encode(texts):
    return TOK(
        ["query: " + t for t in texts],
        padding=True,
        pad_to_multiple_of=32,  # few distinct shapes: the GPU cache stays small
        truncation=True,
        max_length=MAX_LEN,
        return_tensors="pt",
    )


@torch.no_grad()
def predict(model, texts) -> list[str]:
    model.eval()
    out: list[str] = []
    for i in range(0, len(texts), 64):
        logits = model(**encode(texts[i : i + 64]).to(DEVICE)).logits
        out += [LABELS[j] for j in logits.argmax(-1).tolist()]
    return out


def fit(x, y, lr: float, epochs: int, seed: int, total_epochs: int = EPOCHS, after_epoch=None):
    x, y = list(x) + [strip_accents(t) for t in x], list(y) * 2
    torch.manual_seed(seed)
    model = AutoModelForSequenceClassification.from_pretrained(MODEL, num_labels=len(LABELS)).to(DEVICE)
    ids = torch.tensor([LABELS.index(v) for v in y])
    opt = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=0.01)
    steps = total_epochs * (len(x) // BATCH + 1)
    sched = get_linear_schedule_with_warmup(opt, steps // 10, steps)
    rng = np.random.default_rng(seed)
    for ep in range(epochs):
        model.train()
        order, total = rng.permutation(len(x)), 0.0
        for i in range(0, len(x), BATCH):
            b = order[i : i + BATCH]
            loss = model(**encode([x[j] for j in b]).to(DEVICE), labels=ids[b].to(DEVICE)).loss
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()
            sched.step()
            opt.zero_grad()
            total += loss.item() * len(b)
        if DEVICE == "mps":
            torch.mps.empty_cache()
        if after_epoch:
            after_epoch(ep + 1, total / len(x), model)
    return model


def main() -> None:
    test, sc = load_test(), load_scenarios()
    train, _ = load_train([r["text"] for r in test] + [r["text"] for r in sc])
    x = np.array([r["text"] for r in train], dtype=object)
    y = np.array([r["label"] for r in train])
    g = np.array([r["call"] for r in train])
    style = np.array([r["style"] for r in train])
    tr, va = folds(x, y, g)[0]
    history = []
    for lr in LRS:

        def log(ep, loss, model, lr=lr):
            p = np.array(predict(model, x[va].tolist()))
            f1, bare = f1_score(y[va], p, average="macro"), style[va] == "KHÔNG DẤU hoàn toàn"
            row = {"lr": lr, "epoch": ep, "train_loss": round(loss, 4), "dev_macro_f1": round(float(f1), 4)}
            history.append(row | {"dev_khong_dau": round(float((p[bare] == y[va][bare]).mean()), 4)})
            print(history[-1], flush=True)

        fit(x[tr], y[tr], lr, EPOCHS, 0, after_epoch=log)
    best = max(history, key=lambda h: h["dev_macro_f1"])

    xt, yt = [r["text"] for r in test], np.array([r["label"] for r in test])
    runs = []
    for seed in SEEDS:
        t0 = time.perf_counter()
        model = fit(x, y, best["lr"], best["epoch"], seed)
        fit_s = time.perf_counter() - t0
        p = np.array(predict(model, xt))
        t0 = time.perf_counter()
        for t in xt[:100]:
            predict(model, [t])
        ms = 10 * (time.perf_counter() - t0)
        ok = [a in r["accept"] for a, r in zip(predict(model, [r["text"] for r in sc]), sc, strict=True)]
        run = {"seed": seed} | scores(yt, p) | {"accuracy_ci95": wilson(int((p == yt).sum()), len(yt))}
        run |= {"bo_kich_ban": {"dung": int(sum(ok)), "tong": len(ok)}, "fit_s": round(fit_s, 1), "ms_moi_cau": round(ms, 1)}
        print(run, flush=True)
        runs.append(run | {"du_doan_test": p.tolist()})
        del model
    out = {"model": MODEL, "device": DEVICE, "batch": BATCH, "lich_su": history, "chon": best, "chay": runs}
    (DIR / "finetune.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
