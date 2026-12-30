from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.errors import DependencyUnavailableError, NotFoundError
from app.core.metrics import metrics
from app.core.redis import RedisManager, redis_manager
from app.integrations.tmdb import JUSTWATCH_ATTRIBUTION, NormalizedMovie, TMDBAdapter
from app.ml.embeddings import build_movie_embedding_text, compute_content_hash, embedding_service
from app.models.tables import Movie
from app.repositories.catalog_repo import CatalogRepository
from app.schemas.movies import (
    MovieDetail,
    MovieSummary,
    MovieTrailerResponse,
    PaginatedMoviesResponse,
    WatchProviderOfferOut,
    WatchProvidersResponse,
)


def movie_to_summary(m: Movie) -> MovieSummary:
    return MovieSummary(
        id=m.id,
        tmdb_id=m.tmdb_id,
        title=m.title,
        original_title=m.original_title,
        overview=m.overview,
        release_date=m.release_date,
        runtime=m.runtime,
        language=m.language,
        adult=m.adult,
        vote_average=m.vote_average,
        vote_count=m.vote_count,
        popularity=m.popularity,
        poster_path=m.poster_path,
        backdrop_path=m.backdrop_path,
        genres=[g.name for g in (m.genres or [])],
    )


def movie_to_detail(m: Movie) -> MovieDetail:
    base = movie_to_summary(m)
    return MovieDetail(
        **base.model_dump(),
        keywords=list(m.keywords or []),
        cast_crew=dict(m.cast_crew or {}),
        metadata_updated_at=m.metadata_updated_at,
    )


