"""Tools the kitchen assistant may call. Each reads the database for the signed-in user only and returns a small JSON
object in Vietnamese keys (the model answers in Vietnamese).

Privacy: tool results go to the external LLM. They carry ingredient and dish names, never the user's name, email,
health data or allergy codes; an ingredient the user must avoid is only flagged ``khong_hop_ho_so``.
"""

from __future__ import annotations

import json
import re
import unicodedata
import uuid
from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy.orm import Session

from tastoria.core.auth import AuthUser
from tastoria.modules.assistant.schemas import AssistantRecipe
from tastoria.modules.catalog import service as catalog
from tastoria.modules.catalog.schemas import IngredientView, RecipeView
from tastoria.modules.meal import service as meal
from tastoria.modules.pantry import service as pantry
from tastoria.modules.profile import service as profile
from tastoria.modules.substitute import service as substitute

TAGS_VI = {
    "dam_da": "đậm đà, mặn ngọt",
    "chua": "chua",
    "chua_ngot": "chua ngọt",
    "cay": "cay",
    "thanh": "thanh, nhạt",
    "beo": "béo",
    "thom_sa_gung": "thơm sả gừng riềng",
    "thom_toi": "thơm tỏi hành",
    "dang": "đắng nhẹ",
    "mam_ruoc": "mùi mắm",
    "gion": "giòn",
    "mem": "mềm",
    "kho_rao": "khô ráo",
    "sot_sanh": "có nước sốt",
    "nhieu_nuoc": "nhiều nước",
    "nau_nhanh": "nấu nhanh ≤ 20 phút",
    "troi_nong": "hợp trời nóng",
    "troi_lanh": "hợp trời lạnh",
    "com_hop": "mang cơm hộp được",
}
GROUPS_VI = {
    "thit": "thịt heo/bò/nội tạng",
    "gia_cam": "gà, vịt",
    "ca": "cá",
    "hai_san": "tôm, cua, mực, ốc",
    "trung": "trứng",
    "dau_do": "đậu phụ, đậu",
    "nam": "nấm",
    "rau_la": "rau lá",
    "rau_cu_qua": "rau củ quả",
}
FRESH_VI = {"dung_ngay": "dùng ngay", "dung_som": "nên dùng sớm", "tuoi": "tươi", "kiem_tra": "cần kiểm tra"}
MAX_NAMES = 30

