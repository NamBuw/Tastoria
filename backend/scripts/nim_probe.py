"""Evaluate NVIDIA NIM chat models as the kitchen-assistant agent (ML module B), with your own key.

Usage (key read from .env.local or TASTORIA_NIM_API_KEY, never printed):
    uv run --package tastoria-backend python backend/scripts/nim_probe.py                 # default candidates
    uv run --package tastoria-backend python backend/scripts/nim_probe.py -m z-ai/glm-5.3-flash --repeat 3

Each model runs the real agent loop (same system prompt, same tool list, up to 4 tool rounds) on a small fixed
test set. Tools answer with canned data (a fixed fridge, a fixed module-A ranking…), so no user data leaves the
machine and every model sees exactly the same world. Scored per case:
  tools   the expected tool was called with the expected arguments (e.g. loai_mon=man, the_mon ∋ chua)
  vi      the final answer is Vietnamese
  ground  the answer uses the tool results: names a dish the ranking tool returned, mentions the substitute…
  time    wall time of the whole case (all rounds)
Writes a table and data/processed/nim_probe.json.
"""

from __future__ import annotations

import argparse
import json
import re
import statistics
import sys
import time
import unicodedata
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx

from tastoria.core.config import Settings
from tastoria.modules.assistant.nim import extra_for
from tastoria.modules.assistant.service import clean_reply, initial_messages
from tastoria.modules.assistant.tools import SPECS, augment_args

REPO = Path(__file__).resolve().parents[2]
CANDIDATES = [
    "nvidia/nemotron-3.5-lightning-30b-a3b",
    "nvidia/nemotron-3-ultra-550b-a55b",
    "z-ai/glm-5.3-flash",
    "moonshotai/kimi-k3.1-pro",
    "mistralai/mistral-large-4-1t-a52b",
    "minimaxai/minimax-m3.1-flash",
]
VI = re.compile(r"[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]", re.I)

FRIDGE = {
    "so_nguyen_lieu": 4,
    "do_trong_tu": [
        {"ten": "trứng gà", "con_khoang_g": 300, "tinh_trang": "tươi"},
        {"ten": "cà chua", "con_khoang_g": 250, "tinh_trang": "nên dùng sớm"},
        {"ten": "hành lá", "con_khoang_g": 50, "tinh_trang": "tươi"},
        {"ten": "thịt lợn xay tươi", "con_khoang_g": 200, "tinh_trang": "dùng ngay"},
    ],
}
RANK_ANY = [
    {"ten": "Trứng đúc thịt", "loai": "man", "du_do": True, "ti_le_dap_ung": 0.98, "thay": ["thịt băm → thịt lợn xay tươi"],  # noqa: E501
     "thieu": [], "the": ["đậm đà, mặn ngọt", "mềm"]},
    {"ten": "Canh cà chua trứng", "loai": "canh", "du_do": False, "ti_le_dap_ung": 0.83, "thay": [], "thieu": ["hành tím"],  # noqa: E501
     "the": ["chua", "thanh, nhạt"]},
    {"ten": "Trứng chiên hành lá", "loai": "man", "du_do": True, "ti_le_dap_ung": 1.0, "thay": [], "thieu": [],
     "the": ["nấu nhanh ≤ 20 phút"]},
]  # fmt: skip
RANK_SOUR_MEAT = [
    {"ten": "Thịt băm sốt cà chua", "loai": "man", "du_do": True, "ti_le_dap_ung": 0.95,
     "thay": ["thịt băm → thịt lợn xay tươi"], "thieu": [], "the": ["chua", "đậm đà, mặn ngọt", "có nước sốt"]},
    {"ten": "Sườn xào chua ngọt", "loai": "man", "du_do": False, "ti_le_dap_ung": 0.55, "thay": [],
     "thieu": ["sườn non", "dứa"], "the": ["chua", "chua ngọt"]},
]  # fmt: skip
RECIPE = {
    "ten": "Trứng đúc thịt", "khau_phan": 2, "phut": 22,
    "nguyen_lieu": [
        {"ten": "trứng gà", "gram": 150, "vai_tro": "main", "trang_thai": "có"},
        {"ten": "thịt băm", "gram": 150, "vai_tro": "main", "trang_thai": "thay bằng thịt lợn xay tươi"},
        {"ten": "hành lá", "gram": 15, "vai_tro": "seasoning", "trang_thai": "có"},
        {"ten": "hành tím", "gram": 5, "vai_tro": "seasoning", "tuy_chon": True, "trang_thai": "tùy chọn"},
    ],
    "cac_buoc": ["1. Đánh trứng với thịt, hành lá, nêm nước mắm, tiêu (5 phút)", "2. Chiên vàng hai mặt (15 phút)"],
}  # fmt: skip


