from __future__ import annotations

import asyncio
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import delete, select, update

from app.core.config import get_settings
from app.core.db import db_manager
from app.core.logging import get_logger
from app.core.metrics import metrics
from app.domain.enums import RoomStatus
from app.integrations.tmdb import TMDBAdapter
from app.ml.embeddings import build_movie_embedding_text, compute_content_hash, embedding_service
from app.models.tables import IdempotencyKey, OutboxEvent, Principal, Room, RoomInvite
from app.repositories.catalog_repo import CatalogRepository
from app.services.catalog_service import CatalogService
from app.workers.celery_app import celery_app

logger = get_logger(__name__)


def _run_async(coro: Any) -> Any:
    return asyncio.run(coro)


async def _refresh_popular_catalog_async(pages: int = 2) -> dict[str, int]:
    settings = get_settings()
    tmdb = TMDBAdapter(settings=settings)
    if not tmdb.configured:
        return {"ingested": 0, "skipped": 1}

    ingested = 0
    try:
        async with db_manager.session_factory() as session:
            repo = CatalogRepository(session)
            for gid, gname in await tmdb.fetch_genres():
                await repo.upsert_genre(gid, gname)
            await session.commit()

            svc = CatalogService(session, tmdb=tmdb, settings=settings)
            for page in range(1, pages + 1):
                movies = await tmdb.discover_popular(page=page)
                saved = await svc.ingest_movies_with_embeddings(movies)
                ingested += len(saved)
    finally:
        await tmdb.close()
    return {"ingested": ingested}


async def _generate_missing_embeddings_async(batch_limit: int = 100) -> dict[str, int]:
    settings = get_settings()
    updated = 0
    async with db_manager.session_factory() as session:
        repo = CatalogRepository(session)
        movies = await repo.list_all_movies(include_adult=True, limit=batch_limit)
        for movie in movies:
            text = build_movie_embedding_text(
                title=movie.title,
                overview=movie.overview,
                genres=[g.name for g in (movie.genres or [])],
                keywords=list(movie.keywords or []),
                cast_crew=dict(movie.cast_crew or {}),
            )
            chash = compute_content_hash(text)
            if movie.content_hash != chash:
                vec = embedding_service.encode_one(text)
                movie.content_hash = chash
                await repo.upsert_embedding(
                    movie_id=movie.id,
                    model_version=settings.embedding_version,
                    embedding=vec,
                    content_hash=chash,
                )
                updated += 1
        await session.commit()
    return {"updated": updated}


async def _run_maintenance_cleanup_async() -> dict[str, int]:
    settings = get_settings()
    now = datetime.now(UTC)
    outbox_cutoff = now - timedelta(seconds=settings.outbox_retention_seconds)

    async with db_manager.session_factory() as session:
        expired_rooms = await session.execute(
            update(Room)
            .where(
                Room.status.in_([RoomStatus.LOBBY.value, RoomStatus.ACTIVE.value]),
                Room.expires_at <= now,
            )
            .values(status=RoomStatus.EXPIRED.value)
        )
        pruned_idem = await session.execute(
            delete(IdempotencyKey).where(IdempotencyKey.expires_at <= now)
        )
        pruned_outbox = await session.execute(
            delete(OutboxEvent).where(
                OutboxEvent.published_at.is_not(None),
                OutboxEvent.occurred_at <= outbox_cutoff,
            )
        )
        expired_invites = await session.execute(
            update(RoomInvite)
            .where(RoomInvite.revoked_at.is_(None), RoomInvite.expires_at <= now)
            .values(revoked_at=now)
        )
        expired_guests = await session.execute(
            select(Principal.id).where(
                Principal.kind == "guest",
                Principal.expires_at.is_not(None),
                Principal.expires_at <= now,
                Principal.deleted_at.is_(None),
            )
        )
        guest_ids = list(expired_guests.scalars().all())
        if guest_ids:
            await session.execute(
                update(Principal).where(Principal.id.in_(guest_ids)).values(deleted_at=now)
            )
        await session.commit()

    return {
        "expired_rooms": int(getattr(expired_rooms, "rowcount", 0) or 0),
        "pruned_idempotency_keys": int(getattr(pruned_idem, "rowcount", 0) or 0),
        "pruned_outbox_events": int(getattr(pruned_outbox, "rowcount", 0) or 0),
        "expired_invites": int(getattr(expired_invites, "rowcount", 0) or 0),
        "expired_guests": len(guest_ids),
    }


@celery_app.task(
    name="app.workers.tasks.refresh_popular_catalog",
    bind=True,
    autoretry_for=(Exception,),
    retry_backoff=True,
    max_retries=3,
)
def refresh_popular_catalog(self: Any, pages: int = 2) -> dict[str, int]:
    try:
        return dict(_run_async(_refresh_popular_catalog_async(pages=pages)))
    except Exception:
        metrics.inc("worker_job_failures")
        raise


@celery_app.task(
    name="app.workers.tasks.refresh_movie_providers",
    bind=True,
    autoretry_for=(Exception,),
    retry_backoff=True,
    max_retries=3,
)
def refresh_movie_providers(self: Any, movie_id: str, region: str) -> dict[str, Any]:
    async def _run() -> dict[str, Any]:
        async with db_manager.session_factory() as session:
            svc = CatalogService(session)
            resp = await svc.get_watch_providers(UUID(movie_id), region, refresh_if_stale=True)
            return {"movie_id": movie_id, "region": region, "status": resp.status, "count": len(resp.offers)}

    try:
        return dict(_run_async(_run()))
    except Exception:
        metrics.inc("worker_job_failures")
        raise


@celery_app.task(
    name="app.workers.tasks.generate_missing_embeddings",
    bind=True,
    autoretry_for=(Exception,),
    retry_backoff=True,
    max_retries=3,
)
def generate_missing_embeddings(self: Any, batch_limit: int = 100) -> dict[str, int]:
    try:
        return dict(_run_async(_generate_missing_embeddings_async(batch_limit=batch_limit)))
    except Exception:
        metrics.inc("worker_job_failures")
        raise


@celery_app.task(
    name="app.workers.tasks.dispatch_notification",
    bind=True,
    autoretry_for=(Exception,),
    retry_backoff=True,
    max_retries=3,
)
def dispatch_notification(self: Any, principal_id: str, event_id: str, message: str) -> dict[str, str]:
    """Opt-in deduplicated notification delivery stub (Section 15)."""
    logger.info("Dispatched notification event=%s principal=%s", event_id, principal_id)
    return {"status": "sent", "event_id": event_id}


@celery_app.task(
    name="app.workers.tasks.run_maintenance_cleanup",
    bind=True,
    autoretry_for=(Exception,),
    retry_backoff=True,
    max_retries=2,
)
def run_maintenance_cleanup(self: Any) -> dict[str, int]:
    try:
        return dict(_run_async(_run_maintenance_cleanup_async()))
    except Exception:
        metrics.inc("worker_job_failures")
        raise
