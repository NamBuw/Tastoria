"""Kitchen assistant v3 pieces without a database: router JSON, signed memory, nutrition labels, final checks."""

from __future__ import annotations

import uuid
from types import SimpleNamespace

import pytest

from tastoria.modules.assistant import actions, checks, nutrition, understand
from tastoria.modules.assistant import memory as mem


def test_router_json_is_read_through_fences_and_thinking() -> None:
    text = '<think>hmm</think>```json\n{"y_dinh": "goi_y_mon", "dieu_kien": {"the_mon": ["chua", "xyz"]}}\n```'
    u = understand.parse(text)
    assert u is not None and u.y_dinh == "goi_y_mon"
    assert u.dieu_kien.the_mon == ["chua"]  # unknown codes are dropped, not trusted


@pytest.mark.parametrize("text", ["", "xin chào", '{"y_dinh": "lam_bai_tap"}', "{not json}"])
def test_router_answers_that_are_not_an_intent_are_rejected(text: str) -> None:
    assert understand.parse(text) is None


def test_router_fields_are_cleaned() -> None:
    u = understand.parse(
        '{"y_dinh":"khai_bao","mon":"phở","khai_bao":{"di_ung":["giap_xac","tom"],"tranh_cach_nau":["chien","x"]},'
        '"dieu_kien":{"toi_da_phut":"abc","nang_luong":"rat_doi","loai_mon":"lau"},"doc_lai_tu":"true"}'
    )
    assert u is not None
    assert u.mon == ["phở"] and u.khai_bao.di_ung == ["giap_xac"] and u.khai_bao.tranh_cach_nau == ["chien"]
    assert u.dieu_kien.toi_da_phut is None and u.dieu_kien.nang_luong == "binh_thuong" and u.dieu_kien.loai_mon is None
    assert u.doc_lai_tu is True


class _Client:
    model = "fake"

    def __init__(self, answers: list[str]) -> None:
        self.answers = answers
        self.calls = 0

    def chat(self, messages, tools=None, temperature=0.3):
        self.calls += 1
        return {"content": self.answers.pop(0)}


def test_router_is_asked_once_more_then_gives_up() -> None:
    c = _Client(["không biết", '{"y_dinh":"chao_hoi","tra_loi":"Chào!"}'])
    u = understand.understand(c, [("user", "hi")], {})
    assert u is not None and u.tra_loi == "Chào!" and c.calls == 2
    c = _Client(["a", "b"])
    assert understand.understand(c, [("user", "hi")], {}) is None and c.calls == 2


def test_memory_is_signed_for_one_user() -> None:
    key, me, other = b"k" * 32, uuid.uuid4(), uuid.uuid4()
    m = mem.Memory(goi_y=["Trứng đúc thịt", "Canh cua"], dang_noi="Canh cua")
    m.remember(mem.DishMemo(ten="Canh cua", co=["rau đay"], thieu=["cua đồng"]))
    token = mem.seal(key, me, m)
    back = mem.unseal(key, me, token)
    assert back.goi_y == m.goi_y and back.dish("canh cua").thieu == ["cua đồng"]
    assert mem.unseal(key, other, token) == mem.Memory()  # another user's memory is ignored
    assert mem.unseal(key, me, token[:-3] + "000") == mem.Memory()  # so is an altered one
    assert mem.unseal(key, me, "rác") == mem.Memory()


def test_memory_keeps_the_latest_dishes() -> None:
    m = mem.Memory()
    for i in range(mem.MAX_DISHES + 3):
        m.remember(mem.DishMemo(ten=f"Món {i}"))
    m.remember(mem.DishMemo(ten="món 5", co=["x"]))  # same dish, newer check
    assert len(m.da_tra) == mem.MAX_DISHES and m.da_tra[-1].co == ["x"]


def _recipe(**kw):
    base = {"kcal_per_serving": 300.0, "protein_g": 20.0, "fat_g": 8.0, "carbs_g": 25.0, "fiber_g": 6.0}
    return SimpleNamespace(**(base | {"sodium_mg": 500.0} | kw))


