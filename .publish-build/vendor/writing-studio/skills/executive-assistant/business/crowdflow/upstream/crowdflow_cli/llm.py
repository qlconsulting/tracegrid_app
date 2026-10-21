"""Minimal OpenAI-compatible chat client. `requests` only, no SDK.

Talks to any `/chat/completions` endpoint that speaks the OpenAI wire format
(DeepSeek, OpenAI, Groq, Ollama, vLLM, ...). Uses `response_format` JSON mode when the
endpoint supports it and transparently falls back to text parsing when it does not.
"""

from __future__ import annotations

import json
import re
import time
from typing import Any

import requests

from .config import Config

RETRYABLE = (429, 500, 502, 503, 504)


class LLMError(RuntimeError):
    pass


class Client:
    def __init__(self, config: Config):
        self.config = config
        if not config.api_key:
            raise LLMError(
                "No API key configured. Run `crowdflow setup`, set CROWDFLOW_API_KEY, "
                "or pass --key."
            )
        self._session = requests.Session()

    def _endpoint(self) -> str:
        return self.config.base_url.rstrip("/") + "/chat/completions"

    def test(self, timeout: int = 30) -> tuple[bool, str]:
        """Verify the endpoint is reachable and the key is accepted.

        Tries GET /models first (cheap, no tokens). If the endpoint does not
        implement it, falls back to a one-token completion to prove the key.
        Returns (ok, human-readable detail).
        """
        base = self.config.base_url.rstrip("/")
        try:
            resp = self._session.get(
                base + "/models",
                headers={"Authorization": f"Bearer {self.config.api_key}"},
                timeout=timeout,
            )
            if resp.status_code == 200:
                return True, base + "/models"
        except requests.RequestException:
            pass
        try:
            self.chat([{"role": "user", "content": "ping"}], max_tokens=1,
                      temperature=0)
            return True, base + "/chat/completions"
        except LLMError as exc:
            return False, str(exc)

    def list_models(self, timeout: int = 30) -> list[str]:
        """Model ids advertised by the endpoint, or [] if unsupported."""
        base = self.config.base_url.rstrip("/")
        try:
            resp = self._session.get(
                base + "/models",
                headers={"Authorization": f"Bearer {self.config.api_key}"},
                timeout=timeout,
            )
        except requests.RequestException:
            return []
        if resp.status_code != 200:
            return []
        try:
            data = resp.json()
        except ValueError:
            return []
        return [m.get("id") for m in data.get("data", []) if isinstance(m, dict)]

    def ping(self, timeout: int = 60) -> None:
        """One-token completion to prove the configured model actually answers."""
        self.chat([{"role": "user", "content": "ping"}], max_tokens=1, temperature=0)

    def chat(self, messages, *, temperature=0.7, max_tokens=None,
             json_object: bool = False) -> str:
        body: dict[str, Any] = {
            "model": self.config.model,
            "messages": messages,
            "temperature": temperature,
        }
        if max_tokens:
            body["max_tokens"] = max_tokens
        if json_object:
            body["response_format"] = {"type": "json_object"}
        text = self._post(body)
        if not text:
            raise LLMError("the API returned an empty completion")
        return text

    def chat_json(self, messages, *, temperature=0.7, max_tokens=None) -> Any:
        text = self.chat(messages, temperature=temperature, max_tokens=max_tokens,
                         json_object=True)
        return load_json(text)

    def _post(self, body: dict, attempts: int = 4) -> str:
        last: requests.Response | None = None
        for attempt in range(attempts):
            try:
                resp = self._session.post(
                    self._endpoint(),
                    headers={
                        "Authorization": f"Bearer {self.config.api_key}",
                        "Content-Type": "application/json",
                    },
                    json=body,
                    timeout=240,
                )
            except requests.RequestException as exc:
                last = None
                if attempt < attempts - 1:
                    time.sleep(2 ** attempt)
                    continue
                raise LLMError(f"network error talking to {self._endpoint()}: {exc}") from exc

            if resp.status_code == 200:
                try:
                    data = resp.json()
                except ValueError as exc:
                    raise LLMError("the API returned a non-JSON response body") from exc
                try:
                    return data["choices"][0]["message"]["content"]
                except (KeyError, IndexError, TypeError) as exc:
                    raise LLMError("the API response was missing a completion") from exc

            if resp.status_code == 400 and "response_format" in resp.text and \
                    "response_format" in body:
                # Endpoint without JSON-mode support. Retry as plain text; the caller
                # extracts JSON from the reply instead.
                body.pop("response_format", None)
                continue

            last = resp
            if resp.status_code in RETRYABLE and attempt < attempts - 1:
                time.sleep(2 ** attempt)
                continue
            break

        detail = ""
        if last is not None:
            try:
                detail = last.json().get("error", {}).get("message", "")
            except ValueError:
                detail = last.text
            if not detail:
                detail = last.text
        raise LLMError(
            f"API call failed ({getattr(last, 'status_code', '?')}): {detail[:400]}"
        )


def _strip_fences(text: str) -> str:
    t = text.strip()
    if t.startswith("```"):
        lines = t.splitlines()
        if lines and lines[0].strip().startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip().startswith("```"):
            lines = lines[:-1]
        t = "\n".join(lines).strip()
    return t


def _balanced_region(text: str) -> str | None:
    """The first string-aware `{...}` / `[...]` region, or None."""
    start = -1
    for i, ch in enumerate(text):
        if ch in "{[":
            start = i
            break
    if start < 0:
        return None
    depth = 0
    in_str = False
    esc = False
    quote = ""
    for i in range(start, len(text)):
        ch = text[i]
        if in_str:
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == quote:
                in_str = False
            continue
        if ch in "\"'":
            in_str = True
            quote = ch
        elif ch in "{[":
            depth += 1
        elif ch in "}]":
            depth -= 1
            if depth == 0:
                return text[start:i + 1]
    return None


def _close_truncated(region: str) -> str | None:
    """Close an object/array that got cut off, so a truncated reply still parses."""
    out = []
    stack: list[str] = []
    in_str = False
    esc = False
    quote = ""
    for ch in region:
        if in_str:
            out.append(ch)
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == quote:
                in_str = False
            continue
        if ch in "\"'":
            in_str = True
            quote = ch
            out.append(ch)
        elif ch in "{[":
            stack.append("}" if ch == "{" else "]")
            out.append(ch)
        elif ch in "}]":
            if stack:
                stack.pop()
            out.append(ch)
        else:
            out.append(ch)
    if not stack:
        return None
    tail = ""
    if in_str:
        tail += quote
    for closer in reversed(stack):
        tail += closer
    return re.sub(r",\s*([}\]])", r"\1", "".join(out)) + tail


def load_json(text: str) -> Any:
    raw = _strip_fences(text)
    candidates = [raw]
    region = _balanced_region(raw)
    if region:
        candidates.append(region)
        closed = _close_truncated(region)
        if closed:
            candidates.append(closed)
    for candidate in candidates:
        try:
            return json.loads(candidate)
        except (ValueError, json.JSONDecodeError):
            continue
    snippet = raw.strip().replace("\n", " ")[:300]
    raise LLMError(
        "The model did not return valid JSON. Retry, or try a different "
        f"model/base URL. Got: {snippet}"
    )
