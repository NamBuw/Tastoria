"""Minimal client for an OpenAI-compatible chat-completions endpoint (NVIDIA NIM, https://build.nvidia.com).

Only what the agent needs: one call with optional tools, returning the assistant message. The key never leaves this
object (no logging of headers or payloads). A fallback model is tried once when the primary times out, is rate-limited
or answers 5xx, so a slow or overloaded free endpoint does not fail the chat.
"""

from __future__ import annotations

from typing import Any

import httpx

from tastoria.core.errors import ApiError, ProblemCode

# Per-model request options for speed: reasoning ("thinking") multiplies latency 3× for a cooking chat and on small
# token budgets can eat the whole answer. Overridden by TASTORIA_NIM_EXTRA_BODY.
MODEL_EXTRA: dict[str, dict[str, Any]] = {
    "nvidia/nemotron": {"chat_template_kwargs": {"enable_thinking": False}},
    "z-ai/glm": {"reasoning_effort": "low"},
}


def extra_for(model: str) -> dict[str, Any]:
    return next((v for k, v in MODEL_EXTRA.items() if model.startswith(k)), {})

DEFAULT_TEMPERATURE = 0.3  # reading the question must be steady; the writer asks for more (service.WRITER_TEMPERATURE)


class _Retryable(Exception):
    def __init__(self, error: ApiError) -> None:
        self.error = error


class NimClient:
    def __init__(
        self,
        api_key: str,
        *,
        base_url: str,
        model: str,
        timeout_s: float = 60.0,
        transport: httpx.BaseTransport | None = None,
        extra_body: dict[str, Any] | None = None,
        fallback_model: str | None = None,
    ) -> None:
        self.model = model  # the model that answered last (the primary until a fallback is used)
        self.models = [model] + ([fallback_model] if fallback_model and fallback_model != model else [])
        self._extra_body = extra_body
        self.extra = self._extra(model)
        self._http = httpx.Client(
            base_url=base_url.rstrip("/"),
            headers={"Authorization": f"Bearer {api_key}", "Accept": "application/json"},
            timeout=timeout_s,
            transport=transport,
        )

    def _extra(self, model: str) -> dict[str, Any]:
        return extra_for(model) if self._extra_body is None else self._extra_body

    def chat(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]] | None = None,
        temperature: float = DEFAULT_TEMPERATURE,
    ) -> dict[str, Any]:
        last: ApiError | None = None
        for model in self.models:
            try:
                msg = self._chat_once(model, messages, tools, temperature)
            except _Retryable as r:
                last = r.error
                continue
            self.model = model
            return msg
        assert last is not None
        raise last

    def _chat_once(
        self, model: str, messages: list[dict[str, Any]], tools: list[dict[str, Any]] | None, temperature: float
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {"model": model, "messages": messages, "temperature": temperature, "max_tokens": 1500}
        payload |= self._extra(model)
        if tools:
            payload["tools"] = tools
            payload["tool_choice"] = "auto"
        try:
            r = self._http.post("/chat/completions", json=payload)
        except httpx.HTTPError as exc:
            raise _Retryable(
                ApiError(503, ProblemCode.temporarily_unavailable, "Trợ lý bếp tạm thời không kết nối được.")
            ) from exc
        if r.status_code == 429:
            raise _Retryable(
                ApiError(
                    503,
                    ProblemCode.temporarily_unavailable,
                    "Trợ lý bếp đang quá tải, thử lại sau ít phút.",
                    headers={"Retry-After": "30"},
                )
            )
        if r.status_code >= 500:
            raise _Retryable(ApiError(503, ProblemCode.temporarily_unavailable, f"Dịch vụ AI trả lỗi {r.status_code}."))
        if r.status_code >= 400:
            raise ApiError(503, ProblemCode.temporarily_unavailable, f"Dịch vụ AI trả lỗi {r.status_code}.")
        try:
            return r.json()["choices"][0]["message"]
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise ApiError(
                503, ProblemCode.temporarily_unavailable, "Dịch vụ AI trả lời không đúng định dạng."
            ) from exc