class CatalogService:
    def __init__(
        self,
        session: AsyncSession,
        tmdb: TMDBAdapter | None = None,
        redis: RedisManager | None = None,
        settings: Settings | None = None,
    ) -> None:
        self.session = session
        self.settings = settings or get_settings()
        self.repo = CatalogRepository(session)
        self.tmdb = tmdb or TMDBAdapter(settings=self.settings)
        self.redis = redis or redis_manager

    async def list_movies(
        self,
        *,
        cursor: str | None = None,
        limit: int = 20,
        language: str | None = None,
        genre_provider_id: int | None = None,
        min_runtime: int | None = None,
        max_runtime: int | None = None,
        include_adult: bool = False,
    ) -> PaginatedMoviesResponse:
        offset = int(cursor) if cursor and cursor.isdigit() else 0
        page_size = max(1, min(limit, 100))
        rows = await self.repo.list_movies(
            include_adult=include_adult,
            language=language,
            genre_provider_id=genre_provider_id,
            min_runtime=min_runtime,
            max_runtime=max_runtime,
            offset=offset,
            limit=page_size + 1,
        )
        has_more = len(rows) > page_size
        page_rows = rows[:page_size]
        next_cursor = str(offset + page_size) if has_more else None
        return PaginatedMoviesResponse(
            items=[movie_to_summary(m) for m in page_rows],
            next_cursor=next_cursor,
        )

    async def get_movie_detail(self, movie_id: UUID) -> MovieDetail:
        movie = await self.repo.get_movie(movie_id)
        if movie is None:
            raise NotFoundError("Movie not found", code="MOVIE_NOT_FOUND")
        return movie_to_detail(movie)

    async def get_watch_providers(
        self,
        movie_id: UUID,
        region: str,
        *,
        refresh_if_stale: bool = True,
    ) -> WatchProvidersResponse:
        movie = await self.repo.get_movie(movie_id)
        if movie is None:
            raise NotFoundError("Movie not found", code="MOVIE_NOT_FOUND")

        region_u = region.upper()
        cached = await self.repo.get_watch_providers(movie_id, region_u)
        now = datetime.now(UTC)
        ttl = timedelta(seconds=self.settings.tmdb_provider_ttl_seconds)

        fetched_at: datetime | None = None
        is_stale = False
        if cached:
            fetched_at = max(
                (wp.fetched_at if wp.fetched_at.tzinfo else wp.fetched_at.replace(tzinfo=UTC))
                for wp in cached
            )
            is_stale = (now - fetched_at) > ttl

        if (not cached or is_stale) and refresh_if_stale and self.tmdb.configured:
            try:
                offers = await self.tmdb.fetch_watch_providers(movie.tmdb_id, region_u)
                cached = await self.repo.replace_watch_providers(movie_id, region_u, offers)
                await self.session.commit()
                fetched_at = now
                is_stale = False
            except DependencyUnavailableError:
                metrics.inc("provider_fallback_to_stale")

        if not cached:
            return WatchProvidersResponse(
                movie_id=movie_id,
                region=region_u,
                status="unknown",
                stale=False,
                fetched_at=fetched_at,
                attribution=JUSTWATCH_ATTRIBUTION,
                offers=[],
            )

        status_str = "stale" if is_stale else "available"
        return WatchProvidersResponse(
            movie_id=movie_id,
            region=region_u,
            status=status_str,
            stale=is_stale,
            fetched_at=fetched_at,
            attribution=cached[0].attribution or JUSTWATCH_ATTRIBUTION,
            offers=[
                WatchProviderOfferOut(
                    provider_id=wp.provider_id,
                    provider_name=wp.provider_name,
                    logo_path=wp.logo_path,
                    offer_type=wp.offer_type,
                    source_link=wp.source_link,
                    attribution=wp.attribution,
                )
                for wp in cached
            ],
        )

    async def get_movie_trailer(self, movie_id: UUID) -> MovieTrailerResponse:
        movie = await self.repo.get_movie(movie_id)
        if movie is None:
            raise NotFoundError("Movie not found", code="MOVIE_NOT_FOUND")

        cache_key = f"trailer:{movie.tmdb_id}"
        cached_raw = await self.redis.get(cache_key)
        if cached_raw:
            try:
                data = json.loads(cached_raw)
                return MovieTrailerResponse(movie_id=movie_id, **data)
            except (json.JSONDecodeError, ValueError):
                pass

        if not self.tmdb.configured:
            return MovieTrailerResponse(movie_id=movie_id, available=False)

        try:
            trailer = await self.tmdb.fetch_best_trailer(movie.tmdb_id)
        except DependencyUnavailableError:
            return MovieTrailerResponse(movie_id=movie_id, available=False)

        if trailer is None:
            empty_payload: dict[str, Any] = {"available": False}
            await self.redis.set(cache_key, json.dumps(empty_payload), ex=60 * 60 * 6)
            return MovieTrailerResponse(movie_id=movie_id, available=False)

        payload: dict[str, Any] = {
            "available": True,
            "video_key": trailer.video_key,
            "name": trailer.name,
            "site": trailer.site,
            "video_type": trailer.video_type,
            "official": trailer.official,
            "embed_url": trailer.embed_url,
            "watch_url": trailer.watch_url,
        }
        await self.redis.set(cache_key, json.dumps(payload), ex=60 * 60 * 24)
        return MovieTrailerResponse(movie_id=movie_id, **payload)

    async def ingest_movies_with_embeddings(self, normalized_movies: list[NormalizedMovie]) -> list[Movie]:
        saved: list[Movie] = []
        for nm in normalized_movies:
            movie = await self.repo.upsert_movie(nm)
            genre_names = [g.name for g in (movie.genres or [])]
            text = build_movie_embedding_text(
                title=movie.title,
                overview=movie.overview,
                genres=genre_names,
                keywords=list(movie.keywords or []),
                cast_crew=dict(movie.cast_crew or {}),
            )
            chash = compute_content_hash(text)
            if movie.content_hash != chash:
                vec = embedding_service.encode_one(text)
                movie.content_hash = chash
                await self.repo.upsert_embedding(
                    movie_id=movie.id,
                    model_version=self.settings.embedding_version,
                    embedding=vec,
                    content_hash=chash,
                )
            saved.append(movie)
        await self.session.commit()
        return saved
