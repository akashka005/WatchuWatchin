from __future__ import annotations

from app.core.config import Settings, get_settings
from app.core.errors import RateLimitError
from app.core.redis import RedisManager


async def enforce_rate_limit(
    redis: RedisManager,
    scope: str,
    subject: str,
    limit: int,
    window_seconds: int,
    settings: Settings | None = None,
) -> None:
    cfg = settings or get_settings()
    if not cfg.rate_limit_enabled:
        return
    key = f"rl:{scope}:{subject}"
    count = await redis.incr_with_ttl(key, window_seconds)
    if count > limit:
        raise RateLimitError(
            message=f"Rate limit exceeded for {scope}. Please retry later.",
            retry_after=window_seconds,
        )
