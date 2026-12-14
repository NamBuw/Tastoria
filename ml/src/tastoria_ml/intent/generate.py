"""Sinh câu hỏi HUẤN LUYỆN có nhãn ý định bằng LLM (chưa có hội thoại nấu ăn tiếng Việt có nhãn nào công khai).

GLM-5.3 Flash, 12 ý định × 12 kiểu nói × 12 câu. Tập test KHÔNG sinh ở đây: ``test.jsonl`` là 240 câu (20 câu mỗi ý
định) do một tác giả khác viết (Claude Opus 5.5), xong trước khi huấn luyện mô hình nào.

    uv run python -m tastoria_ml.intent.generate

Cần TASTORIA_NIM_API_KEY (``.env.local``). Không gửi dữ liệu người dùng, chỉ gửi định nghĩa ý định và tên món.
Ghi ``data/processed/intent/train_raw.jsonl``; chạy lại thì làm tiếp các lời gọi còn thiếu.
"""

from __future__ import annotations

import json
import random
import re
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx

from tastoria_ml.intent.labels import INTENTS

REPO = Path(__file__).resolve().parents[4]
OUT = REPO / "data" / "processed" / "intent"
MODEL = "z-ai/glm-5.3-flash"

STYLES = [
    "bình thường, tự nhiên, có dấu đầy đủ",
    "KHÔNG DẤU hoàn toàn",
    "teencode, viết tắt (ko, dc, j, z, mik, r)",
    "rất ngắn, 2 đến 5 từ",
    "dài, lan man, kể lể hoàn cảnh rồi mới vào ý chính",
    "giọng miền Nam (hông, nè, dzậy, má, heo, trái)",
    "giọng miền Bắc (nhỉ, thế, ạ, lợn, quả, u)",
    "lịch sự, trang trọng",
    "có câu phủ định (không, đừng, chưa, khỏi)",
    "kèm lời chào hoặc từ đệm ở đầu (hi, ê, bạn ơi, à mà)",
    "có lỗi gõ sai chính tả nhẹ",
    "giọng cảm thán, đang đói, mệt hoặc vội",
]

def dish_names() -> list[str]:
    from tastoria_ml.kb.recipe_table import load_rows

    return [r.name_vi for r in load_rows()]


def prompt(intent: str, style: str, dishes: list[str]) -> str:
    others = "\n".join(f"- {k}: {v}" for k, v in INTENTS.items() if k != intent)
    return (
        "Viết 12 tin nhắn tiếng Việt mà người dùng gửi cho trợ lý bếp trong app nấu ăn, TẤT CẢ cùng ý định "
        f'"{intent}": {INTENTS[intent]}\nKiểu nói: {style}.'
        f"\nCác ý định KHÁC, không được lẫn sang:\n{others}\n"
        f"Nếu cần tên món, có thể dùng (không bắt buộc): {', '.join(dishes)}.\n"
        "Không lặp mẫu câu. Không giải thích, không ghi tên ý định. "
        'Trả về đúng một mảng JSON các chuỗi: ["...", "..."]'
    )


def parse_list(text: str) -> list[str]:
    text = re.sub(r"<think>.*?</think>", "", text or "", flags=re.DOTALL)
    start, end = text.find("["), text.rfind("]")
    if start < 0 or end <= start:
        return []
    try:
        data = json.loads(text[start : end + 1])
    except ValueError:
        return []
    return [" ".join(x.split()) for x in data if isinstance(x, str) and x.strip()] if isinstance(data, list) else []


def main() -> None:
    from tastoria.core.config import get_settings
    from tastoria.modules.assistant.nim import extra_for

    s = get_settings()
    assert s.nim_api_key, "thiếu TASTORIA_NIM_API_KEY"
    http = httpx.Client(
        base_url=s.nim_base_url, timeout=120, headers={"Authorization": f"Bearer {s.nim_api_key.get_secret_value()}"}
    )
    path = OUT / "train_raw.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    done = {json.loads(x)["call"] for x in path.read_text().splitlines()} if path.exists() else set()
    names = dish_names()
    jobs = []
    for i, intent in enumerate(INTENTS):
        for j, v in enumerate(STYLES):
            call = f"train-{intent}-{j}"
            rng = random.Random(1000 * i + j)
            if call not in done:
                jobs.append((call, intent, v, rng.sample(names, min(6, len(names)))))

    def run(job):
        call, intent, v, dishes = job
        body = {
            "model": MODEL,
            "messages": [{"role": "user", "content": prompt(intent, v, dishes)}],
            "temperature": 0.9,
            "max_tokens": 2000,
        } | extra_for(MODEL)
        for attempt in range(6):
            try:
                r = http.post("/chat/completions", json=body)
                if r.status_code == 200:
                    out = parse_list(r.json()["choices"][0]["message"].get("content") or "")
                    if out:
                        return [{"call": call, "text": t, "label": intent, "style": v, "model": MODEL} for t in out]
            except httpx.HTTPError:
                pass
            time.sleep(5 * (attempt + 1))
        return []

    with ThreadPoolExecutor(4) as ex, path.open("a", encoding="utf-8") as f:
        for k, rows in enumerate(ex.map(run, jobs), 1):
            for row in rows:
                f.write(json.dumps(row, ensure_ascii=False) + "\n")
            f.flush()
            print(f"{k}/{len(jobs)} {len(rows)}", flush=True)


if __name__ == "__main__":
    main()