SPECS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "doc_tu_lanh",
            "description": "Đọc tủ lạnh của người dùng: các nguyên liệu đang có, lượng còn và độ tươi. "
            "Gọi trước khi gợi ý hay hướng dẫn nấu.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "goi_y_mon",
            "description": "Xếp hạng các món trong kho công thức mà tủ lạnh nấu được hoặc gần nấu được (mô hình học "
            "máy). Trả về món đủ đồ trước, kèm nguyên liệu có, đồ thay thế và còn thiếu.",
            "parameters": {
                "type": "object",
                "properties": {
                    "loai_mon": {"type": "string", "enum": ["man", "rau", "canh"], "description": "mặn, rau hay canh"},
                    "toi_da_phut": {"type": "integer", "minimum": 5, "maximum": 600},
                    "so_mon": {"type": "integer", "minimum": 1, "maximum": 8},
                    "the_mon": {
                        "type": "array",
                        "items": {"type": "string", "enum": list(TAGS_VI)},
                        "description": "Món phải có TẤT CẢ các thẻ này. "
                        + "; ".join(f"{k}={v}" for k, v in TAGS_VI.items()),
                    },
                    "nguyen_lieu_chinh": {
                        "type": "array",
                        "items": {"type": "string", "enum": list(GROUPS_VI)},
                        "description": "Nguyên liệu chính thuộc MỘT trong các nhóm. "
                        + "; ".join(f"{k}={v}" for k, v in GROUPS_VI.items()),
                    },
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "lay_cong_thuc",
            "description": "Lấy công thức một món có trong kho công thức của ứng dụng theo tên: nguyên liệu (đánh dấu "
            "có / thay được / thiếu so với tủ lạnh) và các bước nấu. Gọi ĐẦU TIÊN mỗi khi người dùng nhắc tên một món "
            "(cách nấu, còn thiếu gì, cần mua gì…).",
            "parameters": {
                "type": "object",
                "properties": {"ten_mon": {"type": "string"}},
                "required": ["ten_mon"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "doi_chieu_nguyen_lieu",
            "description": "Đối chiếu một danh sách nguyên liệu với tủ lạnh: có, thay được bằng đồ trong tủ, thiếu, "
            "hoặc không rõ; và nguyên liệu không hợp hồ sơ người dùng. Chỉ dùng cho món NGOÀI kho (lay_cong_thuc báo "
            "không tìm thấy) hoặc danh sách người dùng tự đưa.",
            "parameters": {
                "type": "object",
                "properties": {"nguyen_lieu": {"type": "array", "items": {"type": "string"}, "maxItems": MAX_NAMES}},
                "required": ["nguyen_lieu"],
            },
        },
    },
]

SUMMARY_VI = {
    "doc_tu_lanh": "Đọc tủ lạnh",
    "goi_y_mon": "Xếp hạng món từ tủ lạnh",
    "lay_cong_thuc": "Lấy công thức trong kho",
    "doi_chieu_nguyen_lieu": "Đối chiếu nguyên liệu với tủ",
}


def norm(s: str) -> str:
    s = unicodedata.normalize("NFD", s.strip().lower()).replace("đ", "d")
    return " ".join("".join(ch for ch in s if unicodedata.category(ch) != "Mn").split())


@dataclass
class Context:
    session: Session
    meal_deps: meal.MealDeps
    user: AuthUser
    recipes: dict[uuid.UUID, AssistantRecipe] = field(default_factory=dict)  # cards for the app, in order seen
    user_text: str = ""  # the user's latest message, for taste_tags()
    tastes_added: bool = False  # taste words go into the first ranking call only, so the agent can still relax them

    def _card(self, rid: uuid.UUID, name: str, share: float | None = None, full: bool | None = None) -> None:
        self.recipes.setdefault(rid, AssistantRecipe(id=rid, name_vi=name, covered_share=share, fully_covered=full))


def _pantry_names(ctx: Context) -> dict[uuid.UUID, dict[str, Any]]:
    lots = [v for v in pantry.lot_views(ctx.session, ctx.user.id) if v.available]
    names = catalog.ingredients_by_ids(ctx.session, {v.ingredient_id for v in lots})
    out: dict[uuid.UUID, dict[str, Any]] = {}
    for v in lots:
        ing = names.get(v.ingredient_id)
        if ing is None or ing.is_staple:
            continue
        cur = out.setdefault(
            v.ingredient_id, {"ten": ing.name_vi, "con_khoang_g": 0, "tinh_trang": FRESH_VI.get(v.label, v.label)}
        )
        cur["con_khoang_g"] += round((v.g_min + v.g_max) / 2)
        if v.label in ("dung_ngay", "dung_som"):
            cur["tinh_trang"] = FRESH_VI[v.label]
    return out


def doc_tu_lanh(ctx: Context, _args: dict[str, Any]) -> dict[str, Any]:
    items = sorted(
        _pantry_names(ctx).values(), key=lambda x: (x["tinh_trang"] not in ("dùng ngay", "nên dùng sớm"), x["ten"])
    )
    return {
        "so_nguyen_lieu": len(items),
        "do_trong_tu": items,
        "ghi_chu": "Gia vị nền (muối, đường, dầu ăn, nước mắm, …) coi như nhà nào cũng có.",
    }


def goi_y_mon(ctx: Context, args: dict[str, Any]) -> dict[str, Any]:
    slot = args.get("loai_mon") if args.get("loai_mon") in ("man", "rau", "canh") else None
    minutes = args.get("toi_da_phut")
    n = max(1, min(int(args.get("so_mon") or 5), 8))
    tags = [t for t in (args.get("the_mon") or []) if t in TAGS_VI]
    groups = [g for g in (args.get("nguyen_lieu_chinh") or []) if g in GROUPS_VI]

    def rank(min_covered: float) -> meal.QuickCookPage:
        return meal.quick_cook(
            ctx.session,
            ctx.meal_deps,
            ctx.user,
            slot=slot,
            max_minutes=int(minutes) if isinstance(minutes, int | float) else None,
            only_enough=False,
            offset=0,
            limit=n,
            min_covered=min_covered,
            tags=tags,
            main_groups=groups,
        )

    page = rank(meal.QUICK_MIN_COVERED)
    near = not page.items and bool(tags or groups or slot)
    if near:  # nothing the fridge covers half of: the closest dishes that fit the request, with what to buy
        page = rank(0.0)
    out = []
    for it in page.items:
        ctx._card(it.recipe.id, it.recipe.name_vi, it.covered_share, it.fully_covered)
        out.append(
            {
                "ten": it.recipe.name_vi,
                "loai": it.recipe.slot,
                "phut": it.recipe.total_minutes,
                "the": [TAGS_VI[t] for t in it.recipe.tag_codes if t in TAGS_VI],
                "du_do": it.fully_covered,
                "ti_le_dap_ung": it.covered_share,
                "co": [x.name_vi for x in it.have],
                "thay": [f"{s.original.name_vi} → {s.substitute_name_vi}" for s in it.substituted],
                "thieu": [x.name_vi for x in it.missing],
            }
        )
    res: dict[str, Any] = {"tong_so_mon_lien_quan": page.total, "mon": out}
    if near and out:
        res["ghi_chu"] = (
            "Tủ chưa đáp ứng được 50% món nào khớp đủ điều kiện; đây là các món khớp điều kiện gần nấu được nhất, "
            "nói rõ cần mua thêm (thieu)."
        )
    elif not out:
        res["ghi_chu"] = "Kho công thức không có món nào khớp đủ các điều kiện này; bớt một điều kiện rồi gọi lại."
    return res


def _best_recipe(recipes: list[RecipeView], name: str) -> tuple[RecipeView | None, list[str]]:
    q = norm(name)
    if not q:
        return None, []
    scored: list[tuple[float, RecipeView]] = []
    qw = set(q.split())
    for r in recipes:
        n = norm(r.name_vi)
        if n == q:
            return r, []
        words = set(n.split())
        overlap = len(qw & words) / max(len(qw | words), 1)
        if q in n or n in q:
            overlap += 0.5
        if overlap > 0:
            scored.append((overlap, r))
    scored.sort(key=lambda x: (-x[0], x[1].name_vi))
    if scored and scored[0][0] >= 0.75:
        return scored[0][1], []
    return None, [r.name_vi for _, r in scored[:5]]


def lay_cong_thuc(ctx: Context, args: dict[str, Any]) -> dict[str, Any]:
    name = str(args.get("ten_mon") or "")
    allowed = meal.allowed_recipes(ctx.session, ctx.user)
    r, near = _best_recipe(allowed, name)
    if r is None:
        if _best_recipe(catalog.published_recipes(ctx.session), name)[0] is not None:
            return {
                "khong_hop_ho_so": True,
                "ghi_chu": "Món này có trong kho nhưng không hợp hồ sơ ăn uống của người dùng.",
            }
        return {"khong_tim_thay": True, "ten_gan_giong": near}
    m = meal.quick_match_recipes(ctx.session, ctx.meal_deps, ctx.user, [r.id]).get(r.id)
    status: dict[uuid.UUID, str] = {}
    if m is not None:
        ctx._card(r.id, r.name_vi, m.covered_share, m.fully_covered)
        status |= {x.ingredient_id: "có" for x in m.have}
        status |= {s.original.ingredient_id: f"thay bằng {s.substitute_name_vi}" for s in m.substituted}
        status |= {x.ingredient_id: "thiếu" for x in m.missing}
    return {
        "ten": r.name_vi,
        "loai": r.slot,
        "khau_phan": r.servings,
        "phut": sum(s.minutes for s in r.steps),
        "nguyen_lieu": [
            {
                "ten": ln.ingredient.name_vi,
                "gram": round(ln.grams),
                "vai_tro": ln.role,
                "tuy_chon": ln.is_optional,
                "trang_thai": "gia vị nền" if ln.ingredient.is_staple else status.get(ln.ingredient.id, "tùy chọn"),
            }
            for ln in r.lines
        ],
        "cac_buoc": [f"{s.step_no}. {s.text_vi} ({s.minutes} phút)" for s in r.steps],
    }


def _ingredient_index(ctx: Context) -> dict[str, IngredientView]:
    return {norm(v.name_vi): v for v in catalog.active_ingredients(ctx.session).values()}


def _find(index: dict[str, IngredientView], name: str) -> IngredientView | None:
    q = norm(name)
    if not q:
        return None
    if q in index:
        return index[q]
    hits = sorted((k for k in index if k.startswith(q + " ") or q.startswith(k + " ")), key=len)
    return index[hits[0]] if hits else None


def doi_chieu_nguyen_lieu(ctx: Context, args: dict[str, Any]) -> dict[str, Any]:
    names = [str(x) for x in (args.get("nguyen_lieu") or []) if str(x).strip()][:MAX_NAMES]
    c = profile.get_meal_constraints(ctx.session, ctx.user.id)
    banned = frozenset(c.allergen_codes)
    excluded = catalog.excluded_food_groups(ctx.session, c.diet_code)
    allowed: Callable[[IngredientView], bool] = lambda i: catalog.ingredient_allowed(i, banned, excluded)  # noqa: E731
    have = pantry.available_ingredient_ids(ctx.session, ctx.user.id)
    pairs = substitute.lookup_pairs(ctx.session)
    index = _ingredient_index(ctx)
    by_id = {v.id: v for v in index.values()}
    out: list[dict[str, Any]] = []
    counts: dict[str, int] = defaultdict(int)
    for name in names:
        ing = _find(index, name)
        row: dict[str, Any] = {"ten": name}
        if ing is None:
            row["trang_thai"] = "không rõ"
        else:
            row["ten_trong_kho"] = ing.name_vi
            if not allowed(ing):
                row["khong_hop_ho_so"] = True
            if ing.is_staple or ing.id in have:
                row["trang_thai"] = "có" if ing.id in have else "gia vị nền"
            else:
                best = None
                for p in sorted(pairs.get(ing.id, ()), key=lambda p: -p.score):
                    sub = by_id.get(p.substitute_id)
                    if (
                        p.substitute_id in have
                        and sub is not None
                        and sub.food_group_code == ing.food_group_code
                        and allowed(sub)
                    ):
                        best = sub
                        break
                row["trang_thai"] = "thay được" if best else "thiếu"
                if best:
                    row["thay_bang"] = best.name_vi
        counts[row["trang_thai"]] += 1
        out.append(row)
    return {"nguyen_lieu": out, "tong_hop": dict(counts)}


RUNNERS: dict[str, Callable[[Context, dict[str, Any]], dict[str, Any]]] = {
    "doc_tu_lanh": doc_tu_lanh,
    "goi_y_mon": goi_y_mon,
    "lay_cong_thuc": lay_cong_thuc,
    "doi_chieu_nguyen_lieu": doi_chieu_nguyen_lieu,
}


# Taste words → dish tags. The LLM sometimes forgets the_mon ("món mặn chua có thịt" → only loai_mon + thit; seen in
# backend/scripts/nim_probe.py), so the words the user actually wrote are added to the ranking filter. Accented, so
# "chua" (sour) ≠ "chưa" (not yet); "cà chua" (tomato) and "dưa chua" do not count as sour.
TASTE_WORDS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\bchua\s+ngọt\b"), "chua_ngot"),
    (re.compile(r"(?<!cà )(?<!dưa )(?<!cải )\bchua\b(?!\s+ngọt)"), "chua"),
    (re.compile(r"\bcay\b"), "cay"),
    (re.compile(r"\bđậm\s+đà\b"), "dam_da"),
    (re.compile(r"\bbéo\b"), "beo"),
    (re.compile(r"\bgiòn\b"), "gion"),
    (re.compile(r"\bthanh\s+(?:đạm|mát|nhẹ)\b"), "thanh"),
]


def taste_tags(text: str) -> list[str]:
    t = unicodedata.normalize("NFC", text.lower())
    return [tag for pat, tag in TASTE_WORDS if pat.search(t)]


def augment_args(name: str, args: dict[str, Any], user_text: str) -> dict[str, Any]:
    """goi_y_mon gets every taste the user wrote, whatever the LLM passed."""
    if name != "goi_y_mon":
        return args
    tags = list(dict.fromkeys([*(args.get("the_mon") or []), *taste_tags(user_text)]))
    return args | {"the_mon": tags} if tags else args


def run(ctx: Context, name: str, raw_args: str | dict[str, Any] | None) -> dict[str, Any]:
    fn = RUNNERS.get(name)
    if fn is None:
        return {"loi": f"không có công cụ {name}"}
    try:
        args = json.loads(raw_args) if isinstance(raw_args, str) and raw_args.strip() else (raw_args or {})
    except json.JSONDecodeError:
        return {"loi": "tham số không phải JSON"}
    if not isinstance(args, dict):
        return {"loi": "tham số phải là object"}
    if name == "goi_y_mon" and not ctx.tastes_added:
        ctx.tastes_added = True
        args = augment_args(name, args, ctx.user_text)
    return fn(ctx, args)
