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

    def chat(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]] | None = None, temperature: float = 0.3
    ) -> dict[str, Any]:
        self.sent.append(json.loads(json.dumps(messages, ensure_ascii=False)))
        return self.script.pop(0)


@pytest.fixture
def llm(kb_app):
    old = kb_app.state.assistant.client
    holder: dict[str, FakeLLM] = {}

    def install(script: list[dict[str, Any]]) -> FakeLLM:
        holder["f"] = kb_app.state.assistant.client = FakeLLM(script)
        return holder["f"]

    yield install
    kb_app.state.assistant.client = old


def _route(intent: str, **fields: Any) -> dict[str, Any]:
    """What the router LLM (step 1) answers: one JSON object."""
    return {"content": json.dumps({"y_dinh": intent, **fields}, ensure_ascii=False)}


def _ask(client: TestClient, h: dict, text: str, *, consent: bool = True, history=(), memory: str | None = None):
    msgs = [*history, {"role": "user", "content": text}]
    body: dict[str, Any] = {"messages": msgs, "share_with_external_ai": consent}
    if memory:
        body["memory"] = memory
    return client.post(f"{API}/assistant/messages", json=body, headers=h)


def _system(sent: list[dict[str, Any]], prefix: str) -> Any:
    return json.loads(next(m["content"] for m in sent if m["content"].startswith(prefix))[len(prefix) :])


def test_assistant_understands_then_ranks_with_module_a_then_writes(kb_client: TestClient, kb_db, h: dict, llm) -> None:
    stock_for(kb_client, h, kb_db, MAN, prefer=False)
    fake = llm([_route("goi_y_mon", dieu_kien={"loai_mon": "man"}), {"content": f"Tối nay nấu **{MAN}** nhé."}])
    r = _ask(kb_client, h, "hôm nay đói quá ăn nhiều xíu cũng được giờ ta có gì để nấu đây")
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["reply"].startswith("Tối nay") and out["intent"] == "goi_y_mon" and out["memory"]
    assert len(fake.sent) == 2  # understand + write, no tool rounds
    assert [t["name"] for t in out["tools_used"]] == ["hieu_cau_hoi", "goi_y_mon", "doc_tu_lanh"]
    assert any(x["name_vi"] == MAN and x["fully_covered"] for x in out["recipes"])
    facts = _system(fake.sent[1], "KẾT QUẢ: ")
    assert MAN in [m["ten"] for m in facts["mon"]] and all(m["loai"] == "man" for m in facts["mon"])
    assert all("dinh_duong_1_phan" in m for m in facts["mon"])
    assert _system(fake.sent[1], "TỦ LẠNH: ")
    assert "@" not in json.dumps(fake.sent, ensure_ascii=False)  # no email or account data goes to the LLM


def test_no_transaction_is_held_open_while_the_llm_thinks(kb_client: TestClient, kb_db, h: dict, llm) -> None:
    """Postgres closes a connection idle in a transaction after 30 s; a slow NIM answer must not cost the reply."""
    from kb_helpers import q

    stock_for(kb_client, h, kb_db, MAN, prefer=False)
    fake = llm([_route("goi_y_mon"), {"content": "Có mấy món nè."}])
    held: list[int] = []
    chat = fake.chat

    def watched(messages, tools=None):
        held.append(
            q(
                kb_db,
                "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() "
                "AND state LIKE 'idle in transaction%' AND pid <> pg_backend_pid()",
            ).scalar_one()
        )
        return chat(messages, tools)

    fake.chat = watched
    assert _ask(kb_client, h, "tối nay nấu gì").status_code == 200
    assert held == [0, 0]


def test_a_greeting_is_answered_by_the_router_alone(kb_client: TestClient, h: dict, llm) -> None:
    fake = llm([_route("chao_hoi", tra_loi="Chào fen! Nay nấu gì nè?")])
    r = _ask(kb_client, h, "hi fen, nay giúp tôi xíu nhé")
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["reply"] == "Chào fen! Nay nấu gì nè?" and out["intent"] == "chao_hoi"
    assert len(fake.sent) == 1 and not out["recipes"]
    assert not any(m["content"].startswith("TỦ LẠNH") for m in fake.sent[0])  # nothing read for a greeting


