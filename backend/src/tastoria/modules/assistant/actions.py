"""The middle step of the kitchen assistant (PLAN-ML v3 §4.3): the server does the work the router asked for.

No LLM here. Every dish comes from module A (meal.quick_cook) or the catalog, always after the hard filters (profile
allergens and diet, avoided cooking methods, limits said in the chat); every number from the catalog or the journal.
The result (`facts`) is what the writer may talk about, nothing else.
"""

from __future__ import annotations

import unicodedata
import uuid
from collections.abc import Iterable
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy.orm import Session

from tastoria.core.auth import AuthUser
from tastoria.modules.assistant import memory as mem
from tastoria.modules.assistant import nutrition, prompts
from tastoria.modules.assistant.schemas import AssistantRecipe, AssistantToolUse
from tastoria.modules.assistant.understand import DishLabel, ExpectedIngredient, Understanding
from tastoria.modules.catalog import service as catalog
from tastoria.modules.catalog.schemas import IngredientView, RecipeView
from tastoria.modules.meal import service as meal
from tastoria.modules.meal.schemas import QuickCookItem
from tastoria.modules.pantry import service as pantry
from tastoria.modules.profile import service as profile
from tastoria.modules.substitute import service as substitute

FRESH_VI = {"dung_ngay": "dùng ngay", "dung_som": "nên dùng sớm", "tuoi": "tươi", "kiem_tra": "cần kiểm tra"}
DEFAULT_DISHES = 4
RANK_POOL = 40  # module A ranks this many before the nutrition filter and the soft reordering
ALTERNATIVES = 3
WHY_VI = {
    "cach_nau": "cách nấu ({method}) không hợp chế độ ăn của người dùng",
    "nguyen_lieu": "có nguyên liệu không hợp hồ sơ ăn uống của người dùng",
}
STEP_INTENTS = {"cach_nau"}


def norm(s: str) -> str:
    s = unicodedata.normalize("NFD", s.strip().lower()).replace("đ", "d")
    return " ".join("".join(ch for ch in s if unicodedata.category(ch) != "Mn").split())


@dataclass
class Turn:
    """Everything one request knows, read once from the database (PLAN-ML v3 §3)."""

    session: Session
    meal_deps: meal.MealDeps
    user: AuthUser
    memory: mem.Memory
    u: Understanding
    extra: meal.ExtraLimits
    limits: meal.Limits
    energy: nutrition.Energy
    priorities: tuple[str, ...]
    have_ids: set[uuid.UUID]
    fridge_version: str
    cards: dict[uuid.UUID, AssistantRecipe] = field(default_factory=dict)
    used: list[AssistantToolUse] = field(default_factory=list)
    banned_names: set[str] = field(default_factory=set)  # ingredients flagged khong_hop_ho_so this turn
    excused: set[str] = field(default_factory=set)  # excluded dishes the reply may name (as excluded)
    refreshed: set[str] = field(default_factory=set)  # dishes checked against the fridge in this turn

    def card(self, rid: uuid.UUID, name: str, share: float | None = None, full: bool | None = None) -> None:
        self.cards.setdefault(rid, AssistantRecipe(id=rid, name_vi=name, covered_share=share, fully_covered=full))

    def remember(self, memo: mem.DishMemo) -> None:
        self.memory.remember(memo)
        self.refreshed.add(memo.ten)

    def tool(self, name: str, summary: str) -> None:
        if all(t.name != name for t in self.used):
            self.used.append(AssistantToolUse(name=name, summary_vi=summary))

    @property
    def fridge_changed(self) -> bool:
        return self.memory.tu != self.fridge_version

    def published(self) -> dict[uuid.UUID, RecipeView]:
        return {r.id: r for r in catalog.published_recipes(self.session)}


# ---------------------------------------------------------------- building the turn


def _ingredient_index(session: Session) -> dict[str, IngredientView]:
    return {norm(v.name_vi): v for v in catalog.active_ingredients(session).values()}


def find_ingredient(index: dict[str, IngredientView], name: str) -> IngredientView | None:
    q = norm(name)
    if not q:
        return None
    if q in index:
        return index[q]
    hits = sorted((k for k in index if k.startswith(q + " ") or q.startswith(k + " ")), key=len)
    return index[hits[0]] if hits else None