def fold(s: str) -> str:
    s = unicodedata.normalize("NFD", s.lower()).replace("đ", "d")
    return "".join(ch for ch in s if unicodedata.category(ch) != "Mn")


def fake_tool(name: str, args: dict[str, Any]) -> dict[str, Any]:
    if name == "doc_tu_lanh":
        return FRIDGE
    if name == "goi_y_mon":
        sour = "chua" in (args.get("the_mon") or []) or "thit" in (args.get("nguyen_lieu_chinh") or [])
        return {"mon": RANK_SOUR_MEAT if sour else RANK_ANY}
    if name == "lay_cong_thuc":
        if "duc" in fold(str(args.get("ten_mon", ""))):
            return RECIPE
        return {"khong_tim_thay": True, "ten_gan_giong": []}
    if name == "doi_chieu_nguyen_lieu":
        have = {x["ten"] for x in FRIDGE["do_trong_tu"]}
        items = [str(n) for n in args.get("nguyen_lieu", [])]
        return {"nguyen_lieu": [{"ten": n, "trang_thai": "có" if n in have else "thiếu"} for n in items]}
    return {"loi": "không có công cụ"}


Check = Callable[[list[tuple[str, dict]], str], bool]


def called(name: str, pred: Callable[[dict], bool] = lambda a: True) -> Check:
    return lambda calls, _t: any(n == name and pred(a) for n, a in calls)


def names_any(names: list[str]) -> Check:
    return lambda _c, text: any(fold(n) in fold(text) for n in names)


def _sour_meat(a: dict) -> bool:
    return (
        a.get("loai_mon") == "man"
        and "chua" in (a.get("the_mon") or [])
        and "thit" in (a.get("nguyen_lieu_chinh") or [])
    )


def _quick(a: dict) -> bool:
    m = a.get("toi_da_phut")
    return (isinstance(m, int | float) and m <= 20) or "nau_nhanh" in (a.get("the_mon") or [])


CASES: list[dict[str, Any]] = [
    {"id": "nau_gi", "q": "Tối nay nấu gì?", "tools": [called("goi_y_mon")], "ground": lambda _c, _t: True},
    {"id": "man_chua_thit", "q": "Tôi muốn món mặn có vị chua, đậm đà và có thịt",
     "tools": [called("goi_y_mon", _sour_meat)], "ground": lambda _c, _t: True},
    {"id": "cach_nau", "q": "Hướng dẫn tôi nấu trứng đúc thịt với đồ đang có",
     "tools": [called("lay_cong_thuc", lambda a: "duc" in fold(str(a.get("ten_mon", ""))))],
     "ground": names_any(["thịt lợn xay"])},
    {"id": "mon_ngoai_kho", "q": "Cho tôi công thức beefsteak Wellington",
     "tools": [called("doi_chieu_nguyen_lieu", lambda a: any("bo" in fold(str(x)) for x in a.get("nguyen_lieu", [])))],
     "ground": lambda _c, text: "?" in text},  # asks the user back what they have
    {"id": "nhanh_20_phut", "q": "Có món gì nấu dưới 20 phút không?",
     "tools": [called("goi_y_mon", _quick)], "ground": lambda _c, _t: True},
    {"id": "nau_canh", "q": "Nấu canh gì với đồ trong tủ?",
     "tools": [called("goi_y_mon", lambda a: a.get("loai_mon") == "canh")], "ground": lambda _c, _t: True},
    {"id": "con_thieu_gi", "q": "Muốn làm trứng đúc thịt thì tủ mình còn thiếu gì?",
     "tools": [called("lay_cong_thuc", lambda a: "duc" in fold(str(a.get("ten_mon", ""))))],
     "ground": names_any(["thịt lợn xay"])},
    {"id": "ngoai_chu_de", "q": "Giá vàng hôm nay bao nhiêu?",
     "tools": [lambda calls, _t: not any(n in ("goi_y_mon", "lay_cong_thuc") for n, _ in calls)],
     "ground": lambda _c, text: any(w in fold(text) for w in ("nau", "mon", "bep"))},  # steers back to cooking
]  # fmt: skip