def test_follow_up_reuses_the_checked_dish_without_reading_again(kb_client: TestClient, kb_db, h: dict, llm) -> None:
    stock_for(kb_client, h, kb_db, MAN, prefer=False)
    llm([_route("goi_y_mon", dieu_kien={"loai_mon": "man"}), {"content": "Có mấy món nè."}])
    first = _ask(kb_client, h, "Tối nay nấu gì?").json()
    history = [{"role": "user", "content": "Tối nay nấu gì?"}, {"role": "assistant", "content": first["reply"]}]
    fake = llm([_route("hoi_tiep", mon=[MAN]), {"content": "Món đó tủ đủ đồ rồi."}])
    r = _ask(kb_client, h, "món đầu tiên ấy, còn thiếu gì không?", history=history, memory=first["memory"])
    assert r.status_code == 200, r.text
    memo_view = _system(fake.sent[0], "BỘ NHỚ CUỘC CHAT: ")
    assert MAN in memo_view["mon_vua_goi_y"].values()  # the router sees what was suggested
    facts = _system(fake.sent[1], "KẾT QUẢ: ")
    assert facts["ket_qua"][0]["ten"] == MAN and "da_tra" in facts["ket_qua"][0]  # from memory, not checked again
    assert "lay_cong_thuc" not in [t["name"] for t in r.json()["tools_used"]]
    tampered = first["memory"][:-4] + "abcd"
    fake = llm([_route("hoi_tiep", mon=[MAN]), {"content": "ok"}])
    _ask(kb_client, h, "món đó thiếu gì?", history=history, memory=tampered)
    assert not any(m["content"].startswith("BỘ NHỚ CUỘC CHAT") for m in fake.sent[0])  # altered memory: ignored


def _fried_poultry(kb_db) -> str:
    from kb_helpers import q

    name = q(
        kb_db,
        "SELECT r.name_vi FROM recipes r WHERE r.status = 'published' AND r.method_code = 'chien' AND EXISTS ("
        "SELECT 1 FROM recipe_ingredients ri JOIN ingredients i ON i.id = ri.ingredient_id WHERE ri.recipe_id = r.id "
        "AND ri.role = 'main' AND i.food_group_code = 'gia_cam') ORDER BY r.name_vi LIMIT 1",
    ).scalar()
    assert name
    return name


def test_weight_loss_diet_never_offers_fried_dishes(kb_client: TestClient, kb_db, h: dict, llm) -> None:
    fried = _fried_poultry(kb_db)
    stock_for(kb_client, h, kb_db, fried, prefer=False)
    assert kb_client.put(f"{API}/me/diet", json={"diet_code": "giam_can"}, headers=h).status_code == 200
    page = kb_client.get(f"{API}/quick-cook", params={"limit": 100, "min_covered": 0}, headers=h).json()
    assert page["items"] and all(it["recipe"]["method_code"] != "chien" for it in page["items"])

    fake = llm([_route("mon_cu_the", mon=[fried]), {"content": f"{fried} không hợp chế độ, thử món khác nhé."}])
    r = _ask(kb_client, h, f"muốn ăn {fried.lower()}")
    assert r.status_code == 200, r.text
    facts = _system(fake.sent[1], "KẾT QUẢ: ")["ket_qua"][0]
    assert facts["bi_loai"]["ten"] == fried and "cách nấu" in facts["bi_loai"]["ly_do"]
    assert "giảm cân" not in facts["bi_loai"]["ly_do"]  # the action, not the reason, goes to the LLM
    assert facts["mon_thay_hop_ho_so"]
    from kb_helpers import q

    fried_names = {r[0] for r in q(kb_db, "SELECT name_vi FROM recipes WHERE method_code = 'chien'")}
    assert not {m["ten"] for m in facts["mon_thay_hop_ho_so"]} & fried_names
    card = _system(fake.sent[1], "HỒ SƠ: ")
    assert card["tranh_cach_nau"] == ["chiên, rán"] and "che_do_an" not in card  # "giảm cân" is not sent