# Words that say how or in what form, not what: "xương bò" is about "bò", "canh chua cá" about "cá".
_FORM_WORDS = frozenset(
    "thịt xương lá hạt bột nước tươi khô non già sợi củ quả rau con miếng lát phi lê ta tây trắng đỏ đen xanh vàng "
    "canh bún phở bánh cơm xôi cháo lẩu gỏi chè chua ngọt cay mặn kho nướng chiên rán xào luộc hấp hầm sốt om rim "
    "nấu trộn muối ngâm áp chảo".split()
)


def _telling_words(name: str) -> set[str]:
    # Accents kept on purpose: "cá" (fish) is not "cà" (tomato, eggplant).
    return {w for w in unicodedata.normalize("NFC", name.lower()).split() if w not in _FORM_WORDS}


def lookalike_banned(t: Turn, index: dict[str, IngredientView], name: str) -> bool:
    """Safety net under the LLM's labels, for a name the catalog does not know: the catalog ingredients sharing a
    telling word with it ("bò" in "xương bò", "cá" in "canh chua cá"); when most of them are outside the user's
    limits, so is the name. It can only flag, never clear: a missed label must not let an allergen through."""
    words = _telling_words(name)
    near = [v for v in index.values() if words & _telling_words(v.name_vi)] if words else []
    return bool(near) and 2 * sum(not t.limits.ingredient_ok(v) for v in near) > len(near)


def label_banned(t: Turn, groups: Iterable[str], allergens: Iterable[str]) -> bool:
    """The LLM's food-group and allergen codes for something the catalog does not know, against the user's limits."""
    diet_groups = t.limits.excluded_groups - catalog.NON_MEAL_FOOD_GROUPS
    return bool(set(groups) & diet_groups or set(allergens) & t.limits.banned)


def chat_limits(session: Session, limits: mem.ChatLimits, also_have: list[str]) -> meal.ExtraLimits:
    index = _ingredient_index(session)
    banned = {i.id for n in limits.nguyen_lieu if (i := find_ingredient(index, n)) is not None}
    bought = {i.id for n in also_have if (i := find_ingredient(index, n)) is not None}
    return meal.ExtraLimits(
        allergens=frozenset(limits.di_ung),
        methods=frozenset(limits.cach_nau),
        ingredient_ids=frozenset(banned),
        also_have=frozenset(bought),
    )


def merge_declared(memory: mem.Memory, u: Understanding) -> bool:
    """Limits said this turn join the chat's; True when something new was said."""
    g = memory.gioi_han
    before = g.model_dump()
    g.di_ung = list(dict.fromkeys([*g.di_ung, *u.khai_bao.di_ung]))
    g.cach_nau = list(dict.fromkeys([*g.cach_nau, *u.khai_bao.tranh_cach_nau]))
    g.nguyen_lieu = list(dict.fromkeys([*g.nguyen_lieu, *u.khai_bao.tranh_nguyen_lieu]))[:20]
    return g.model_dump() != before


def build_turn(
    session: Session, meal_deps: meal.MealDeps, user: AuthUser, memory: mem.Memory, u: Understanding, bought: list[str]
) -> Turn:
    extra = chat_limits(session, memory.gioi_han, bought)
    turn_methods = frozenset(u.dieu_kien.tranh_cach_nau)  # "lượt này không muốn đồ chiên": this turn only
    if turn_methods:
        extra = meal.ExtraLimits(extra.allergens, extra.methods | turn_methods, extra.ingredient_ids, extra.also_have)
    have = pantry.available_ingredient_ids(session, user.id)
    c = profile.get_meal_constraints(session, user.id)
    return Turn(
        session=session,
        meal_deps=meal_deps,
        user=user,
        memory=memory,
        u=u,
        extra=extra,
        limits=meal.user_limits(session, user.id, extra),
        energy=nutrition.energy_today(session, user.id),
        priorities=catalog.diet_priorities(c.diet_code),
        have_ids=have | set(extra.also_have),
        fridge_version=mem.fridge_version(have),
    )


# ---------------------------------------------------------------- what is sent to the LLM about the user


