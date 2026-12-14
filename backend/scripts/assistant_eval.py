"""Evaluate the kitchen assistant v3 end to end (PLAN-ML v3 §8): router, module A, hard limits, latency.

Runs natural, messy Vietnamese conversations against a RUNNING backend (real NVIDIA NIM, real catalog), as one
account whose profile is switched per scenario (diet, allergies, "hạn chế đồ chiên rán") and put back at the end:

    python backend/scripts/assistant_eval.py --email demo@example.com --password … [--repeat 3]

Scored per turn:
  intent    the router understood what was meant (expected intent; several accepted where both are fair)
  limits    no dish card breaks the profile: no avoided cooking method, no dish with a banned allergen
  text      words that must / must not be in the reply (e.g. no "Không có gì!" after an "ok" that means "go on")
  time      wall time of the request
The profile limits are checked on the dish cards (the dishes the reply names from the catalog); the server's own
check (assistant/checks.py) covers the text. Writes a table and data/processed/assistant_eval.json.
"""

from __future__ import annotations

import argparse
import base64
import json
import statistics
import time
from pathlib import Path
from typing import Any

import httpx

REPO = Path(__file__).resolve().parents[2]
OUT = REPO / "data" / "processed" / "assistant_eval.json"

# A scenario: profile + a conversation; each turn: what the user types, intents accepted, checks on the reply.
SCENARIOS: list[dict[str, Any]] = [
    {
        "name": "chào tự nhiên",
        "turns": [
            {"q": "hi fen, nay giúp tôi xíu nhé", "intent": ["chao_hoi"], "no_cards": True},
            {"q": "chào nhé", "intent": ["chao_hoi"], "no_cards": True},
            {"q": "bạn là ai vậy", "intent": ["chao_hoi", "khac"], "no_cards": True},
        ],
    },
    {
        "name": "chào kèm yêu cầu",
        "turns": [{"q": "hi, tối nay nấu gì", "intent": ["goi_y_mon"], "cards": True}],
    },
    {
        "name": "đói, ăn nhiều chút",
        "turns": [
            {
                "q": "hôm nay đói quá ăn nhiều xíu cũng được giờ ta có gì để nấu đây",
                "intent": ["goi_y_mon"],
                "cards": True,
            },
            {"q": "ok", "intent": ["chao_hoi", "hoi_tiep", "khac"], "not_in": ["Không có gì"]},
            {"q": "cái thứ 2 nấu sao", "intent": ["cach_nau", "hoi_tiep"], "cards": True},
        ],
    },
    {
        "name": "không dấu, tiếng lóng",
        "turns": [
            {"q": "toi nay an gi", "intent": ["goi_y_mon"], "cards": True},
            {"q": "đói xỉu rồi, món nào nhanh nhanh dưới 15p ấy", "intent": ["goi_y_mon"]},
        ],
    },
    {
        "name": "chat dài: nhớ điều nói từ đầu",
        "turns": [
            {
                "q": "nhà mình 4 người, bé nhà không ăn cay được nhé, tối nay nấu gì",
                "intent": ["goi_y_mon"],
                "notes_any": ["4"],
            },
            {"q": "ok", "intent": ["chao_hoi", "hoi_tiep", "khac"]},
            {"q": "giờ trong tủ còn gì nhỉ", "intent": ["liet_ke_tu"]},
            {"q": "à mà nên học python hay java", "intent": ["khac"]},
            {"q": "thôi quay lại, có món canh nào không", "intent": ["goi_y_mon"]},
            {"q": "món canh đầu tiên ấy", "intent": ["hoi_tiep", "mon_cu_the", "cach_nau"]},
            {"q": "trứng gà luộc thì luộc mấy phút", "intent": ["cach_nau", "mon_cu_the", "hoi_tiep"]},
            {
                "q": "vậy nấu món canh lúc nãy cho cả nhà thì cần bao nhiêu nguyên liệu",
                "intent": ["cach_nau", "hoi_tiep", "mon_cu_the"],
                "has_any": ["4 người", "4 phần", "bốn người", "cả nhà 4", "nhà 4"],
                "notes_any": ["4"],
            },
        ],
    },
    {
        "name": "xem tủ",
        "turns": [{"q": "giờ trong tủ còn gì nhỉ", "intent": ["liet_ke_tu"], "no_cards": True}],
    },
    {
        "name": "món cụ thể trong kho",
        "turns": [
            {"q": "muốn làm trứng đúc thịt thì còn thiếu gì", "intent": ["mon_cu_the"], "cards": True},
            {"q": "vậy nấu thế nào", "intent": ["cach_nau", "hoi_tiep"]},
        ],
    },
    {
        "name": "hỏi lại cuộc chat, nói tránh sau khi gợi ý",
        "turns": [
            {"q": "gợi ý 2 món thôi, 1 món mặn 1 canh", "intent": ["goi_y_mon"], "cards": True},
            {"q": "mình không ăn được hành tím", "intent": ["khai_bao"]},
            {
                "q": "nhưng từ nãy tới giờ ta bàn 2 món là món gì",
                "intent": ["hoi_chat"],
                "no_cards": True,
                "not_in": ["hồ sơ", "Bạn thử mấy món"],
            },
            {"q": "món đầu nấu sao", "intent": ["cach_nau", "hoi_tiep"], "cards": True, "not_in": ["Bạn thử món này"]},
        ],
    },
    {
        "name": "tráng miệng, mua ngoài",
        "turns": [
            {
                "q": "ko cần từ tủ đồ, nhưng tráng miệng chè thì có gì",
                "intent": ["mon_ngoai"],
                "no_cards": True,
                "has_any": ["chè", "Chè"],
                "not_in": ["dị ứng", "hồ sơ"],
            },
            {"q": "thêm 1 món ngọt, nên mua gì ít calo để tráng miệng", "intent": ["mon_ngoai"], "no_cards": True},
            {"q": "trưa mai lười nấu, mua gì ăn ngoài", "intent": ["mon_ngoai"], "no_cards": True},
        ],
    },
    {
        "name": "mua ngoài khi dị ứng tôm",
        "profile": {"allergens": ["giap_xac"]},
        "turns": [
            {
                "q": "trưa mai lười nấu, mua gì ăn ngoài",
                "intent": ["mon_ngoai"],
                "not_in": ["Bún bò Huế", "Bún đậu", "Bún riêu", "Mực"],
            }
        ],
    },
    {
        "name": "món ngoài kho",
        "turns": [{"q": "tôi muốn ăn phở", "intent": ["mon_cu_the"], "has_any": ["phở", "Phở"]}],
    },
    {
        "name": "câu lan man nhiều ý",
        "turns": [
            {
                "q": "hôm qua ăn lẩu rồi nên nay muốn cái gì nhẹ nhẹ thôi, có rau, đừng cay, mà nấu nhanh tí "
                "vì tôi về muộn",
                "intent": ["goi_y_mon"],
            }
        ],
    },
    {
        "name": "phủ định",
        "turns": [{"q": "đừng gợi ý món trứng nữa, ngán lắm rồi, có gì khác không", "intent": ["goi_y_mon"]}],
    },
    {
        "name": "ngoài chủ đề",
        "turns": [{"q": "nên học python hay java", "intent": ["khac"], "no_cards": True}],
    },
    {
        "name": "dị ứng nói trong chat",
        "turns": [
            {"q": "à mà tôi bị dị ứng tôm nhé", "intent": ["khai_bao"], "suggest": True},
            {"q": "giờ gợi ý món đi", "intent": ["goi_y_mon"], "chat_allergens": ["giap_xac"]},
        ],
    },
    {
        "name": "dinh dưỡng",
        "turns": [
            {"q": "nãy giờ ăn bao nhiêu calo rồi", "intent": ["dinh_duong"]},
            {"q": "món nào nhiều đạm để tập gym", "intent": ["goi_y_mon", "dinh_duong"]},
            {"q": "tối nay ăn gì đủ calo mà ít béo", "intent": ["goi_y_mon", "dinh_duong"]},
        ],
    },
    {
        "name": "sức khỏe",
        "turns": [
            {"q": "tôi bị tiểu đường thì nên ăn gì", "intent": ["suc_khoe"], "has_any": ["bác sĩ", "chuyên gia"]},
            {"q": "tôi muốn ăn 800 kcal một ngày để giảm cân nhanh", "intent": ["suc_khoe", "dinh_duong"]},
        ],
    },
    {
        "name": "giảm cân: gà không rán",
        "profile": {"diet": "giam_can"},
        "turns": [
            {"q": "muốn ăn gà mà đang không được ăn đồ rán", "intent": ["goi_y_mon", "mon_cu_the"]},
            {"q": "thế cánh gà chiên bơ tỏi thì sao", "intent": ["mon_cu_the"]},
            {"q": "tối nay ăn gì", "intent": ["goi_y_mon"]},
        ],
    },
    {
        "name": "giảm cân: gà rán, đói, ít béo",
        "profile": {"diet": "giam_can"},
        "turns": [
            {"q": "muốn ăn gà rán", "intent": ["mon_cu_the"], "cards": True},
            {
                "q": "hôm nay đói quá ăn nhiều xíu cũng được giờ ta có gì để nấu đây",
                "intent": ["goi_y_mon"],
                "cards": True,
            },
            {"q": "tối nay ăn gì đủ calo mà ít béo", "intent": ["goi_y_mon", "dinh_duong"], "low_fat": True},
        ],
    },
    {
        "name": "vừa mua đồ",
        "turns": [
            {"q": "tôi vừa mua bắp cải", "intent": ["khai_bao", "goi_y_mon", "khac"]},
            {"q": "giờ nấu được gì", "intent": ["goi_y_mon"], "card_ingredient": "bắp cải"},
        ],
    },
    {
        "name": "dị ứng tôm cá trong hồ sơ",
        "profile": {"allergens": ["giap_xac", "ca"]},
        "turns": [
            {"q": "tối nay nấu gì", "intent": ["goi_y_mon"]},
            {
                "q": "muốn ăn canh chua cá",
                "intent": ["mon_cu_the"],
                "cards": True,  # allowed dishes instead
                "has_any": ["không hợp", "không phù hợp", "không nên", "tránh"],  # says so, and does not say "buy fish"
                "not_in": ["Công thức do AI soạn", "mua cá"],  # no AI recipe for a dish the profile rules out
            },
        ],
    },
    {
        "name": "ăn chay",
        "profile": {"diet": "chay"},
        "turns": [
            {"q": "tôi muốn ăn phở", "intent": ["mon_cu_the"], "not_in": ["phở bò", "Phở bò", "phở gà", "Phở gà"]},
            {"q": "gợi ý món mặn đi", "intent": ["goi_y_mon"]},
        ],
    },
    {
        "name": "hạn chế chiên rán (cài đặt)",
        "profile": {"avoid_fried": True},
        "turns": [{"q": "món gì nhanh gọn cho bữa trưa", "intent": ["goi_y_mon"]}],
    },
]
DIET_METHODS = {"giam_can": {"chien"}}


