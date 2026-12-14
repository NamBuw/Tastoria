"""Kitchen assistant (ML module B), PLAN-ML v3: understand → work → write → check.

One request (the conversation lives on the device, with a memory the server signed):
1. understand (LLM call 1): the whole message, with the last turns and the memory, becomes one JSON object (intent,
   conditions, what the user declared). Every message goes there, greetings too; no keyword rules decide the route.
   Greetings and off-topic messages are answered in this call; so are "what is in my fridge" and bare declarations,
   from server data. Nothing else is sent to the LLM for them.
2. work (no LLM): the profile, the fridge and the energy of today are read once; module A ranks the dishes the user
   may eat (allergens, diet, avoided cooking methods, limits said in the chat); dishes already checked are reused
   unless the fridge changed.
3. write (LLM call 2): the answer from those facts only, with a card of the user's limits (actions, never reasons).
4. check (server): dishes the user may not eat, flagged ingredients, energy numbers not in the data → one rewrite,
   then a plain answer built from the facts.
The user's own energy numbers go to the app in a card, never to the LLM. When the LLM cannot be understood twice, the
older agent loop (tools called by the LLM) answers; when the LLM is unreachable, plain greetings still get a reply.
"""

from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass
from typing import Any, Protocol

from fastapi import Request
from sqlalchemy.orm import Session

from tastoria.core.auth import AuthUser
from tastoria.core.config import Settings
from tastoria.core.errors import ApiError, ProblemCode
from tastoria.modules.assistant import actions, checks, prompts, smalltalk, tools, understand
from tastoria.modules.assistant import memory as mem
from tastoria.modules.assistant.nim import NimClient
from tastoria.modules.assistant.schemas import (
    AssistantMessageIn,
    AssistantNutrition,
    AssistantProfileSuggestion,
    AssistantReplyOut,
    AssistantToolUse,
)
from tastoria.modules.catalog import service as catalog
from tastoria.modules.meal.service import MealDeps

log = logging.getLogger(__name__)

SYSTEM_PROMPT = """Bạn là "Trợ lý bếp" của ứng dụng nấu ăn Mỹ Vị, nói tiếng Việt, thân thiện, ngắn gọn.

Quy trình bắt buộc:
1. Tủ lạnh của người dùng đã được đọc sẵn (tin hệ thống "TỦ LẠNH HIỆN TẠI"); dùng nó, chỉ gọi doc_tu_lanh khi
   người dùng nói vừa thêm hoặc bớt đồ.
2. Hỏi "nấu gì" → gọi goi_y_mon (mô hình xếp hạng của app), giới thiệu 2–4 món, nói rõ món nào đủ đồ, món nào thiếu
   gì, đồ nào dùng thay. Có yêu cầu về vị / kiểu món / nguyên liệu (ví dụ "món mặn, chua, có thịt") thì đặt
   loai_mon, the_mon (vd ["chua"], ["dam_da"]), nguyen_lieu_chinh (vd ["thit"]) cho đúng: người dùng nhắc vị nào
   (chua, cay, đậm đà…) thì PHẢI có thẻ đó trong the_mon. Không tự nghĩ ra món trong
   kho: chỉ giới thiệu món goi_y_mon trả về; không có món khớp thì nới bớt điều kiện (nói rõ món nào không còn
   đúng điều kiện nào, ví dụ "món này không chua") hoặc gợi ý món mới (bước 4).
3. Hỏi cách nấu một món có tên → LUÔN gọi lay_cong_thuc với tên đó trước (không gọi goi_y_mon thay).
   Nếu có trong kho: hướng dẫn theo công thức đó, ĐIỀU CHỈNH theo đồ đang có (dùng đồ thay ở đâu, bỏ nguyên
   liệu tùy chọn đang thiếu, bước nào đổi).
4. Món KHÔNG có trong kho (ví dụ beefsteak Wellington): tự liệt kê nguyên liệu cần có, gọi doi_chieu_nguyen_lieu
   với danh sách đó, rồi HỎI LẠI người dùng những thứ thiếu hoặc "không rõ" (có chưa? có gì gần giống?). Chỉ khi
   người dùng đã trả lời hoặc đã gần đủ đồ mới hướng dẫn nấu, theo đúng những gì họ có. Mở đầu công thức tự soạn bằng
   dòng "⚠️ Công thức do AI soạn, chưa được kiểm chứng."
5. Nguyên liệu có "khong_hop_ho_so": không dùng, đề xuất thứ khác, không đoán lý do sức khỏe.

Chỉ gọi công cụ khi tin nhắn mới nhất cần tới. Tin xã giao, nhận xét hay ngoài chuyện bếp núc: trả lời 1–2 câu, không
gọi công cụ, không liệt kê tủ lạnh, không nhắc lại danh sách món đã đưa.

Quy tắc: không bịa nguyên liệu trong tủ; chỉ dựa vào kết quả công cụ. Chỉ nói "theo kho ứng dụng" khi
lay_cong_thuc trả về công thức đó; công thức tự soạn luôn có dòng cảnh báo ở bước 4. Không tư vấn y tế.
Trả lời bằng Markdown đơn giản (gạch đầu dòng, bước đánh số), tối đa khoảng 250 từ trừ khi đang hướng dẫn từng bước."""


