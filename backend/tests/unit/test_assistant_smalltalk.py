"""Small talk is answered without the LLM; anything that may be about food goes to the agent."""

import pytest

from tastoria.modules.assistant import smalltalk


@pytest.mark.parametrize(
    ("text", "reply"),
    [
        ("Hi", smalltalk.GREETING),
        ("hiii 👋", smalltalk.GREETING),
        ("Xin chào!", smalltalk.GREETING),
        ("chào bạn nhé", smalltalk.GREETING),
        ("hello bạn", smalltalk.GREETING),
        ("cảm ơn nhé", smalltalk.THANKS),
        ("Ok, cảm ơn bạn nhiều!", smalltalk.THANKS),
        ("cam on", smalltalk.THANKS),
        ("bye", smalltalk.BYE),
        ("bạn là ai?", smalltalk.WHO),
        ("bạn làm được gì vậy", smalltalk.WHO),
    ],
)
def test_small_talk(text: str, reply: str) -> None:
    assert smalltalk.answer(text) == reply


@pytest.mark.parametrize(
    "text",
    [
        "hi, tối nay nấu gì",
        "cảm ơn, còn món nào nữa không",
        "cháo",
        "chao",
        "cháo gà nấu sao",
        "món đầu tiên",
        "bạn là ai mà biết nấu phở",
        "nấu gì",
        "👍",
    ],
)
def test_the_rest_goes_to_the_agent(text: str) -> None:
    assert smalltalk.answer(text, "Món này xong rồi.") is None


def test_ok_is_an_answer_when_the_assistant_asked() -> None:
    assert smalltalk.answer("ok", "Bạn muốn mình hướng dẫn món này không?") is None
    assert smalltalk.answer("ok nhé", "Chúc bạn ngon miệng.") == smalltalk.OK
    assert smalltalk.answer("ok") is None
