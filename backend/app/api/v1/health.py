from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_app_settings, get_db, get_redis
from app.core.config import Settings
from app.core.metrics import metrics
from app.core.redis import RedisManager

router = APIRouter(tags=["Observability"])


@router.get("/health/live")
async def health_live() -> dict[str, str]:
    return {"status": "alive"}


@router.get("/health/ready")
async def health_ready(
    response: Response,
    session: AsyncSession = Depends(get_db),
    redis: RedisManager = Depends(get_redis),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    db_ok = False
    try:
        await session.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False

    redis_ok = await redis.ping()
    tmdb_configured = bool(settings.tmdb_api_token)
    llm_enabled = bool(settings.llm_enabled)

    if not db_ok:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE

    return {
        "status": "ready" if db_ok else "not_ready",
        "dependencies": {
            "database": "ok" if db_ok else "unavailable",
            "redis": "ok" if redis_ok else "degraded_fallback",
            "tmdb": "configured" if tmdb_configured else "not_configured",
            "llm": "enabled" if llm_enabled else "disabled",
        },
    }


@router.get("/metrics")
async def get_metrics() -> Response:
    return Response(content=metrics.render_prometheus(), media_type="text/plain; version=0.0.4")