def profile_card(t: Turn) -> dict[str, Any]:
    """The hard context for the writer (PLAN-ML v3 §2.3): actions, never reasons; no allergen names, no numbers."""
    c = profile.get_meal_constraints(t.session, t.user.id)
    card: dict[str, Any] = {"ghi_chu": "Đã áp dụng sẵn cho mọi kết quả, không cần hỏi lại người dùng."}
    if c.diet_code in ("chay", "thuan_chay"):
        card["che_do_an"] = "ăn chay" if c.diet_code == "chay" else "thuần chay"
    if t.limits.methods:
        card["tranh_cach_nau"] = [prompts.METHODS_VI.get(m, m) for m in sorted(t.limits.methods)]
    if t.priorities:
        card["uu_tien"] = [prompts.NUTRITION_VI.get(p, p) for p in t.priorities]
    if t.limits.banned or t.limits.excluded_groups - catalog.NON_MEAL_FOOD_GROUPS or t.limits.ingredient_ids:
        card["co_nguyen_lieu_bi_loai"] = "có (xem cờ khong_hop_ho_so trong kết quả)"
    word = t.energy.word()
    if word:
        card["nang_luong_bua_nay"] = word
    card["so_nguoi_an"] = c.default_persons
    return card


def fridge(t: Turn) -> list[dict[str, Any]]:
    lots = [v for v in pantry.lot_views(t.session, t.user.id) if v.available]
    names = catalog.ingredients_by_ids(t.session, {v.ingredient_id for v in lots} | set(t.extra.also_have))
    out: dict[uuid.UUID, dict[str, Any]] = {}
    for v in lots:
        ing = names.get(v.ingredient_id)
        if ing is None or ing.is_staple:
            continue
        cur = out.setdefault(v.ingredient_id, {"ten": ing.name_vi, "tinh_trang": FRESH_VI.get(v.label, v.label)})
        if v.label in ("dung_ngay", "dung_som"):
            cur["tinh_trang"] = FRESH_VI[v.label]
    for iid in t.extra.also_have:
        if iid not in out and (ing := names.get(iid)) is not None:
            out[iid] = {"ten": ing.name_vi, "tinh_trang": "vừa mua (người dùng nói)"}
    return sorted(out.values(), key=lambda x: (x["tinh_trang"] not in ("dùng ngay", "nên dùng sớm"), x["ten"]))


def nutrition_card(t: Turn) -> dict[str, Any] | None:
    """The user's own numbers, for the app only (never sent to the LLM)."""
    e = t.energy
    if e.eaten_kcal is None and e.day_target is None:
        return None
    return {
        "bua": e.meal,
        "da_an_kcal": round(e.eaten_kcal) if e.eaten_kcal is not None else 0,
        "muc_tieu_ngay_kcal": e.day_target,
        "con_lai_ngay_kcal": round(e.day_left) if e.day_left is not None else None,
        "bua_nay_kcal": round(e.meal_budget) if e.meal_budget is not None else None,
        "da_an_macros": {k: round(v) for k, v in e.eaten_macros.items()},
    }


# ---------------------------------------------------------------- dishes


def _dish_row(t: Turn, it: QuickCookItem, view: RecipeView | None) -> dict[str, Any]:
    labels = nutrition.dish_labels(view) if view else []
    fit = t.energy.fit(view.kcal_per_serving if view else None, t.u.dieu_kien.nang_luong)
    row: dict[str, Any] = {
        "ten": it.recipe.name_vi,
        "loai": it.recipe.slot,
        "phut": it.recipe.total_minutes,
        "du_do": it.fully_covered,
        "ti_le_dap_ung": round(it.covered_share, 2),
        "co": [x.name_vi for x in it.have],
        "thay": [f"{s.original.name_vi} → {s.substitute_name_vi}" for s in it.substituted],
        "thieu": [x.name_vi for x in it.missing],
    }
    if view is not None:
        row["the"] = [prompts.TAGS_VI[x] for x in sorted(view.tag_codes) if x in prompts.TAGS_VI]
        row["dinh_duong_1_phan"] = nutrition.dish_numbers(view)
    if labels:
        row["nhan"] = [nutrition.LABEL_VI[x] for x in labels]
    if fit:
        row["nang_luong"] = nutrition.FIT_VI[fit]
    row["_labels"], row["_fit"] = labels, fit
    return row