def test_clean_calorie_labels_follow_the_thresholds() -> None:
    assert nutrition.dish_labels(_recipe()) == ["it_beo", "nhieu_dam", "nhieu_xo", "it_muoi", "it_tinh_bot"]
    fatty = _recipe(fat_g=20.0, protein_g=5.0, fiber_g=1.0, sodium_mg=900.0, carbs_g=60.0)
    assert nutrition.dish_labels(fatty) == []
    assert nutrition.dish_labels(_recipe(kcal_per_serving=None)) == []


def test_energy_fit_counts_rice_and_appetite() -> None:
    e = nutrition.Energy("toi", 900.0, {}, 2000, 700, 700.0, 200.0)
    assert e.fit(500) == "vua_bua"  # 500 + 200 rice = 700
    assert e.fit(700) == "hoi_nhieu" and e.fit(900) == "nhieu"
    assert e.fit(900, "cho_phep_nhieu_hon") == "hoi_nhieu"  # "đói, ăn nhiều chút cũng được"
    assert nutrition.Energy("toi", None, {}, None, None, None, 200.0).fit(500) is None  # no consent: no label
    assert nutrition.budget(700, 300.0) == 300.0 and nutrition.budget(700, -50.0) == 210.0  # never below 30 %


def test_checks_catch_forbidden_dishes_banned_ingredients_and_made_up_numbers() -> None:
    fried = SimpleNamespace(name_vi="Gà rán mắm tỏi")
    reply = "Nấu **Gà rán mắm tỏi** nhé, khoảng 950 kcal.\n- Dùng tôm sú tươi"
    got = checks.problems(reply, not_allowed=[fried], excused=set(), banned={"tôm sú"}, data={"kcal": 420})
    assert len(got) == 3
    ok = "Gà rán mắm tỏi không hợp chế độ của bạn.\n- Không dùng tôm sú, thay bằng nấm.\nMón này 420 kcal."
    assert (
        checks.problems(ok, not_allowed=[fried], excused={"Gà rán mắm tỏi"}, banned={"tôm sú"}, data={"kcal": 420})
        == []
    )


def test_names_outside_the_catalog_are_checked_by_their_telling_word() -> None:
    names = ["cá lóc", "cá thu", "nước mắm", "cà chua", "cà tím", "thịt bò", "bắp bò", "hoa hồi", "bánh phở"]
    index = {n: SimpleNamespace(name_vi=n) for n in names}
    fish = SimpleNamespace(limits=SimpleNamespace(ingredient_ok=lambda v: not v.name_vi.startswith("cá")))
    assert actions.lookalike_banned(fish, index, "canh chua cá")  # "cá" is fish; "cà" (tomato) is not
    assert actions.lookalike_banned(fish, index, "cá kho tộ")
    assert not actions.lookalike_banned(fish, index, "canh cà chua")
    assert not actions.lookalike_banned(fish, index, "phở")  # form words only: nothing to go on
    veg = SimpleNamespace(limits=SimpleNamespace(ingredient_ok=lambda v: "bò" not in v.name_vi))
    assert actions.lookalike_banned(veg, index, "xương bò")
    assert actions.lookalike_banned(veg, index, "phở bò")
    assert not actions.lookalike_banned(veg, index, "hồi")


def test_router_labels_dishes_and_ingredients_with_known_codes_only() -> None:
    u = understand.parse(
        '{"y_dinh":"mon_cu_the","mon":["gà rán"],"mon_nhan":{"cach_nau":"chien","nhom_chinh":["gia_cam","xx"],'
        '"di_ung_chinh":["ca","tom"]},"nguyen_lieu_du_kien":["bột chiên",{"ten":"nước mắm","nhom":"gia_vi_dong_vat",'
        '"di_ung":["ca"]},{"ten":"x","nhom":"lạ"},{"nhom":"thit"}]}'
    )
    assert u is not None
    assert u.mon_nhan.cach_nau == "chien" and u.mon_nhan.nhom_chinh == ["gia_cam"] and u.mon_nhan.di_ung_chinh == ["ca"]
    got = [(i.ten, i.nhom, i.di_ung) for i in u.nguyen_lieu_du_kien]
    assert got == [("bột chiên", None, []), ("nước mắm", "gia_vi_dong_vat", ["ca"]), ("x", None, [])]