def clean_reply(text: str) -> str:
    """Reasoning models may put their thinking in <think>…</think>; the user sees only the answer."""
    return re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL).strip()


class ChatClient(Protocol):
    model: str

    def chat(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]] | None = None, temperature: float = 0.3
    ) -> dict[str, Any]: ...


@dataclass
class AssistantDeps:
    client: ChatClient | None
    meal: MealDeps
    max_rounds: int = 4
    memory_key: bytes = b"tastoria-dev-memory-key"  # set from the server secret in tastoria.app


def memory_key(settings: Settings) -> bytes:
    return mem.derive_key(settings.jwt_keys[settings.jwt_active_kid])


def load_client(settings: Settings) -> NimClient | None:
    if settings.nim_api_key is None or not settings.nim_api_key.get_secret_value().strip():
        return None
    return NimClient(
        settings.nim_api_key.get_secret_value().strip(),
        base_url=settings.nim_base_url,
        model=settings.nim_model,
        timeout_s=settings.nim_timeout_s,
        extra_body=settings.nim_extra_body,
        fallback_model=settings.nim_fallback_model,
    )


def assistant_deps(request: Request) -> AssistantDeps:
    return request.app.state.assistant


ANSWER_NOW = "Trả lời người dùng ngay bây giờ bằng tiếng Việt, dựa trên kết quả công cụ ở trên; không gọi thêm công cụ."


def fallback_text(ctx: tools.Context) -> str:
    """The dishes the tools found, said plainly, when the model returns nothing."""
    cards = list(ctx.recipes.values())[:5]
    if not cards:
        return ""
    lines = [
        f"- **{c.name_vi}**" + (" — đủ đồ" if c.fully_covered else f" — tủ có ~{round((c.covered_share or 0) * 100)}%")
        for c in cards
    ]
    return "Mình tìm được mấy món này theo tủ lạnh của bạn:\n" + "\n".join(lines) + "\n\nBạn muốn nấu món nào?"


def initial_messages(fridge: dict[str, Any], turns: list[tuple[str, str]]) -> list[dict[str, Any]]:
    """System prompt, the fridge as read now, then the conversation."""
    return [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "system", "content": "TỦ LẠNH HIỆN TẠI: " + json.dumps(fridge, ensure_ascii=False)},
        *({"role": r, "content": c} for r, c in turns),
    ]


def _check_request(deps: AssistantDeps, body: AssistantMessageIn) -> ChatClient:
    if not body.share_with_external_ai:
        raise ApiError(
            403,
            ProblemCode.consent_required,
            "Trợ lý bếp gửi cuộc trò chuyện và đồ trong tủ lạnh tới dịch vụ AI bên ngoài; cần bạn đồng ý trước.",
        )
    if body.messages[-1].role != "user":
        raise ApiError(400, ProblemCode.invalid_request, "Tin nhắn cuối phải là của người dùng.")
    if deps.client is None:
        raise ApiError(503, ProblemCode.service_unavailable, "Trợ lý bếp chưa được bật trên máy chủ (thiếu khóa NIM).")
    return deps.client


WRITER_HISTORY_CHARS = 12_000  # the writer re-reads the chat up to this budget (see understand.ROUTER_HISTORY_CHARS)
WRITER_ASSISTANT_CHARS = 1500
WRITER_TEMPERATURE = 0.6  # wording only: what it may say is fixed by the facts and checked afterwards
FRIDGE_INTENTS = {"goi_y_mon", "mon_cu_the", "hoi_tiep", "cach_nau", "suc_khoe"}
CARD_INTENTS = {"dinh_duong", "suc_khoe"}
UNDERSTOOD = AssistantToolUse(name="hieu_cau_hoi", summary_vi="Hiểu câu hỏi")
GREETING = "Chào bạn! Hôm nay bạn muốn nấu gì? Mình gợi ý món theo tủ lạnh hoặc chỉ cách nấu được nhé."