def _memo(it: QuickCookItem) -> mem.DishMemo:
    return mem.DishMemo(
        ten=it.recipe.name_vi,
        id=it.recipe.id,
        co=[x.name_vi for x in it.have],
        thay={s.original.name_vi: s.substitute_name_vi for s in it.substituted},
        thieu=[x.name_vi for x in it.missing],
    )


def _rank(
    t: Turn,
    *,
    min_covered: float,
    recipe_ids: set[uuid.UUID] | None = None,
    limit: int = RANK_POOL,
    asked: bool = True,
):
    """Module A. `asked`: with the conditions the user gave this turn (kind, taste, main ingredient, time); without
    them for the alternatives to an excluded dish (the taste of fried chicken is not what the user must keep)."""
    c = t.u.dieu_kien
    return meal.quick_cook(
        t.session,
        t.meal_deps,
        t.user,
        slot=c.loai_mon if asked else None,
        max_minutes=c.toi_da_phut if asked else None,
        only_enough=False,
        offset=0,
        limit=limit,
        min_covered=min_covered,
        tags=c.the_mon if asked else (),
        main_groups=c.nguyen_lieu_chinh if asked else (),
        extra=t.extra,
        recipe_ids=recipe_ids,
    )


def suggest(t: Turn) -> dict[str, Any]:
    """Module A over the dishes the user may eat, then nutrition: an asked label filters, the diet's reorders."""
    t.tool("goi_y_mon", "Xếp hạng món từ tủ lạnh (mô-đun B)")
    c = t.u.dieu_kien
    page = _rank(t, min_covered=meal.QUICK_MIN_COVERED)
    near = not page.items
    if near:  # nothing the fridge covers half of: the closest dishes that fit, with what to buy
        page = _rank(t, min_covered=0.0)
    views = t.published()
    rows = [_dish_row(t, it, views.get(it.recipe.id)) for it in page.items]
    items = {it.recipe.name_vi: it for it in page.items}
    want = set(c.dinh_duong) - {"vua_bua"}
    want_fit = "vua_bua" in c.dinh_duong
    kept = [r for r in rows if want <= set(r["_labels"]) and (not want_fit or r["_fit"] in (None, "vua_bua"))]
    loosened = bool(rows) and not kept and bool(want or want_fit)
    if loosened:
        kept = rows
    light = "it_beo" in t.priorities or "vua_bua" in t.priorities or c.nang_luong == "nhe_hon"
    pri = set(t.priorities)

    def key(ir: tuple[int, dict[str, Any]]) -> tuple[bool, bool, int, int]:
        i, r = ir
        heavy = light and c.nang_luong != "cho_phep_nhieu_hon" and r["_fit"] == "nhieu"
        return (not r["du_do"], heavy, -len(pri & set(r["_labels"])), i)

    ordered = [r for _, r in sorted(enumerate(kept), key=key)][: c.so_mon or DEFAULT_DISHES]
    for r in ordered:
        it = items[r["ten"]]
        t.card(it.recipe.id, it.recipe.name_vi, it.covered_share, it.fully_covered)
        t.remember(_memo(it))
    t.memory.suggested(r["ten"] for r in ordered)
    out: dict[str, Any] = {"mon": [_public(r) for r in ordered], "tong_so_mon_lien_quan": page.total}
    notes = []
    if near and ordered:
        notes.append("Tủ chưa đủ 50% đồ cho món nào khớp điều kiện; đây là các món gần nhất, nói rõ cần mua (thieu).")
    if loosened:
        names = ", ".join(prompts.NUTRITION_VI[x] for x in sorted(want | ({"vua_bua"} if want_fit else set())))
        notes.append(f"Không món nào vừa nấu được vừa đạt: {names}; đây là các món gần nhất, nói rõ món nào chưa đạt.")
    if not ordered:
        notes.append("Không có món nào khớp đủ điều kiện trong kho; gợi ý người dùng bớt một điều kiện.")
    if notes:
        out["ghi_chu"] = " ".join(notes)
    return out


def _public(row: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in row.items() if not k.startswith("_")}


