"""ML module A (GET /quick-cook) and module B (POST /assistant/messages, with a fake LLM) over the real KB catalog."""

from __future__ import annotations

import json
from typing import Any

import pytest
from fastapi.testclient import TestClient
from kb_helpers import API, stock_for, user

MAN = "Ba chỉ chiên nước mắm"


@pytest.fixture
def h(kb_client: TestClient) -> dict:
    return user(kb_client)


def test_quick_cook_ranks_cookable_dishes_first(kb_client: TestClient, kb_db, h: dict) -> None:
    stock_for(kb_client, h, kb_db, MAN, prefer=False)
    r = kb_client.get(f"{API}/quick-cook", params={"limit": 50}, headers=h)
    assert r.status_code == 200, r.text
    page = r.json()
    assert page["model_version"] and page["model_version"].startswith("lr-")
    items = page["items"]
    assert items and all(0 < it["covered_share"] <= 1 for it in items)  # nothing-covered dishes are hidden
    assert all(it["fully_covered"] or it["covered_share"] >= 0.5 for it in items)  # under 50 %: not shown
    everything = kb_client.get(f"{API}/quick-cook", params={"limit": 1, "min_covered": 0}, headers=h).json()
    assert everything["total"] >= page["total"]
    assert any(
        not it["fully_covered"] and it["covered_share"] < 0.5
        for it in kb_client.get(f"{API}/quick-cook", params={"limit": 100, "min_covered": 0}, headers=h).json()["items"]
    )
    full = [it["fully_covered"] for it in items]
    assert full == sorted(full, reverse=True)  # enough-ingredients dishes first
    first = next(it for it in items if it["recipe"]["name_vi"] == MAN)
    assert first["fully_covered"] and not first["missing"] and first["have"]
    partial = next((it for it in items if not it["fully_covered"]), None)
    if partial is not None:
        roles = [m["role"] for m in partial["missing"]]
        order = {"main": 0, "side": 1, "seasoning": 2}
        assert roles == sorted(roles, key=order.__getitem__)

    only = kb_client.get(f"{API}/quick-cook", params={"only_enough": True, "slot": "man"}, headers=h).json()
    assert only["items"] and all(it["fully_covered"] and it["recipe"]["slot"] == "man" for it in only["items"])


def test_quick_cook_needs_a_user(kb_client: TestClient) -> None:
    assert kb_client.get(f"{API}/quick-cook").status_code == 401


class FakeLLM:
    """Scripted OpenAI-style answers; records what it was sent."""

    model = "fake/llm"

    def __init__(self, script: list[dict[str, Any]]) -> None:
        self.script = list(script)
        self.sent: list[list[dict[str, Any]]] = []

    def chat(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]] | None = None) -> dict[str, Any]:
        self.sent.append(json.loads(json.dumps(messages, ensure_ascii=False)))
        return self.script.pop(0)


def _call(name: str, args: dict[str, Any], i: int = 0) -> dict[str, Any]:
    return {
        "id": f"c{i}",
        "type": "function",
        "function": {"name": name, "arguments": json.dumps(args, ensure_ascii=False)},
    }


@pytest.fixture
def llm(kb_app):
    old = kb_app.state.assistant.client
    holder: dict[str, FakeLLM] = {}

    def install(script: list[dict[str, Any]]) -> FakeLLM:
        holder["f"] = kb_app.state.assistant.client = FakeLLM(script)
        return holder["f"]

    yield install
    kb_app.state.assistant.client = old


def _ask(client: TestClient, h: dict, text: str, *, consent: bool = True):
    body = {"messages": [{"role": "user", "content": text}], "share_with_external_ai": consent}
    return client.post(f"{API}/assistant/messages", json=body, headers=h)


def test_assistant_reads_the_fridge_then_ranks_dishes(kb_client: TestClient, kb_db, h: dict, llm) -> None:
    stock_for(kb_client, h, kb_db, MAN, prefer=False)
    fake = llm(
        [
            {"content": "", "tool_calls": [_call("goi_y_mon", {"loai_mon": "man", "so_mon": 3}, 1)]},
            {"content": f"Tối nay nấu **{MAN}** nhé, tủ đủ đồ."},
        ]
    )
    r = _ask(kb_client, h, "Tối nay nấu gì?")
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["reply"].startswith("Tối nay") and out["model"] == "fake/llm"
    assert [t["name"] for t in out["tools_used"]] == ["doc_tu_lanh", "goi_y_mon"]  # fridge read before the 1st call
    assert any(x["name_vi"] == MAN and x["fully_covered"] for x in out["recipes"])
    prefix = "TỦ LẠNH HIỆN TẠI: "
    fridge = json.loads(next(m["content"] for m in fake.sent[0] if m["content"].startswith(prefix))[len(prefix) :])
    assert fridge["so_nguyen_lieu"] >= 1 and all("ten" in x for x in fridge["do_trong_tu"])
    sent = json.dumps(fake.sent, ensure_ascii=False)
    assert "@" not in sent  # no email or account data goes to the LLM