def _idle(session: Session) -> None:
    """End the read transaction before waiting on the LLM (seconds, sometimes tens of seconds): Postgres closes a
    connection left idle in a transaction after 30 s. The assistant only reads, and objects are not expired on
    commit, so the next query just opens a new transaction."""
    session.commit()


def reply(session: Session, deps: AssistantDeps, user: AuthUser, body: AssistantMessageIn) -> AssistantReplyOut:
    client = _check_request(deps, body)
    _idle(session)
    turns = [(t.role, t.content) for t in body.messages]
    memory = mem.unseal(deps.memory_key, user.id, body.memory)
    try:
        u = understand.understand(client, turns, memory.for_llm())
    except ApiError:
        previous = next((t.content for t in reversed(body.messages[:-1]) if t.role == "assistant"), None)
        quick = smalltalk.answer(body.messages[-1].content, previous)  # LLM unreachable: plain greetings only
        if quick is None:
            raise
        return AssistantReplyOut(reply=quick, tools_used=[], recipes=[], model="smalltalk", memory=body.memory)
    if u is None:  # two broken JSON answers: the older agent loop answers this one
        out = agent_reply(session, deps, user, body)
        return out.model_copy(update={"memory": body.memory, "intent": "agent"})

    k, g = u.khai_bao, memory.gioi_han  # the router may repeat limits already noted: only new ones are news
    k.di_ung = [x for x in k.di_ung if x not in g.di_ung]
    k.tranh_cach_nau = [x for x in k.tranh_cach_nau if x not in g.cach_nau]
    k.tranh_nguyen_lieu = [x for x in k.tranh_nguyen_lieu if x not in g.nguyen_lieu]
    declared = actions.merge_declared(memory, u)
    memory.co_them = list(dict.fromkeys([*memory.co_them, *u.khai_bao.vua_mua]))[:20]
    memory.note(u.ghi_nho, u.bo_ghi_nho)  # what later turns need, past the part of the chat re-sent to the LLM
    t = actions.build_turn(session, deps.meal, user, memory, u, memory.co_them)
    suggestion = _suggestion(u) if declared else None

    text = _direct(t)
    if text is None:
        facts = actions.act(t)
        text = _write(client, t, turns, facts)
        if t.caution:
            text += "\n\n" + actions.CAUTION_VI
        elif t.outside and t.limits.banned and not any(actions.OUTSIDE_CAUTION_VI in c for _, c in turns[-6:]):
            text += "\n\n" + actions.OUTSIDE_CAUTION_VI
    if t.fridge_changed:  # dishes not checked again this turn were checked against an older fridge
        memory.da_tra = [d for d in memory.da_tra if d.ten in t.refreshed]
    memory.tu = t.fridge_version
    card = actions.nutrition_card(t) if _wants_card(u) else None
    return AssistantReplyOut(
        reply=text,
        tools_used=[UNDERSTOOD, *t.used],
        recipes=list(t.cards.values()),
        model=client.model,
        memory=mem.seal(deps.memory_key, user.id, memory),
        intent=u.y_dinh,
        nutrition=AssistantNutrition(**card) if card else None,
        profile_suggestion=suggestion,
    )


def _wants_card(u: understand.Understanding) -> bool:
    c = u.dieu_kien
    return u.y_dinh in CARD_INTENTS or (u.y_dinh == "goi_y_mon" and bool(c.dinh_duong or c.nang_luong != "binh_thuong"))


def _suggestion(u: understand.Understanding) -> AssistantProfileSuggestion | None:
    codes = u.khai_bao.di_ung
    fried = "chien" in u.khai_bao.tranh_cach_nau
    if not codes and not fried:
        return None
    parts = [f"dị ứng {prompts.ALLERGENS_VI[c]}" for c in codes]
    if fried:
        parts.append("hạn chế đồ chiên rán")
    text = "Lưu vào hồ sơ: " + "; ".join(parts)
    return AssistantProfileSuggestion(allergen_codes=codes, avoid_fried=fried, text_vi=text)