def find_dish(recipes: list[RecipeView], name: str) -> tuple[RecipeView | None, list[RecipeView]]:
    """Exact (accents and case aside) or near-exact name → the dish; a general name ("canh chua") → the dishes whose
    name contains every word of it, for the user to choose."""
    q = norm(name)
    if not q:
        return None, []
    qw = set(q.split())
    best: tuple[float, RecipeView] | None = None
    wider: list[RecipeView] = []
    for r in recipes:
        n = norm(r.name_vi)
        if n == q:
            return r, []
        words = set(n.split())
        if qw < words:
            wider.append(r)
        jac = len(qw & words) / max(len(qw | words), 1)
        if best is None or jac > best[0]:
            best = (jac, r)
    if best is not None and best[0] >= 0.75:
        return best[1], []
    return None, sorted(wider, key=lambda r: len(r.name_vi))[:4]


def check_ingredients(t: Turn, items: list[ExpectedIngredient]) -> list[dict[str, Any]]:
    """A dish outside the catalog: each ingredient the LLM listed against the fridge and the user's limits. A known
    ingredient is checked on the catalog's data; an unknown one on the LLM's labels, with the word safety net."""
    t.tool("doi_chieu_nguyen_lieu", "Đối chiếu nguyên liệu với tủ")
    index = _ingredient_index(t.session)
    by_id = {v.id: v for v in index.values()}
    pairs = substitute.lookup_pairs(t.session)
    out = []
    for item in items[:30]:
        name = item.ten
        ing = find_ingredient(index, name)
        row: dict[str, Any] = {"ten": name}
        if ing is None:
            row["trang_thai"] = "không rõ"
            if label_banned(t, [item.nhom] if item.nhom else [], item.di_ung) or lookalike_banned(t, index, name):
                row["khong_hop_ho_so"] = True
                t.banned_names.add(name)
        else:
            if not t.limits.ingredient_ok(ing):
                row["khong_hop_ho_so"] = True
                t.banned_names |= {name, ing.name_vi}
            if ing.is_staple or ing.id in t.have_ids:
                row["trang_thai"] = "có" if ing.id in t.have_ids else "gia vị nền"
            else:
                sub = next(
                    (
                        by_id[p.substitute_id]
                        for p in sorted(pairs.get(ing.id, ()), key=lambda p: -p.score)
                        if p.substitute_id in t.have_ids
                        and p.substitute_id in by_id
                        and by_id[p.substitute_id].food_group_code == ing.food_group_code
                        and t.limits.ingredient_ok(by_id[p.substitute_id])
                    ),
                    None,
                )
                row["trang_thai"] = "thay được" if sub else "thiếu"
                if sub:
                    row["thay_bang"] = sub.name_vi
        out.append(row)
    return out


def _outside_memo(name: str, rows: list[dict[str, Any]]) -> mem.DishMemo:
    return mem.DishMemo(
        ten=name,
        ngoai_kho=True,
        co=[r["ten"] for r in rows if r.get("trang_thai") in ("có", "gia vị nền") and not r.get("khong_hop_ho_so")],
        thay={r["ten"]: r["thay_bang"] for r in rows if r.get("thay_bang")},
        thieu=[r["ten"] for r in rows if r.get("trang_thai") in ("thiếu", "không rõ") and not r.get("khong_hop_ho_so")],
        khong_hop=[r["ten"] for r in rows if r.get("khong_hop_ho_so")],
    )


def _catalog_dish(t: Turn, r: RecipeView, *, steps: bool) -> dict[str, Any]:
    t.tool("lay_cong_thuc", "Lấy công thức trong kho")
    it = meal.quick_match_recipes(t.session, t.meal_deps, t.user, [r.id], t.extra).get(r.id)
    if it is None:
        return {"ten": r.name_vi, "loi": "không đối chiếu được"}
    t.card(r.id, r.name_vi, it.covered_share, it.fully_covered)
    t.remember(_memo(it))
    t.memory.dang_noi = r.name_vi
    row = _public(_dish_row(t, it, r))
    row["khau_phan"] = r.servings
    row["nguyen_lieu"] = [
        {
            "ten": ln.ingredient.name_vi,
            "gram": round(ln.grams),
            "vai_tro": ln.role,
            "tuy_chon": ln.is_optional,
        }
        for ln in r.lines
    ]
    if steps:
        row["cac_buoc"] = [f"{s.step_no}. {s.text_vi} ({s.minutes} phút)" for s in r.steps]
    return row


