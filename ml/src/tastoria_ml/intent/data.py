"""Đọc, làm sạch và chia dữ liệu ý định. Nhóm (``call``) = một lời gọi LLM sinh ra 5–12 câu cùng giọng: khi kiểm chứng
chéo, cả nhóm nằm trọn một phần, nếu không câu cùng giọng ở cả hai bên sẽ làm điểm cao giả."""

from __future__ import annotations

import importlib.util
import json
import re
import unicodedata
from pathlib import Path

from tastoria_ml.intent.labels import LABELS

REPO = Path(__file__).resolve().parents[4]
DIR = REPO / "data" / "processed" / "intent"
NEAR_DUPLICATE = 0.7  # Jaccard của cụm 3 ký tự


def strip_accents(s: str) -> str:
    s = unicodedata.normalize("NFD", s.lower().replace("đ", "d").replace("Đ", "d"))
    return "".join(c for c in s if unicodedata.category(c) != "Mn")


def key(s: str) -> str:
    return " ".join(re.sub(r"[^a-z0-9]+", " ", strip_accents(s)).split())


def grams(s: str) -> set[str]:
    k = f" {key(s)} "
    return {k[i : i + 3] for i in range(len(k) - 2)}


def similar(a: set[str], b: set[str]) -> float:
    return len(a & b) / max(1, len(a | b))


def read(path: Path) -> list[dict]:
    return [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines() if x.strip()]


def load_test() -> list[dict]:
    """240 câu test viết tay (không cùng tác giả với train)."""
    rows = read(DIR / "test.jsonl")
    assert all(r["label"] in LABELS for r in rows)
    return rows


def load_train(held_out: list[str]) -> tuple[list[dict], dict[str, int]]:
    """Câu train: bỏ câu trùng, câu mang hai nhãn, và câu gần trùng với bất kỳ câu test nào."""
    rows = read(DIR / "train_raw.jsonl")
    labels: dict[str, set[str]] = {}
    for r in rows:
        labels.setdefault(key(r["text"]), set()).add(r["label"])
    held = [grams(t) for t in held_out]
    out, seen = [], set()
    n = {"sinh_ra": len(rows), "trung": 0, "hai_nhan": 0, "lan_chu_nuoc_ngoai": 0, "gan_trung_test": 0}
    for r in rows:
        k = key(r["text"])
        if re.search(r"[\u3040-\u9fff\uac00-\ud7af\u0400-\u04ff]", r["text"]):
            n["lan_chu_nuoc_ngoai"] += 1
        elif len(labels[k]) > 1:
            n["hai_nhan"] += 1
        elif k in seen:
            n["trung"] += 1
        elif any(similar(grams(r["text"]), h) >= NEAR_DUPLICATE for h in held):
            n["gan_trung_test"] += 1
        else:
            out.append(r)
        seen.add(k)
    return out, n | {"con_lai": len(out)}


def load_scenarios() -> list[dict]:
    """Câu trong bộ thử toàn luồng (backend/scripts/assistant_eval.py); mỗi câu có thể có vài nhãn chấp nhận được."""
    spec = importlib.util.spec_from_file_location("assistant_eval", REPO / "backend" / "scripts" / "assistant_eval.py")
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    out, seen = [], set()
    for sc in mod.SCENARIOS:
        for t in sc["turns"]:
            if key(t["q"]) not in seen:
                seen.add(key(t["q"]))
                out.append({"text": t["q"], "accept": t["intent"]})
    return out