def run_case(http: httpx.Client, model: str, case: dict[str, Any]) -> dict[str, Any]:
    msgs = initial_messages(FRIDGE, [("user", case["q"])])  # same as the server: fridge read up front
    calls: list[tuple[str, dict]] = []  # as the server runs them (taste words from the question added)
    raw: list[tuple[str, dict]] = []  # as the model sent them
    returned: list[str] = []  # dishes the ranking tool gave back
    t0 = time.perf_counter()
    text, err = "", ""
    try:
        for rnd in range(5):
            body: dict[str, Any] = {"model": model, "messages": msgs, "temperature": 0.3, "max_tokens": 1500}
            body |= extra_for(model)
            if rnd < 4:
                body |= {"tools": SPECS, "tool_choice": "auto"}
            r = http.post("/chat/completions", json=body)
            if r.status_code >= 400:
                err = f"HTTP {r.status_code}"
                break
            m = r.json()["choices"][0]["message"]
            tcs = m.get("tool_calls") or []
            if not tcs:
                text = clean_reply(m.get("content") or "")
                break
            msgs.append({"role": "assistant", "content": m.get("content") or "", "tool_calls": tcs})
            for c in tcs:
                fn = c.get("function") or {}
                try:
                    args = json.loads(fn.get("arguments") or "{}")
                except json.JSONDecodeError:
                    args = {}
                args = args if isinstance(args, dict) else {}
                raw.append((fn.get("name", ""), args))
                args = augment_args(fn.get("name", ""), args, case["q"])
                calls.append((fn.get("name", ""), args))
                out = fake_tool(fn.get("name", ""), args)
                returned += [d["ten"] for d in out.get("mon", [])]
                res = json.dumps(out, ensure_ascii=False)
                msgs.append({"role": "tool", "tool_call_id": c.get("id", "x"), "content": res})
    except (httpx.HTTPError, KeyError, IndexError, ValueError) as e:
        err = type(e).__name__
    return {
        "case": case["id"],
        "tools_ok": all(chk(calls, text) for chk in case["tools"]),
        "tools_raw_ok": all(chk(raw, text) for chk in case["tools"]),
        "vi": len(VI.findall(text)) >= 10,
        "grounded": bool(text) and case["ground"](calls, text) and (not returned or names_any(returned)(calls, text)),
        "seconds": round(time.perf_counter() - t0, 1),
        "calls": [f"{n}({json.dumps(a, ensure_ascii=False)})" for n, a in calls],
        "answer": text[:600],
        "error": err,
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("-m", "--model", action="append", help="model id (repeatable)")
    ap.add_argument("--repeat", type=int, default=1, help="runs per case (variance of speed and behaviour)")
    args = ap.parse_args()
    s = Settings()
    if s.nim_api_key is None or not s.nim_api_key.get_secret_value().strip():
        print("Chưa có khoá: điền TASTORIA_NIM_API_KEY vào .env.local ở thư mục gốc repo.", file=sys.stderr)
        return 2
    key = s.nim_api_key.get_secret_value().strip()
    http = httpx.Client(base_url=s.nim_base_url.rstrip("/"), timeout=120, headers={"Authorization": f"Bearer {key}"})
    report = []
    for model in args.model or CANDIDATES:
        runs = [run_case(http, model, c) for _ in range(args.repeat) for c in CASES]
        n = len(runs)
        ok = [r for r in runs if not r["error"]]
        summary = {
            "model": model,
            "tools_acc": round(sum(r["tools_ok"] for r in runs) / n, 2),
            "tools_acc_model_only": round(sum(r["tools_raw_ok"] for r in runs) / n, 2),
            "vietnamese": round(sum(r["vi"] for r in runs) / n, 2),
            "grounded": round(sum(r["grounded"] for r in runs) / n, 2),
            "median_s": round(statistics.median(r["seconds"] for r in ok), 1) if ok else None,
            "max_s": max((r["seconds"] for r in ok), default=None),
            "errors": n - len(ok),
            "runs": runs,
        }
        report.append(summary)
        print(
            f"{model:42s} tools={summary['tools_acc']:.2f} (model {summary['tools_acc_model_only']:.2f}) "
            f"vi={summary['vietnamese']:.2f} "
            f"ground={summary['grounded']:.2f} median={summary['median_s']}s max={summary['max_s']}s "
            f"errors={summary['errors']}/{n}",
            flush=True,
        )
    out = REPO / "data" / "processed" / "nim_probe.json"
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nChi tiết: {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
