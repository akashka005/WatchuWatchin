from __future__ import annotations

import time
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1 import auth, health, library, movies, rooms, rounds, ws
from app.core.config import Settings, get_settings
from app.core.db import db_manager
from app.core.errors import error_envelope, register_exception_handlers
from app.core.logging import configure_logging, get_logger, request_id_ctx
from app.core.metrics import metrics
from app.core.redis import redis_manager

logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    configure_logging(settings.log_level)
    await redis_manager.connect()
    logger.info("WatchuWatchin API started (env=%s)", settings.app_env)
    try:
        yield
    finally:
        await redis_manager.close()
        await db_manager.dispose()
        logger.info("WatchuWatchin API shut down cleanly")


def create_app(settings: Settings | None = None) -> FastAPI:
    cfg = settings or get_settings()

    app = FastAPI(
        title="WatchuWatchin (ww.) API",
        description="Less yapping. More watching. Social movie discovery and group decision-making backend.",
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Idempotency-Key", "X-CSRF-Token", "X-Request-ID"],
    )

    @app.middleware("http")
    async def request_context_and_limits_middleware(request: Request, call_next: object) -> Response:
        req_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
        token = request_id_ctx.set(req_id)
        start = time.perf_counter()
        try:
            content_length = request.headers.get("content-length")
            if content_length and content_length.isdigit() and int(content_length) > cfg.max_request_body_bytes:
                from fastapi.responses import JSONResponse

                return JSONResponse(
                    status_code=413,
                    content=error_envelope("PAYLOAD_TOO_LARGE", "Request payload exceeds limit"),
                    headers={"X-Request-ID": req_id},
                )
            response: Response = await call_next(request)  # type: ignore[operator]
            response.headers["X-Request-ID"] = req_id
            elapsed_ms = (time.perf_counter() - start) * 1000.0
            metrics.inc("http_requests_total")
            metrics.observe_ms("http_request_latency", elapsed_ms)
            return response
        finally:
            request_id_ctx.reset(token)

    register_exception_handlers(app)

    app.include_router(health.router)
    app.include_router(ws.router)

    prefix = cfg.api_v1_prefix
    app.include_router(auth.router, prefix=prefix)
    app.include_router(movies.router, prefix=prefix)
    app.include_router(rooms.router, prefix=prefix)
    app.include_router(rounds.router, prefix=prefix)
    app.include_router(library.router, prefix=prefix)

    return app


app = create_app()