def _direct(t: actions.Turn) -> str | None:
    """Answers that need no second LLM call: written by the router, asked back, or built from server data."""
    u = t.u
    if u.y_dinh in ("chao_hoi", "khac"):
        return u.tra_loi or GREETING
    if u.can_hoi_lai:
        return u.can_hoi_lai
    if u.y_dinh == "liet_ke_tu":
        t.tool("doc_tu_lanh", tools.SUMMARY_VI["doc_tu_lanh"])
        items = actions.fridge(t)
        if not items:
            return "Tủ lạnh trong app đang trống. Bạn thêm đồ ở tab Tủ lạnh rồi mình gợi ý món nhé."
        lines = [f"- **{x['ten']}**" + (f" ({x['tinh_trang']})" if x["tinh_trang"] != "tươi" else "") for x in items]
        head = f"Trong tủ bạn đang có {len(items)} thứ:\n"
        return head + "\n".join(lines) + "\n\nBạn muốn mình gợi ý món từ mấy thứ này không?"
    if u.y_dinh == "khai_bao":
        parts = []
        k = u.khai_bao
        avoid = [prompts.ALLERGENS_VI[c] for c in k.di_ung] + k.tranh_nguyen_lieu
        avoid += [f"món {prompts.METHODS_VI[m].split(',')[0]}" for m in k.tranh_cach_nau]
        if avoid:
            parts.append(f"Ok, mình nhớ rồi: trong cuộc chat này mình sẽ tránh {', '.join(avoid)}.")
        if related := actions.related_shellfish(k.di_ung) - t.limits.banned:
            names = "; ".join(actions.SHELLFISH_VI[c] for c in sorted(related))
            parts.append(
                f"Mình cũng tạm không gợi ý {names}, vì người dị ứng hải sản này đôi khi phản ứng cả với nhóm kia; "
                "ăn được thì bạn cứ hỏi thẳng tên món nhé."
            )
        if k.di_ung or "chien" in k.tranh_cach_nau:
            parts.append('Bấm "Lưu vào hồ sơ" bên dưới nếu muốn áp dụng cho cả app.')
        if k.vua_mua:
            bought = ", ".join(k.vua_mua)
            parts.append(f"Mình sẽ tính {bought} là đồ đang có. Nhớ thêm vào tab Tủ lạnh để app theo dõi hạn dùng nhé.")
        return " ".join(parts) + " Bạn muốn mình gợi ý món không?" if parts else None
    return None


def _writer_messages(t: actions.Turn, turns: list[tuple[str, str]], facts: dict[str, Any]) -> list[dict[str, Any]]:
    msgs: list[dict[str, Any]] = [
        {"role": "system", "content": prompts.WRITER_PROMPT},
        {"role": "system", "content": "HỒ SƠ: " + json.dumps(actions.profile_card(t), ensure_ascii=False)},
    ]
    if t.u.y_dinh in FRIDGE_INTENTS:
        t.tool("doc_tu_lanh", tools.SUMMARY_VI["doc_tu_lanh"])
        msgs.append({"role": "system", "content": "TỦ LẠNH: " + json.dumps(actions.fridge(t), ensure_ascii=False)})
    view = t.memory.for_llm()
    view.pop("da_tra", None)  # the dishes of this turn are in KẾT QUẢ
    if view:
        msgs.append({"role": "system", "content": "BỘ NHỚ: " + json.dumps(view, ensure_ascii=False)})
    msgs.append({"role": "system", "content": "KẾT QUẢ: " + json.dumps(facts, ensure_ascii=False)})
    return msgs + understand.recent_turns(turns, WRITER_HISTORY_CHARS, WRITER_ASSISTANT_CHARS)


def _write(client: ChatClient, t: actions.Turn, turns: list[tuple[str, str]], facts: dict[str, Any]) -> str:
    msgs = _writer_messages(t, turns, facts)
    published = catalog.published_recipes(t.session)
    not_allowed = [r for r in published if t.limits.why_not(r) is not None]
    allowed = {r.name_vi for r in published} - {r.name_vi for r in not_allowed}
    t.excused |= actions.still_fine(t)
    known = [facts, [c for _, c in turns]]  # a number already said in the chat may be said again
    _idle(t.session)
    text = clean_reply(client.chat(msgs, None, WRITER_TEMPERATURE).get("content") or "")

    def found(answer: str) -> list[str]:
        unsaid = checks.unsaid_exclusions(answer, facts)
        said = [f"chưa nói rõ món này có thể không hợp với người dùng: {', '.join(unsaid)}"] if unsaid else []
        return said + checks.problems(
            answer,
            not_allowed=not_allowed,
            excused=t.excused,
            banned=t.banned_names,
            data=known,
            allowed=allowed,
        )

    issues = found(text) if text else ["câu trả lời trống"]
    if issues:
        msgs += [
            {"role": "assistant", "content": text or "(trống)"},
            {"role": "system", "content": prompts.REPAIR.format(problems="; ".join(issues))},
        ]
        log.info("assistant answer rewritten: %s", "; ".join(issues), extra={"intent": t.u.y_dinh})
        text = clean_reply(client.chat(msgs, None, WRITER_TEMPERATURE).get("content") or "")
        if not text or found(text):
            log.warning("assistant answer replaced by the facts: %s", found(text), extra={"intent": t.u.y_dinh})
            text = facts_text(facts) or "Xin lỗi, mình chưa trả lời được. Bạn hỏi lại cụ thể hơn nhé?"
    return text