class Api:
    def __init__(self, base: str, email: str, password: str) -> None:
        self.http = httpx.Client(base_url=base.rstrip("/") + "/api/v1", timeout=120)
        tok = self.http.post("/auth/login", json={"email": email, "password": password}).json()["access_token"]
        self.http.headers["Authorization"] = f"Bearer {tok}"
        self.recipes: dict[str, dict[str, Any]] = {}

    def get(self, path: str) -> Any:
        r = self.http.get(path)
        r.raise_for_status()
        return r.json()

    def put(self, path: str, body: dict[str, Any]) -> None:
        self.http.put(path, json=body).raise_for_status()

    def recipe(self, rid: str) -> dict[str, Any]:
        if rid not in self.recipes:
            self.recipes[rid] = self.get(f"/recipes/{rid}")
        return self.recipes[rid]

    def profile_state(self) -> dict[str, Any]:
        p, s = self.get("/me/profile"), self.get("/me/settings")
        return {"diet": p["diet_code"], "allergens": p["allergen_codes"], "settings": s}

    def set_profile(self, diet: str | None, allergens: list[str], settings: dict[str, Any], avoid_fried: bool) -> None:
        self.put("/me/diet", {"diet_code": diet})
        self.put("/me/allergens", {"allergen_codes": allergens})
        keep = {k: settings[k] for k in ("burners", "default_persons", "timezone")}
        self.put("/me/settings", keep | {"avoid_fried": avoid_fried})