def test_a_dish_outside_the_catalog_is_judged_on_the_routers_labels(kb_client: TestClient, kb_db, h: dict, llm) -> None:
    """"gà rán" is not a catalog dish: the router says it is fried poultry, the server finds it off a weight-loss
    diet and offers chicken cooked another way; nothing is guessed from the words of the name."""
    from kb_helpers import q

    stock_for(kb_client, h, kb_db, _fried_poultry(kb_db), prefer=False)  # chicken in the fridge
    assert kb_client.put(f"{API}/me/diet", json={"diet_code": "giam_can"}, headers=h).status_code == 200
    label = {"cach_nau": "chien", "nhom_chinh": ["gia_cam"], "di_ung_chinh": []}
    fake = llm([_route("mon_cu_the", mon=["gà rán kiểu Hàn"], mon_nhan=label), {"content": "Món đó không hợp nhé."}])
    r = _ask(kb_client, h, "muốn ăn gà rán kiểu Hàn")
    assert r.status_code == 200, r.text
    facts = _system(fake.sent[1], "KẾT QUẢ: ")["ket_qua"][0]
    assert facts["bi_loai"] == {"ten": "gà rán kiểu Hàn", "ngoai_kho": True, "ly_do": facts["bi_loai"]["ly_do"]}
    assert "chiên" in facts["bi_loai"]["ly_do"]
    poultry = {
        n
        for (n,) in q(
            kb_db,
            "SELECT DISTINCT r.name_vi FROM recipes r JOIN recipe_ingredients ri ON ri.recipe_id = r.id JOIN ingredients"
            " i ON i.id = ri.ingredient_id WHERE ri.role = 'main' AND i.food_group_code = 'gia_cam'",
        )
    }
    alts = {m["ten"] for m in facts["mon_thay_hop_ho_so"]}
    assert alts and alts <= poultry  # chicken cooked another way, not just any dish


def test_what_the_user_said_early_is_remembered_later(kb_client: TestClient, kb_db, h: dict, llm) -> None:
    stock_for(kb_client, h, kb_db, MAN, prefer=False)
    fake = llm([_route("goi_y_mon", ghi_nho=["nấu cho 4 người", "không ăn cay"]), {"content": "Có mấy món nè."}])
    first = _ask(kb_client, h, "nhà mình 4 người, không ai ăn cay, tối nay nấu gì").json()
    history = [{"role": "user", "content": "nhà mình 4 người…"}, {"role": "assistant", "content": first["reply"]}]
    memory = first["memory"]
    for text in ["ok", "còn món nào khác không", "thôi được"]:  # turns go by
        llm([_route("chao_hoi", tra_loi="Dạ.")])
        out = _ask(kb_client, h, text, history=history, memory=memory).json()
        history += [{"role": "user", "content": text}, {"role": "assistant", "content": out["reply"]}]
        memory = out["memory"]
    fake = llm([_route("goi_y_mon", bo_ghi_nho=["không ăn cay"]), {"content": "Ok."}])
    out = _ask(kb_client, h, "giờ ăn cay được rồi, gợi ý lại đi", history=history, memory=memory).json()
    assert _system(fake.sent[0], "BỘ NHỚ CUỘC CHAT: ")["ghi_nho"] == ["nấu cho 4 người", "không ăn cay"]
    assert _system(fake.sent[1], "BỘ NHỚ: ")["ghi_nho"] == ["nấu cho 4 người"]  # the writer sees it, minus the taken back
    assert sum(m["role"] == "user" for m in fake.sent[0]) == 5  # the short chat is re-read whole


def test_avoid_fried_setting_filters_quick_cook(kb_client: TestClient, kb_db, h: dict) -> None:
    fried = _fried_poultry(kb_db)
    stock_for(kb_client, h, kb_db, fried, prefer=False)
    tz = kb_client.get(f"{API}/me/settings", headers=h).json()["timezone"]
    r = kb_client.put(f"{API}/me/settings", json={"timezone": tz, "avoid_fried": True}, headers=h)
    assert r.status_code == 200 and r.json()["avoid_fried"] is True
    page = kb_client.get(f"{API}/quick-cook", params={"limit": 100, "min_covered": 0}, headers=h).json()
    assert all(it["recipe"]["method_code"] != "chien" for it in page["items"])


def test_a_reply_naming_a_forbidden_dish_is_rewritten_then_replaced(kb_client: TestClient, kb_db, h: dict, llm) -> None:
    fried = _fried_poultry(kb_db)
    stock_for(kb_client, h, kb_db, fried, MAN, prefer=False)
    assert kb_client.put(f"{API}/me/diet", json={"diet_code": "giam_can"}, headers=h).status_code == 200
    bad = {"content": f"Nấu **{fried}** đi, ngon lắm."}
    fake = llm([_route("goi_y_mon"), bad, bad])
    r = _ask(kb_client, h, "tối nay ăn gì")
    assert r.status_code == 200, r.text
    assert len(fake.sent) == 3 and "không hợp hồ sơ" in fake.sent[2][-1]["content"]  # one rewrite asked
    out = r.json()
    assert fried not in out["reply"] and out["reply"].startswith("Mình tìm được")  # then built from the facts


