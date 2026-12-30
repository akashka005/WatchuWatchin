from __future__ import annotations

from functools import lru_cache
from typing import Annotated, Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )
    app_name: str = "WatchuWatchin"
    app_env: Literal["development", "test", "staging", "production"] = "development"
    log_level: str = "INFO"
    api_v1_prefix: str = "/api/v1"
    database_url: str = "postgresql+asyncpg://ww:ww@localhost:5432/watchuwatchin"
    database_echo: bool = False
    redis_url: str = "redis://localhost:6379/0"
    celery_broker_url: str | None = None
    celery_result_backend: str | None = None
    jwt_signing_key: str = "dev-insecure-signing-key-change-in-production-32chars"
    jwt_algorithm: str = "HS256"
    access_token_ttl: int = 900
    refresh_token_ttl: int = 60 * 60 * 24 * 14
    guest_session_ttl: int = 60 * 60 * 24
    socket_ticket_ttl: int = 60
    cors_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://localhost:5173"]
    )
    cookie_secure: bool = False
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    csrf_enabled: bool = True
    rate_limit_enabled: bool = True
    max_request_body_bytes: int = 1_048_576
    room_min_members: int = 2
    room_max_members: int = 12
    room_ttl: int = 60 * 60 * 24
    invite_ttl: int = 60 * 15
    deck_min_size: int = 1
    deck_default_size: int = 40
    deck_max_size: int = 100
    allow_vote_undo: bool = True
    tmdb_api_token: str = ""
    tmdb_base_url: str = "https://api.themoviedb.org/3"
    tmdb_timeout_seconds: float = 10.0
    tmdb_max_concurrency: int = 5
    tmdb_provider_ttl_seconds: int = 60 * 60 * 12
    tmdb_metadata_ttl_seconds: int = 60 * 60 * 24 * 7
    embedding_model: str = "all-MiniLM-L6-v2"
    embedding_version: str = "minilm-l6-v2-384"
    embedding_dim: int = 384
    use_sentence_transformers: bool = False
    llm_enabled: bool = False
    llm_provider: Literal["groq", "openrouter", "none"] = "none"
    llm_api_key: str = ""
    llm_model: str = "llama-3.1-8b-instant"
    llm_timeout_seconds: float = 8.0
    idempotency_ttl_seconds: int = 60 * 60 * 24
    outbox_retention_seconds: int = 60 * 60 * 48

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, v: object) -> list[str]:
        if isinstance(v, str):
            v = v.strip()
            if not v:
                return []
            if v.startswith("["):
                import json

                return list(json.loads(v))
            return [origin.strip() for origin in v.split(",") if origin.strip()]
        if isinstance(v, list):
            return [str(x) for x in v]
        return []

    @property
    def effective_celery_broker(self) -> str:
        return self.celery_broker_url or self.redis_url

    @property
    def effective_celery_backend(self) -> str:
        return self.celery_result_backend or self.redis_url


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
