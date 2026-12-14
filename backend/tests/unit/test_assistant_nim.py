"""The NIM client speaks OpenAI chat-completions and maps upstream failures to 503 problems; tool argument parsing."""

from __future__ import annotations

import json

import httpx
import pytest

from tastoria.core.config import Settings
from tastoria.core.errors import ApiError, ProblemCode
from tastoria.modules.assistant import tools
from tastoria.modules.assistant.nim import NimClient
from tastoria.modules.assistant.service import load_client


def _client(handler) -> NimClient:
    return NimClient("k-test", base_url="https://nim.example/v1/", model="m/x", transport=httpx.MockTransport(handler))


def test_chat_sends_model_tools_and_bearer_key() -> None:
    seen: dict = {}

    def handler(req: httpx.Request) -> httpx.Response:
        seen["url"] = str(req.url)
        seen["auth"] = req.headers["Authorization"]
        seen["body"] = json.loads(req.content)
        return httpx.Response(200, json={"choices": [{"message": {"role": "assistant", "content": "chào"}}]})

    out = _client(handler).chat([{"role": "user", "content": "hi"}], tools.SPECS)
    assert out["content"] == "chào"
    assert seen["url"] == "https://nim.example/v1/chat/completions"
    assert seen["auth"] == "Bearer k-test"
    assert seen["body"]["model"] == "m/x" and seen["body"]["tool_choice"] == "auto"
    assert {t["function"]["name"] for t in seen["body"]["tools"]} == set(tools.RUNNERS)


@pytest.mark.parametrize("status", [429, 500, 401])
def test_upstream_errors_become_503(status: int) -> None:
    c = _client(lambda req: httpx.Response(status, json={"error": "x"}))
    with pytest.raises(ApiError) as e:
        c.chat([{"role": "user", "content": "hi"}])
    assert e.value.status == 503 and e.value.code == ProblemCode.temporarily_unavailable


def test_malformed_answer_is_503() -> None:
    c = _client(lambda req: httpx.Response(200, json={"nope": 1}))
    with pytest.raises(ApiError):
        c.chat([{"role": "user", "content": "hi"}])


def test_no_key_means_no_client() -> None:
    assert load_client(Settings(_env_file=None)) is None
    assert load_client(Settings(_env_file=None, nim_api_key="  ")) is None
    c = load_client(Settings(_env_file=None, nim_api_key="abc", nim_model="m/y"))
    assert c is not None and c.model == "m/y"
    assert "nvapi-SECRET-42" not in repr(Settings(nim_api_key="nvapi-SECRET-42"))


def test_reasoning_is_stripped_from_the_reply() -> None:
    from tastoria.modules.assistant.service import clean_reply

    assert clean_reply("<think>xem tủ…</think>\n\nNấu **canh** nhé") == "Nấu **canh** nhé"
    assert clean_reply("Chào bạn") == "Chào bạn"


def test_tool_runner_rejects_bad_arguments() -> None:
    assert "loi" in tools.run(None, "khong_co", "{}")  # type: ignore[arg-type]
    assert "loi" in tools.run(None, "doc_tu_lanh", "{not json")  # type: ignore[arg-type]
    assert "loi" in tools.run(None, "doc_tu_lanh", "[1]")  # type: ignore[arg-type]


def test_norm_strips_vietnamese_marks() -> None:
    assert tools.norm("  Thịt Bò  Băm ") == "thit bo bam"
    assert tools.norm("Đậu phụ") == "dau phu"


@pytest.mark.parametrize(
    ("text", "tags"),
    [
        ("Tôi muốn món mặn có vị chua, đậm đà và có thịt", ["chua", "dam_da"]),
        ("món chua ngọt nào dễ làm", ["chua_ngot"]),
        ("Tủ có cà chua và trứng, nấu gì?", []),  # tomato is not a taste
        ("mình chưa ăn gì cả", []),  # "chưa" (not yet) ≠ "chua" (sour)
        ("Món gì cay cay mà giòn", ["cay", "gion"]),
    ],
)
def test_taste_words_become_dish_tags(text: str, tags: list[str]) -> None:
    assert sorted(tools.taste_tags(text)) == sorted(tags)


def test_ranking_filter_keeps_what_the_llm_forgot() -> None:
    args = tools.augment_args("goi_y_mon", {"loai_mon": "man", "nguyen_lieu_chinh": ["thit"]}, "món mặn chua có thịt")
    assert args == {"loai_mon": "man", "nguyen_lieu_chinh": ["thit"], "the_mon": ["chua"]}
    assert tools.augment_args("lay_cong_thuc", {"ten_mon": "x"}, "món chua") == {"ten_mon": "x"}


def test_fallback_model_answers_when_primary_is_overloaded() -> None:
    asked: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        model = json.loads(req.content)["model"]
        asked.append(model)
        if model == "m/primary":
            return httpx.Response(429, json={"error": "busy"})
        return httpx.Response(200, json={"choices": [{"message": {"role": "assistant", "content": "ok"}}]})

    c = NimClient(
        "k",
        base_url="https://nim.example/v1",
        model="m/primary",
        fallback_model="m/backup",
        transport=httpx.MockTransport(handler),
    )
    assert c.chat([{"role": "user", "content": "hi"}])["content"] == "ok"
    assert asked == ["m/primary", "m/backup"] and c.model == "m/backup"


def test_client_errors_do_not_fall_back() -> None:
    asked: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        asked.append(json.loads(req.content)["model"])
        return httpx.Response(401, json={"error": "bad key"})

    c = NimClient(
        "k",
        base_url="https://nim.example/v1",
        model="m/a",
        fallback_model="m/b",
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(ApiError):
        c.chat([{"role": "user", "content": "hi"}])
    assert asked == ["m/a"]  # a bad key or request would fail the same way on the backup