def _excluded(t: Turn, r: RecipeView, why: str) -> dict[str, Any]:
    """A dish the user asked for but may not eat: why (no health detail), and allowed dishes on the same main
    ingredient, ranked by module A (e.g. boiled or steamed chicken for fried chicken on a weight-loss diet)."""
    t.excused.add(r.name_vi)
    method = prompts.METHODS_VI.get(r.method_code, r.method_code)
    mains = {ln.ingredient.food_group_code for ln in r.lines if ln.role == "main" and not ln.ingredient.is_staple}
    candidates = _with_main(t, mains)
    return {
        "bi_loai": {"ten": r.name_vi, "ly_do": WHY_VI[why].format(method=method)},
        "mon_thay_hop_ho_so": _alternatives(t, candidates) if candidates else [],
    }


def _with_main(t: Turn, groups: set[str]) -> set[uuid.UUID]:
    """Allowed dishes whose main ingredient is of one of these food groups (chicken for chicken)."""
    return {
        v.id
        for v in meal.allowed_recipes(t.session, t.user, t.extra)
        if any(ln.role == "main" and ln.ingredient.food_group_code in groups for ln in v.lines)
    }


def _alternatives(t: Turn, recipe_ids: set[uuid.UUID] | None) -> list[dict[str, Any]]:
    """Allowed dishes instead of one the user may not eat, ranked by module A on the fridge alone."""
    t.tool("goi_y_mon", "Xếp hạng món từ tủ lạnh (mô-đun B)")
    page = _rank(t, min_covered=0.0, recipe_ids=recipe_ids, limit=ALTERNATIVES, asked=False)
    views = t.published()
    alts = []
    for it in page.items:
        t.card(it.recipe.id, it.recipe.name_vi, it.covered_share, it.fully_covered)
        t.remember(_memo(it))
        alts.append(_public(_dish_row(t, it, views.get(it.recipe.id))))
    t.memory.suggested(a["ten"] for a in alts)
    return alts


def dish(t: Turn, name: str, *, steps: bool) -> dict[str, Any]:
    """One dish by name: from the catalog when it is there (and allowed), else checked as a dish outside it."""
    allowed = meal.allowed_recipes(t.session, t.user, t.extra)
    r, wider = find_dish(allowed, name)
    if r is not None:
        return _catalog_dish(t, r, steps=steps)
    anyr, _ = find_dish(catalog.published_recipes(t.session), name)
    if anyr is not None:
        why = t.limits.why_not(anyr) or "nguyen_lieu"
        return _excluded(t, anyr, why)
    out: dict[str, Any] = {}
    if wider:
        out["ten_gan_giong_trong_kho"] = [v.name_vi for v in wider]
        out["ghi_chu"] = "Tên món chung chung: hỏi người dùng muốn món nào trong các tên này, hoặc món ngoài kho."
    # Outside the catalog: the router's labels say what the dish is ("gà rán": fried, poultry), the server decides.
    label = t.u.mon_nhan if t.u.mon and mem.same_name(t.u.mon[0], name) else DishLabel()
    why = None
    if label.cach_nau in t.limits.methods:  # "gà rán" on a weight-loss diet: chicken cooked another way
        why = WHY_VI["cach_nau"].format(method=prompts.METHODS_VI[label.cach_nau])
    elif label_banned(t, label.nhom_chinh, label.di_ung_chinh) or lookalike_banned(
        t, _ingredient_index(t.session), name
    ):  # "canh chua cá" with a fish allergy, "phở bò" for a vegetarian
        why = "có thể có nguyên liệu không hợp hồ sơ"
    if why:
        t.excused.add(name)
        candidates = _with_main(t, set(label.nhom_chinh)) if label.nhom_chinh else set()
        return {
            "bi_loai": {"ten": name, "ngoai_kho": True, "ly_do": why},
            "mon_thay_hop_ho_so": _alternatives(t, candidates or None),
        }
    items = t.u.nguyen_lieu_du_kien
    if items:
        rows = check_ingredients(t, items)
        t.remember(_outside_memo(name, rows))
        t.memory.dang_noi = name
        out |= {"ten": name, "ngoai_kho": True, "nguyen_lieu": rows}
    elif not wider:
        out |= {"ten": name, "ngoai_kho": True, "ghi_chu": "Món ngoài kho, chưa có danh sách nguyên liệu."}
    return out


