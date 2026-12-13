"""Kitchen assistant (ML module B): an LLM agent loop with tools over the user's fridge and the recipe catalog.

Flow of one request: the app sends the conversation (history lives on the device) → small talk ("hi", "cảm ơn") is
answered at once by ``smalltalk``, without the LLM → otherwise system prompt + turns go to the
LLM with the tool list → the LLM may call tools (read fridge, rank dishes with module A, read a recipe, check an
ingredient list) for up to ``max_rounds`` rounds → its final text, the tools it used and the catalog dishes it
mentioned come back. Nothing of the conversation is stored on the server.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any, Protocol

from fastapi import Request
from sqlalchemy.orm import Session

from tastoria.core.auth import AuthUser
from tastoria.core.config import Settings
from tastoria.core.errors import ApiError, ProblemCode
from tastoria.modules.assistant import smalltalk, tools
from tastoria.modules.assistant.nim import NimClient
from tastoria.modules.assistant.schemas import AssistantMessageIn, AssistantReplyOut, AssistantToolUse
from tastoria.modules.meal.service import MealDeps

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

    def chat(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]] | None = None) -> dict[str, Any]: ...


@dataclass
class AssistantDeps:
    client: ChatClient | None
    meal: MealDeps
    max_rounds: int = 4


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


def reply(session: Session, deps: AssistantDeps, user: AuthUser, body: AssistantMessageIn) -> AssistantReplyOut:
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

    previous = next((t.content for t in reversed(body.messages[:-1]) if t.role == "assistant"), None)
    quick = smalltalk.answer(body.messages[-1].content, previous)
    if quick is not None:
        return AssistantReplyOut(reply=quick, tools_used=[], recipes=[], model="smalltalk")

    ctx = tools.Context(session, deps.meal, user, user_text=body.messages[-1].content)
    # The fridge is read up front, every time: the agent always starts from what the user has, one LLM round saved.
    msgs = initial_messages(tools.doc_tu_lanh(ctx, {}), [(t.role, t.content) for t in body.messages])
    used: list[AssistantToolUse] = [AssistantToolUse(name="doc_tu_lanh", summary_vi=tools.SUMMARY_VI["doc_tu_lanh"])]
    answer: dict[str, Any] = {}
    for _ in range(deps.max_rounds):
        answer = deps.client.chat(msgs, tools.SPECS)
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
        answer = deps.client.chat(msgs, None)  # out of tool rounds: ask for the final answer without tools
    text = clean_reply(answer.get("content") or "")
    if not text and len(used) > 1:  # tools ran but the model said nothing: one more ask, then a plain summary
        msgs.append({"role": "system", "content": ANSWER_NOW})
        text = clean_reply(deps.client.chat(msgs, None).get("content") or "") or fallback_text(ctx)
    text = text or "Xin lỗi, mình chưa trả lời được. Bạn hỏi lại cụ thể hơn nhé?"
    return AssistantReplyOut(reply=text, tools_used=used, recipes=list(ctx.recipes.values()), model=deps.client.model)