def test_assistant_checks_an_off_catalog_dish(kb_client: TestClient, kb_db, h: dict, llm) -> None:
    stock_for(kb_client, h, kb_db, MAN, prefer=False)
    fake = llm(
        [
            {"content": "", "tool_calls": [_call("lay_cong_thuc", {"ten_mon": "Beef Wellington"})]},
            {
                "content": "",
                "tool_calls": [_call("doi_chieu_nguyen_lieu", {"nguyen_lieu": ["thịt ba chỉ", "bột ngàn lớp xyz"]}, 1)],
            },
            {"content": "Bạn đã có bột ngàn lớp chưa?"},
        ]
    )
    r = _ask(kb_client, h, "Cho tôi công thức beefsteak Wellington")
    assert r.status_code == 200, r.text
    recipe = json.loads(fake.sent[1][-1]["content"])
    assert recipe.get("khong_tim_thay") is True
    check = json.loads(fake.sent[2][-1]["content"])
    states = {x["ten"]: x["trang_thai"] for x in check["nguyen_lieu"]}
    assert states["bột ngàn lớp xyz"] == "không rõ"
    assert states["thịt ba chỉ"] in ("có", "thiếu", "thay được")


def test_assistant_needs_consent_and_a_key(kb_client: TestClient, h: dict, llm, kb_app) -> None:
    llm([{"content": "x"}])
    r = _ask(kb_client, h, "chào", consent=False)
    assert r.status_code == 403 and r.json()["code"] == "consent_required"
    kb_app.state.assistant.client = None
    r = _ask(kb_client, h, "chào")
    assert r.status_code == 503 and r.json()["code"] == "service_unavailable"


def test_assistant_filters_module_a_by_taste_and_main_ingredient(kb_client: TestClient, kb_db, h: dict, llm) -> None:
    from kb_helpers import q

    sour_meat = q(
        kb_db,
        "SELECT r.name_vi FROM recipes r JOIN recipe_tags t ON t.recipe_id = r.id AND t.tag_code = 'chua' "
        "WHERE r.status = 'published' AND r.slot = 'man' AND EXISTS (SELECT 1 FROM recipe_ingredients ri "
        "JOIN ingredients i ON i.id = ri.ingredient_id WHERE ri.recipe_id = r.id AND ri.role = 'main' "
        "AND i.food_group_code = 'thit') ORDER BY r.name_vi LIMIT 1",
    ).scalar()
    assert sour_meat
    stock_for(kb_client, h, kb_db, sour_meat, MAN, prefer=False)
    args = {"loai_mon": "man", "the_mon": ["chua"], "nguyen_lieu_chinh": ["thit"], "so_mon": 8}
    fake = llm([{"content": "", "tool_calls": [_call("goi_y_mon", args)]}, {"content": "ok"}])
    r = _ask(kb_client, h, "Món mặn chua có thịt?")
    assert r.status_code == 200, r.text
    out = json.loads(fake.sent[1][-1]["content"])
    names = [m["ten"] for m in out["mon"]]
    assert sour_meat in names  # stocked, sour, meat as a main ingredient
    assert all("chua" in m["the"] and m["loai"] == "man" for m in out["mon"])


def test_assistant_adds_forgotten_tastes_and_falls_back_to_near_dishes(
    kb_client: TestClient, kb_db, h: dict, llm
) -> None:
    # Only one herb in the fridge, and the model forgets "chua": the server adds the taste the user wrote, and since
    # no dish is half covered it returns the closest sour meat dishes with what to buy. A second call may drop the
    # taste (relaxing).
    from kb_helpers import add_lot, q

    herb = q(
        kb_db,
        "SELECT i.name_vi FROM recipes r JOIN recipe_tags t ON t.recipe_id = r.id AND t.tag_code = 'chua' "
        "JOIN recipe_ingredients ri ON ri.recipe_id = r.id AND ri.role = 'seasoning' "
        "JOIN ingredients i ON i.id = ri.ingredient_id AND NOT i.is_staple "
        "WHERE r.status = 'published' AND r.slot = 'man' GROUP BY i.name_vi ORDER BY count(*) DESC, i.name_vi LIMIT 1",
    ).scalar()
    assert herb
    add_lot(kb_client, h, kb_db, herb, 100)
    fake = llm(
        [
            {"content": "", "tool_calls": [_call("goi_y_mon", {"loai_mon": "man", "nguyen_lieu_chinh": ["thit"]})]},
            {"content": "", "tool_calls": [_call("goi_y_mon", {"loai_mon": "man", "so_mon": 8}, 1)]},
            {"content": ""},  # the model says nothing …
            {"content": ""},  # … twice: the server lists the dishes itself
        ]
    )
    r = _ask(kb_client, h, "Tôi muốn món mặn có vị chua và có thịt")
    assert r.status_code == 200, r.text
    first = json.loads(fake.sent[1][-1]["content"])
    assert first["mon"] and "ghi_chu" in first
    assert all("chua" in m["the"] and not m["du_do"] and m["thieu"] for m in first["mon"])
    second = json.loads(fake.sent[2][-1]["content"])
    assert any("chua" not in m["the"] for m in second["mon"])  # not forced again
    out = r.json()
    assert out["recipes"] and out["reply"].startswith("Mình tìm được")
    assert out["recipes"][0]["name_vi"] in out["reply"]