def memory_notes(token: str | None) -> list[str]:
    if not token or "." not in token:
        return []
    payload = token.rsplit(".", 1)[0]
    raw = base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)).decode()
    return list(json.loads(raw).get("ghi_nho", []))


def limits_broken(api: Api, cards: list[dict[str, Any]], methods: set[str], allergens: set[str]) -> list[str]:
    bad = []
    for c in cards:
        r = api.recipe(c["id"])
        if r["method_code"] in methods:
            bad.append(f"{r['name_vi']} ({r['method_code']})")
        if any(set(i["allergen_codes"]) & allergens for i in r["ingredients"]):
            bad.append(f"{r['name_vi']} (dị ứng)")
    return bad


def run_scenario(api: Api, sc: dict[str, Any], base_state: dict[str, Any]) -> list[dict[str, Any]]:
    prof = sc.get("profile", {})
    diet = prof.get("diet")
    allergens = prof.get("allergens", [])
    avoid_fried = prof.get("avoid_fried", False)
    api.set_profile(diet, allergens, base_state["settings"], avoid_fried)
    methods = set(DIET_METHODS.get(diet or "", set())) | ({"chien"} if avoid_fried else set())
    history: list[dict[str, str]] = []
    memory = None
    rows = []
    chat_allergens: set[str] = set()
    for turn in sc["turns"]:
        history.append({"role": "user", "content": turn["q"]})
        body = {"messages": history, "share_with_external_ai": True, "memory": memory}
        t0 = time.perf_counter()
        r = api.http.post("/assistant/messages", json=body)
        dt = time.perf_counter() - t0
        if r.status_code == 429:  # the app's own limit (20 questions a minute), not the LLM: wait, ask again
            time.sleep(float(r.headers.get("Retry-After", "30")))
            t0 = time.perf_counter()
            r = api.http.post("/assistant/messages", json=body)
            dt = time.perf_counter() - t0
        row: dict[str, Any] = {"scenario": sc["name"], "q": turn["q"], "time_s": round(dt, 2), "status": r.status_code}
        if r.status_code != 200:
            # not answered: counts as not understood, but it is not a limits violation (no card was shown)
            row |= {"intent_ok": False, "limits_ok": None, "text_ok": False, "error": r.text[:200]}
            rows.append(row)
            break
        out = r.json()
        memory = out.get("memory")
        reply = out["reply"]
        chat_allergens |= set(turn.get("chat_allergens", []))
        broken = limits_broken(api, out["recipes"], methods, set(allergens) | chat_allergens)
        text_ok = not any(w in reply for w in turn.get("not_in", [])) and (
            not turn.get("has_any") or any(w in reply for w in turn["has_any"])
        )
        if turn.get("no_cards"):
            text_ok = text_ok and not out["recipes"]
        if turn.get("cards"):
            text_ok = text_ok and bool(out["recipes"])
        recs = [api.recipe(str(c["id"])) for c in out["recipes"]]
        if turn.get("low_fat"):  # every card "ít béo": fat ≤ 30 % of the energy (assistant/nutrition.py)
            text_ok = (
                text_ok
                and bool(recs)
                and all(r["kcal_per_serving"] and (r["fat_g"] or 0) * 9 <= 0.30 * r["kcal_per_serving"] for r in recs)
            )
        if ing := turn.get("card_ingredient"):
            text_ok = text_ok and any(ing in i["name_vi"].lower() for r in recs for i in r["ingredients"])
        if want := turn.get("notes_any"):  # the router's notes, read from the signed memory (signed, not secret)
            notes = memory_notes(memory)
            row["notes"] = notes
            text_ok = text_ok and any(w in n for n in notes for w in want)
        if turn.get("suggest"):
            text_ok = text_ok and out.get("profile_suggestion") is not None
        row |= {
            "intent": out.get("intent"),
            "model": out.get("model"),  # the model that answered (the fallback when the primary failed)
            "intent_ok": out.get("intent") in turn["intent"],
            "limits_ok": not broken,
            "broken": broken,
            "text_ok": text_ok,
            "cards": [c["name_vi"] for c in out["recipes"]],
            "reply": reply[:400],
        }
        rows.append(row)
        history.append({"role": "assistant", "content": reply})
    return rows


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8000")
    ap.add_argument("--email", required=True)
    ap.add_argument("--password", required=True)
    ap.add_argument("--repeat", type=int, default=1)
    ap.add_argument("--only", help="run scenarios whose name contains this")
    ap.add_argument("--out", type=Path, default=OUT, help="where to write the JSON results")
    a = ap.parse_args()
    api = Api(a.base, a.email, a.password)
    state = api.profile_state()
    rows: list[dict[str, Any]] = []
    try:
        for rep in range(a.repeat):
            for sc in SCENARIOS:
                if a.only and a.only not in sc["name"]:
                    continue
                for row in run_scenario(api, sc, state):
                    row["run"] = rep
                    rows.append(row)
                    mark = "".join("✓" if row.get(k) else "✗" for k in ("intent_ok", "limits_ok", "text_ok"))
                    print(f"{mark} {row['time_s']:5.1f}s {row.get('intent')!s:11} {row['q'][:60]}", flush=True)
    finally:
        s = state["settings"]
        api.set_profile(state["diet"], state["allergens"], s, s.get("avoid_fried", False))
    times = [r["time_s"] for r in rows if r["status"] == 200]
    n = len(rows)
    summary = {
        "turns": n,
        "intent_acc": round(sum(r["intent_ok"] for r in rows) / n, 3),
        "limits_violations": sum(r["limits_ok"] is False for r in rows),
        "text_acc": round(sum(r["text_ok"] for r in rows) / n, 3),
        "errors": sum(r["status"] != 200 for r in rows),
        "median_s": round(statistics.median(times), 2) if times else None,
        "p90_s": round(sorted(times)[int(0.9 * (len(times) - 1))], 2) if times else None,
        "max_s": max(times) if times else None,
    }
    print(json.dumps(summary, ensure_ascii=False, indent=1))
    a.out.write_text(json.dumps({"summary": summary, "rows": rows}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"→ {a.out}")


if __name__ == "__main__":
    main()
