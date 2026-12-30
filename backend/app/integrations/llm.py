from __future__ import annotations

import json
from typing import Any

import httpx
from pydantic import BaseModel, Field, ValidationError

from app.core.config import Settings, get_settings
from app.core.logging import get_logger

logger = get_logger(__name__)


class ParsedSearchIntent(BaseModel):
    cleaned_query: str = ""
    genres: list[str] = Field(default_factory=list)
    languages: list[str] = Field(default_factory=list)
    max_runtime: int | None = Field(default=None, ge=15, le=400)
    min_runtime: int | None = Field(default=None, ge=15, le=400)
    min_year: int | None = Field(default=None, ge=1900, le=2035)
    max_year: int | None = Field(default=None, ge=1900, le=2035)


class OptionalLLMAdapter:
    PROVIDER_URLS = {
        "groq": "https://api.groq.com/openai/v1/chat/completions",
        "openrouter": "https://openrouter.ai/api/v1/chat/completions",
    }

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()

    @property
    def enabled(self) -> bool:
        return (
            self.settings.llm_enabled
            and self.settings.llm_provider in self.PROVIDER_URLS
            and bool(self.settings.llm_api_key)
        )

    async def parse_search_query(self, raw_query: str) -> ParsedSearchIntent | None:
        if not self.enabled:
            return None

        url = self.PROVIDER_URLS[self.settings.llm_provider]
        system_prompt = (
            "Extract movie search constraints as strict JSON with keys: "
            "cleaned_query (str), genres (list[str]), languages (list[str] ISO-639-1), "
            "min_runtime (int|null), max_runtime (int|null), min_year (int|null), max_year (int|null). "
            "Do not invent facts. Output JSON only."
        )
        payload: dict[str, Any] = {
            "model": self.settings.llm_model,
            "temperature": 0.0,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": raw_query[:300]},
            ],
        }
        try:
            async with httpx.AsyncClient(timeout=self.settings.llm_timeout_seconds) as client:
                resp = await client.post(
                    url,
                    json=payload,
                    headers={"Authorization": f"Bearer {self.settings.llm_api_key}"},
                )
                resp.raise_for_status()
                content = resp.json()["choices"][0]["message"]["content"]
                return ParsedSearchIntent.model_validate(json.loads(content))
        except (httpx.HTTPError, KeyError, json.JSONDecodeError, ValidationError) as exc:
            logger.warning("Optional LLM query parsing failed, falling back deterministically: %s", exc)
            return None

    async def paraphrase_reasons(self, grounded_reasons: list[str]) -> str | None:
        if not self.enabled or not grounded_reasons:
            return None
        return "; ".join(grounded_reasons)