def test_labels_are_checked_against_the_limits() -> None:
    from tastoria.modules.catalog import service as catalog

    veg = SimpleNamespace(
        limits=SimpleNamespace(excluded_groups=catalog.NON_MEAL_FOOD_GROUPS | {"thit", "ca"}, banned=frozenset())
    )
    assert actions.label_banned(veg, ["thit"], [])
    assert not actions.label_banned(veg, ["do_an_vat"], [])  # non-meal groups are not a diet limit
    fish = SimpleNamespace(limits=SimpleNamespace(excluded_groups=catalog.NON_MEAL_FOOD_GROUPS, banned={"ca"}))
    assert actions.label_banned(fish, ["gia_vi_dong_vat"], ["ca"]) and not actions.label_banned(fish, ["rau_la"], [])


def _dish(name: str, *ingredients: tuple[str, set[str]]) -> SimpleNamespace:
    lines = [SimpleNamespace(ingredient=SimpleNamespace(food_group_code=g, allergen_codes=a)) for g, a in ingredients]
    return SimpleNamespace(name_vi=name, lines=lines)


def test_shrimp_allergy_also_holds_back_molluscs_unless_the_dish_is_named() -> None:
    assert actions.related_shellfish({"giap_xac"}) == {"nhuyen_the"}
    assert actions.related_shellfish({"nhuyen_the", "ca"}) == {"giap_xac"}
    assert not actions.related_shellfish({"giap_xac", "nhuyen_the"}) and not actions.related_shellfish({"ca"})

    squid = _dish("Mực hấp gừng", ("hai_san", {"nhuyen_the"}))
    mixed = _dish("Lẩu tôm mực", ("hai_san", {"nhuyen_the"}), ("hai_san", {"giap_xac"}))
    greens = _dish("Cải xào dầu hào", ("rau_la", set()), ("gia_vi_dong_vat", {"nhuyen_the"}))

    def asks(u: dict, about: str | None = None) -> bool:
        got = understand.Understanding.model_validate(u)
        return actions.asks_for_related(got, about, [squid, mixed, greens], frozenset({"giap_xac"}), {"nhuyen_the"})

    assert asks({"y_dinh": "mon_cu_the", "mon": ["mực hấp gừng"]})
    assert asks({"y_dinh": "cach_nau"}, "Mực hấp gừng") and not asks({"y_dinh": "goi_y_mon"}, "Mực hấp gừng")
    assert asks({"y_dinh": "mon_cu_the", "mon": ["mực sốt lạ"], "mon_nhan": {"di_ung_chinh": ["nhuyen_the"]}})
    assert not asks({"y_dinh": "mon_cu_the", "mon": ["tôm chiên"], "mon_nhan": {"di_ung_chinh": ["giap_xac"]}})
    assert not asks({"y_dinh": "mon_cu_the", "mon": ["lẩu tôm mực"]})
    assert not asks({"y_dinh": "mon_cu_the", "mon": ["cải xào dầu hào"]})


def test_allowed_dishes_are_not_mistaken_for_a_shorter_forbidden_name() -> None:
    bad = [_recipe(name_vi="Gà luộc")]
    assert checks.forbidden_dishes("Bạn làm Gà luộc nhé", bad, set(), {"Trứng gà luộc"}) == ["Gà luộc"]
    assert checks.forbidden_dishes("Bạn làm Trứng gà luộc nhé", bad, set(), {"Trứng gà luộc"}) == []


