"""Chấm router LLM đang chạy trong app trên đúng tập test của bộ phân loại ý định (ml/src/tastoria_ml/intent).

Mỗi câu được hỏi riêng, không có đoạn chat trước và không có bộ nhớ, như các mô hình tự huấn luyện: so công bằng, nhưng
thấp hơn khả năng thật của router ở các câu nối tiếp. Câu nào dịch vụ lỗi sau 4 lần thử thì tính là sai.

    uv run python backend/scripts/intent_router_eval.py              # 240 câu test
    uv run python backend/scripts/intent_router_eval.py scenarios    # 45 câu của assistant_eval.py, hỏi riêng từng câu

Cần TASTORIA_NIM_API_KEY. Ghi ``data/processed/intent/llm_router.json`` hoặc ``llm_router_scenarios.json``.
"""

from __future__ import annotations

import json
import statistics
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from tastoria.core.config import get_settings
from tastoria.core.errors import ApiError
from tastoria.modules.assistant import service, understand

DIR = Path(__file__).resolve().parents[2] / "data" / "processed" / "intent"


def right(r: dict) -> bool:
    return r["pred"] in r["accept"] if "accept" in r else r["pred"] == r["label"]


def main(scenarios: bool) -> None:
    settings = get_settings()
    if scenarios:
        from tastoria_ml.intent.data import load_scenarios

        rows = load_scenarios()
    else:
        rows = [json.loads(x) for x in (DIR / "test.jsonl").read_text(encoding="utf-8").splitlines()]

    def ask(row: dict) -> dict:
        client = service.load_client(settings)  # one client a question: it records which model answered
        assert client is not None, "thiếu TASTORIA_NIM_API_KEY"
        for attempt in range(4):
            t0 = time.perf_counter()
            try:
                u = understand.understand(client, [("user", row["text"])], {})
            except ApiError:
                time.sleep(10 * (attempt + 1))
                continue
            s = round(time.perf_counter() - t0, 2)
            return row | {"pred": u.y_dinh if u else None, "model": client.model, "time_s": s, "lan_thu": attempt + 1}
        return row | {"pred": None, "model": None, "time_s": None, "lan_thu": 4}

    out = []
    with ThreadPoolExecutor(3) as ex:
        for i, r in enumerate(ex.map(ask, rows), 1):
            out.append(r)
            if i % 20 == 0:
                print(i, sum(map(right, out)) / i, flush=True)
    times = [r["time_s"] for r in out if r["time_s"]]
    summary = {
        "dung": sum(map(right, out)),
        "tong": len(out),
        "khong_tra_loi": sum(r["pred"] is None for r in out),
        "trung_vi_s": round(statistics.median(times), 2),
        "p90_s": round(statistics.quantiles(times, n=10)[-1], 2),
        "mo_hinh": {m: sum(r["model"] == m for r in out) for m in sorted({r["model"] for r in out if r["model"]})},
    }
    print(summary)
    (DIR / ("llm_router_scenarios.json" if scenarios else "llm_router.json")).write_text(
        json.dumps({"tom_tat": summary, "cau": out}, ensure_ascii=False, indent=1), encoding="utf-8"
    )


if __name__ == "__main__":
    main("scenarios" in sys.argv[1:])