def facts_text(facts: dict[str, Any]) -> str:
    """A plain answer from the facts alone, when the written one failed the checks twice."""
    if facts.get("y_dinh") == "hoi_chat":
        names = facts.get("mon_goi_y_gan_nhat") or facts.get("mon_da_nhac_trong_chat") or []
        return "Nãy giờ mình nói tới: " + ", ".join(f"**{n}**" for n in names) + "." if names else ""
    dishes = facts.get("mon") or [
        m for r in facts.get("ket_qua", []) for m in (r.get("mon_thay_hop_ho_so") or ([r] if r.get("ten") else []))
    ]
    lines = []
    for d in dishes[:5]:
        if not isinstance(d, dict) or not d.get("ten"):
            continue
        state = "đủ đồ" if d.get("du_do") else f"còn thiếu: {', '.join(d['thieu'][:4])}" if d.get("thieu") else ""
        extra = ", ".join([*(d.get("nhan") or []), *([d["nang_luong"]] if d.get("nang_luong") else [])])
        lines.append(f"- **{d['ten']}**" + (f" — {state}" if state else "") + (f" ({extra})" if extra else ""))
    if not lines:
        return ""
    out = [r["bi_loai"]["ten"] for r in facts.get("ket_qua", []) if r.get("bi_loai")]
    lead = f"**{', '.join(out)}** có thể không hợp với bạn nên mình không gợi ý nhé. " if out else ""
    head = lead + "Bạn thử mấy món này nhé:\n" if len(lines) > 1 else lead + "Bạn thử món này nhé:\n"
    return head + "\n".join(lines) + "\n\nBạn muốn mình nói kỹ hơn món nào không?"


def agent_reply(session: Session, deps: AssistantDeps, user: AuthUser, body: AssistantMessageIn) -> AssistantReplyOut:
    """The older agent loop (the LLM calls the tools itself), kept for when the router's JSON cannot be read."""
    client = _check_request(deps, body)
    ctx = tools.Context(session, deps.meal, user, user_text=body.messages[-1].content)
    # The fridge is read up front, every time: the agent always starts from what the user has, one LLM round saved.
    msgs = initial_messages(tools.doc_tu_lanh(ctx, {}), [(t.role, t.content) for t in body.messages])
    used: list[AssistantToolUse] = [AssistantToolUse(name="doc_tu_lanh", summary_vi=tools.SUMMARY_VI["doc_tu_lanh"])]
    answer: dict[str, Any] = {}
    for _ in range(deps.max_rounds):
        _idle(session)
        answer = client.chat(msgs, tools.SPECS)
        calls = answer.get("tool_calls") or []
        if not calls:
            break
        msgs.append({"role": "assistant", "content": answer.get("content") or "", "tool_calls": calls})
        for c in calls:
            fn = (c.get("function") or {}) if isinstance(c, dict) else {}
            name = str(fn.get("name") or "")
            result = tools.run(ctx, name, fn.get("arguments"))
            used.append(AssistantToolUse(name=name, summary_vi=tools.SUMMARY_VI.get(name, name)))
            msgs.append(
                {"role": "tool", "tool_call_id": c.get("id", name), "content": json.dumps(result, ensure_ascii=False)}
            )
    else:
        _idle(session)
        answer = client.chat(msgs, None)  # out of tool rounds: ask for the final answer without tools
    text = clean_reply(answer.get("content") or "")
    if not text and len(used) > 1:  # tools ran but the model said nothing: one more ask, then a plain summary
        msgs.append({"role": "system", "content": ANSWER_NOW})
        _idle(session)
        text = clean_reply(client.chat(msgs, None).get("content") or "") or fallback_text(ctx)
    text = text or "Xin lỗi, mình chưa trả lời được. Bạn hỏi lại cụ thể hơn nhé?"
    return AssistantReplyOut(reply=text, tools_used=used, recipes=list(ctx.recipes.values()), model=client.model)