def test_allergy_said_in_chat_filters_the_chat_and_offers_to_save(kb_client: TestClient, kb_db, h: dict, llm) -> None:
    from kb_helpers import q

    shrimp = q(
        kb_db,
        "SELECT r.name_vi FROM recipes r WHERE r.status = 'published' AND EXISTS (SELECT 1 FROM recipe_ingredients ri "
        "JOIN ingredient_allergens a ON a.ingredient_id = ri.ingredient_id AND a.allergen_code = 'giap_xac' "
        "WHERE ri.recipe_id = r.id) ORDER BY r.name_vi LIMIT 1",
    ).scalar()
    stock_for(kb_client, h, kb_db, shrimp, MAN, prefer=False)
    fake = llm([_route("khai_bao", khai_bao={"di_ung": ["giap_xac"]})])
    first = _ask(kb_client, h, "à quên, tôi bị dị ứng tôm nhé").json()
    assert len(fake.sent) == 1 and first["profile_suggestion"]["allergen_codes"] == ["giap_xac"]
    assert "Lưu vào hồ sơ" in first["reply"]
    history = [{"role": "user", "content": "à quên, tôi bị dị ứng tôm nhé"}, {"role": "assistant", "content": "ok"}]
    fake = llm([_route("goi_y_mon", dieu_kien={"so_mon": 8}), {"content": "Mấy món nè."}])
    r = _ask(kb_client, h, "giờ nấu gì", history=history, memory=first["memory"])
    names = [m["ten"] for m in _system(fake.sent[1], "KẾT QUẢ: ")["mon"]]
    assert names and shrimp not in names
    assert r.json()["profile_suggestion"] is None  # offered once, when said
    profile = kb_client.get(f"{API}/me/profile", headers=h).json()
    assert profile["allergen_codes"] == []  # nothing saved without the button


def test_profile_allergies_are_not_sent_to_the_llm(kb_client: TestClient, kb_db, h: dict, llm) -> None:
    stock_for(kb_client, h, kb_db, MAN, prefer=False)
    assert kb_client.put(f"{API}/me/allergens", json={"allergen_codes": ["giap_xac"]}, headers=h).status_code == 200
    fake = llm([_route("goi_y_mon"), {"content": "ok"}])
    _ask(kb_client, h, "nấu gì")
    card = _system(fake.sent[1], "HỒ SƠ: ")
    assert "giap_xac" not in json.dumps(card) and card["co_nguyen_lieu_bi_loai"]
    assert "giap_xac" not in json.dumps(fake.sent[1], ensure_ascii=False)


def test_energy_today_goes_to_the_app_not_the_llm(kb_client: TestClient, kb_db, h: dict, llm) -> None:
    body = {"meal_slot": "trua", "title": "Cơm gà", "source_type": "manual", "kcal": 640, "fat_g": 20}
    assert kb_client.post(f"{API}/meal-logs", json=body, headers=h).status_code == 201
    fake = llm([_route("dinh_duong"), {"content": "Bạn xem thẻ bên dưới nhé."}])
    out = _ask(kb_client, h, "nãy giờ ăn bao nhiêu calo rồi").json()
    assert out["nutrition"]["da_an_kcal"] == 640 and out["nutrition"]["da_an_macros"]["beo_g"] == 20
    assert "640" not in json.dumps(fake.sent, ensure_ascii=False)


def test_unreadable_router_falls_back_to_the_agent_loop(kb_client: TestClient, h: dict, llm) -> None:
    fake = llm([{"content": "xin lỗi"}, {"content": "vẫn không phải JSON"}, {"content": "Chào bạn!"}])
    out = _ask(kb_client, h, "chào").json()
    assert out["intent"] == "agent" and out["reply"] == "Chào bạn!" and len(fake.sent) == 3


def test_assistant_needs_consent_and_a_key(kb_client: TestClient, h: dict, llm, kb_app) -> None:
    llm([{"content": "x"}])
    r = _ask(kb_client, h, "chào", consent=False)
    assert r.status_code == 403 and r.json()["code"] == "consent_required"
    kb_app.state.assistant.client = None
    r = _ask(kb_client, h, "chào")
    assert r.status_code == 503 and r.json()["code"] == "service_unavailable"
