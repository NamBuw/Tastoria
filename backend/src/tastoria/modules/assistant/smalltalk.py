"""First stop of every message: small talk is answered here at once, with no LLM call, no fridge read and no ranking.

Rules, not a model: a message is small talk only when ALL of it is a known phrase ("hi", "cảm ơn nhé"). Anything else
("hi, tối nay nấu gì") goes to the agent, so a miss costs a few seconds and never a wrong answer. Accents are kept:
"chào" (hello) is not "cháo" (porridge), and a bare "chao" may be either (or fermented tofu), so it is left out.
"""

from __future__ import annotations

import re
import unicodedata

_TAIL = r"(?: (?:bạn|ban|em|anh|chị|chi|trợ lý|tro ly|trợ lý bếp|bếp|ad|shop|nhé|nhe|nha|ạ|nhiều|nhieu|rất nhiều|lắm))*"
_GREETING = re.compile(
    rf"(?:(?:hi+|hey+|hello+|helo+|hallo|halo|alo+|xin chào|xin chao|chào buổi (?:sáng|trưa|chiều|tối)){_TAIL}"
    r"|chào(?: (?:bạn|em|anh|chị|trợ lý|trợ lý bếp|bếp|nhé|ạ|cả nhà))*|chao ban)"
)
_THANKS = re.compile(
    rf"(?:(?:ok|oke|okay|vâng|dạ|tuyệt|hay quá) )?(?:mình |tôi |em )?"
    rf"(?:cảm ơn|cám ơn|cam on|thanks|thank you|thank|tks|thks){_TAIL}"
)
_BYE = re.compile(rf"(?:tạm biệt|tam biet|bye+(?: bye+)?|goodbye|hẹn gặp lại|chúc ngủ ngon){_TAIL}")
_WHO = re.compile(
    r"(?:bạn|ban|em|trợ lý) (?:là ai|la ai|tên gì|tên là gì|làm được gì|lam duoc gi|làm được những gì|"
    r"có thể làm gì|giúp được gì|giúp gì được)(?: (?:vậy|thế|nhỉ|ạ))?"
)
_OK = re.compile(
    r"(?:ok+|oke+|okay|oki|ừ|ừm|vâng|dạ|được rồi|hiểu rồi|tuyệt|tuyệt vời|hay quá)(?: (?:bạn|nhé|nha|ạ|rồi))*"
)

GREETING = (
    "Chào bạn! 👋 Hôm nay bạn muốn nấu gì? Mình có thể gợi ý món theo đồ trong tủ lạnh, hoặc chỉ cách nấu một món."
)
THANKS = "Không có gì! Chúc bạn nấu ngon miệng 🍲"
BYE = "Tạm biệt bạn, hẹn gặp lại trong bếp nhé! 👋"
WHO = (
    "Mình là **Trợ lý bếp** của Mỹ Vị. Mình có thể:\n"
    "- Gợi ý món nấu được từ đồ trong tủ lạnh\n"
    "- Hướng dẫn nấu từng bước theo đúng đồ bạn đang có\n"
    "- Chỉ ra món đó còn thiếu gì và thay bằng gì\n\n"
    "Bạn muốn bắt đầu với món nào?"
)
OK = "Vâng! Cần gợi ý món hay cách nấu thì bạn cứ hỏi mình nhé."


def _plain(text: str) -> str:
    """Lower case, accents kept, without punctuation and emoji."""
    t = unicodedata.normalize("NFC", text).lower()
    return " ".join("".join(ch if ch.isalnum() else " " for ch in t).split())


def answer(text: str, previous: str | None = None) -> str | None:
    """The reply to a small-talk message, or None when the agent should handle it.

    ``previous`` is the assistant's last message: "ok" after a question is an answer to it, not small talk.
    """
    t = _plain(text)
    for pattern, reply in ((_GREETING, GREETING), (_THANKS, THANKS), (_BYE, BYE), (_WHO, WHO)):
        if pattern.fullmatch(t):
            return reply
    if previous is not None and "?" not in previous and _OK.fullmatch(t):
        return OK
    return None