def follow_up(t: Turn, name: str | None) -> dict[str, Any]:
    """The dish being talked about: what was checked before, again only when the fridge changed."""
    target = name or t.memory.dang_noi
    memo = t.memory.dish(target)
    steps = t.u.y_dinh in STEP_INTENTS
    if memo is None:
        return dish(t, target, steps=steps) if target else {"ghi_chu": "Chưa rõ món nào; hỏi lại người dùng."}
    t.memory.dang_noi = memo.ten
    if memo.ngoai_kho:
        if t.fridge_changed or t.u.doc_lai_tu:
            names = [*memo.co, *memo.thay, *memo.thieu, *memo.khong_hop]
            rows = check_ingredients(t, [ExpectedIngredient(ten=n) for n in names])
            for row in rows:  # flagged before on the LLM's labels: stays flagged
                if row["ten"] in memo.khong_hop:
                    row["khong_hop_ho_so"] = True
            memo = _outside_memo(memo.ten, rows)
            t.remember(memo)
        t.banned_names |= set(memo.khong_hop)
        return {"ten": memo.ten, "ngoai_kho": True, "da_tra": memo.model_dump(exclude_defaults=True)}
    r = catalog.recipes_by_ids(t.session, [memo.id]).get(memo.id) if memo.id else None
    if r is None:
        return dish(t, memo.ten, steps=steps)
    if t.fridge_changed or t.u.doc_lai_tu or steps:
        return _catalog_dish(t, r, steps=steps)
    t.card(r.id, r.name_vi)
    return {"ten": memo.ten, "da_tra": memo.model_dump(exclude_defaults=True, exclude={"id"})}


def dish_nutrition(t: Turn, name: str) -> dict[str, Any]:
    r, _ = find_dish(catalog.published_recipes(t.session), name)
    if r is None:
        return {"ten": name, "ghi_chu": "Món không có trong kho nên app không có số liệu dinh dưỡng."}
    fit = t.energy.fit(r.kcal_per_serving, t.u.dieu_kien.nang_luong)
    out: dict[str, Any] = {
        "ten": r.name_vi,
        "dinh_duong_1_phan": nutrition.dish_numbers(r),
        "nhan": [nutrition.LABEL_VI[x] for x in nutrition.dish_labels(r)],
    }
    if fit:
        out["nang_luong"] = nutrition.FIT_VI[fit]
    why = t.limits.why_not(r)
    if why:
        t.excused.add(r.name_vi)
        out["khong_hop_ho_so"] = WHY_VI[why].format(method=prompts.METHODS_VI.get(r.method_code, r.method_code))
    else:
        t.card(r.id, r.name_vi)
    return out


def act(t: Turn) -> dict[str, Any]:
    """The facts for the writer, by intent (PLAN-ML v3 §4.3)."""
    u = t.u
    facts: dict[str, Any] = {"y_dinh": u.y_dinh}
    asked = bool(
        u.dieu_kien.the_mon
        or u.dieu_kien.nguyen_lieu_chinh
        or u.dieu_kien.dinh_duong
        or u.dieu_kien.loai_mon
        or u.dieu_kien.toi_da_phut
    )
    match u.y_dinh:
        case "goi_y_mon":
            facts |= suggest(t)
        case "mon_cu_the":
            facts["ket_qua"] = [dish(t, n, steps=False) for n in u.mon[:2]] or [
                {"ghi_chu": "Không rõ món; hỏi lại người dùng."}
            ]
        case "hoi_tiep" | "cach_nau":
            facts["ket_qua"] = [follow_up(t, n) for n in u.mon[:2]] or [follow_up(t, None)]
        case "dinh_duong":
            t.tool("dinh_duong_hom_nay", "Xem dinh dưỡng hôm nay")
            if t.energy.word():
                facts["bua_nay"] = t.energy.word()
            facts["the_dinh_duong"] = "App hiện thẻ số liệu cá nhân bên dưới câu trả lời."
            if u.mon:
                facts["mon"] = [dish_nutrition(t, n) for n in u.mon[:3]]
            elif asked:
                facts |= suggest(t)
        case "suc_khoe":
            facts["nguyen_tac"] = "Không chẩn đoán, không kê chế độ điều trị; khuyên hỏi bác sĩ."
            if asked or u.mon:
                facts |= suggest(t)
    return facts