def test_a_dish_the_user_may_not_eat_must_be_said_so() -> None:
    from tastoria.modules.assistant.service import facts_text

    facts = {"ket_qua": [{"bi_loai": {"ten": "canh chua cá"}, "mon_thay_hop_ho_so": [{"ten": "Trứng ốp la"}]}]}
    assert checks.unsaid_exclusions("App chưa có món này. Bạn mua cá về nấu nhé?", facts) == ["canh chua cá"]
    assert checks.unsaid_exclusions("Canh chua cá có thể không hợp với bạn, thử trứng ốp la nhé.", facts) == []
    assert checks.unsaid_exclusions("Bạn mua cá về nấu nhé?", {"ket_qua": [{"ten": "phở"}]}) == []
    assert checks.unsaid_exclusions(facts_text(facts), facts) == []


def test_accents_tell_fish_from_tomato() -> None:
    tomato, sour = _dish("Canh cà chua trứng"), _dish("Canh chua cá lóc")
    assert actions.find_dish([tomato], "canh chua cá") == (None, [])
    assert actions.find_dish([tomato, sour], "canh chua cá")[0] is sour
    assert actions.find_dish([tomato], "canh ca chua trung")[0] is tomato
    index = {"ca tim": SimpleNamespace(name_vi="cà tím"), "ca thu": SimpleNamespace(name_vi="cá thu")}
    assert actions.find_ingredient(index, "cá").name_vi == "cá thu"


def test_bought_dishes_with_hidden_shrimp_are_known() -> None:
    for name in ("Bún bò Huế", "Bún đậu mắm tôm", "bánh cuốn nóng", "Hủ tiếu Nam Vang"):
        assert "giap_xac" in actions.hidden_allergens(name), name
    for name in ("Cơm tấm sườn bì chả", "Phở gà", "chè đậu xanh", "dưa hấu"):
        assert "giap_xac" not in actions.hidden_allergens(name), name


def test_router_ideas_outside_the_catalog_keep_known_codes_only() -> None:
    u = understand.parse(
        '{"y_dinh":"mon_ngoai","goi_y_ngoai":[{"ten":"bánh flan","cach_nau":"hap","nhom":["trung","sua","x"],'
        '"di_ung":["sua","trung","y"]},"chè đậu xanh",{"nhom":["sua"]}]}'
    )
    assert u is not None and [x.ten for x in u.goi_y_ngoai] == ["bánh flan", "chè đậu xanh"]
    assert u.goi_y_ngoai[0].nhom == ["trung", "sua"] and u.goi_y_ngoai[0].di_ung == ["sua", "trung"]


def test_notes_are_kept_across_turns_and_can_be_taken_back() -> None:
    m = mem.Memory()
    m.note(["nấu cho 4 người", "không ăn cay"])
    m.note(["Không ăn cay", "tối nay ăn nhẹ"])  # the same note twice is kept once
    assert m.ghi_nho == ["nấu cho 4 người", "không ăn cay", "tối nay ăn nhẹ"]
    m.note([], ["không ăn cay"])
    assert m.ghi_nho == ["nấu cho 4 người", "tối nay ăn nhẹ"] and m.for_llm()["ghi_nho"] == m.ghi_nho
    m.note([f"ý {i}" for i in range(20)])
    assert len(m.ghi_nho) == mem.MAX_NOTES and m.ghi_nho[-1] == "ý 19"
    key, uid = mem.derive_key("k"), uuid.uuid4()
    assert mem.unseal(key, uid, mem.seal(key, uid, m)).ghi_nho == m.ghi_nho


def test_the_chat_is_re_read_up_to_a_budget_newest_first() -> None:
    turns = [("user", "u" * 100), ("assistant", "a" * 5000)] * 10 + [("user", "câu mới")]
    got = understand.recent_turns(turns, budget=1000, assistant_chars=300)
    assert got[0]["role"] == "user" and got[-1] == {"role": "user", "content": "câu mới"}
    assert sum(len(m["content"]) for m in got) <= 1000 and all(len(m["content"]) <= 300 for m in got)
    assert len(understand.recent_turns(turns[:4], budget=100_000, assistant_chars=300)) == 4  # short chat: all of it
    assert understand.recent_turns([("user", "x" * 5000)], budget=10, assistant_chars=10)[0]["content"] == "x" * 5000
