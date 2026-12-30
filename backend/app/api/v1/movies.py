from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import (
    AuthContext,
    get_app_settings,
    get_db,
    get_optional_auth,
    get_redis,
)
from app.core.config import Settings
from app.core.rate_limit import enforce_rate_limit
from app.core.redis import RedisManager
from app.repositories.catalog_repo import CatalogRepository
from app.schemas.movies import (
    GenreOut,
    MovieDetail,
    MovieTrailerResponse,
    PaginatedMoviesResponse,
    RecommendationsResponse,
    SearchResponse,
    WatchProvidersResponse,
)
from app.services.catalog_service import CatalogService
from app.services.recommendation_service import LibraryAndRecommendationService
from app.services.search_service import SearchService

router = APIRouter(tags=["Catalog, Search & Discovery"])


@router.get("/genres", response_model=list[GenreOut])
async def list_genres(
    session: AsyncSession = Depends(get_db),
) -> list[GenreOut]:
    rows = await CatalogRepository(session).list_genres()
    return [GenreOut(id=g.id, provider_id=g.provider_id, name=g.name) for g in rows]


@router.get("/movies", response_model=PaginatedMoviesResponse)
async def list_movies(
    cursor: str | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=100),
    language: str | None = Query(default=None),
    genre_id: int | None = Query(default=None),
    min_runtime: int | None = Query(default=None, ge=1),
    max_runtime: int | None = Query(default=None, ge=1),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> PaginatedMoviesResponse:
    return await CatalogService(session, settings=settings).list_movies(
        cursor=cursor,
        limit=limit,
        language=language,
        genre_provider_id=genre_id,
        min_runtime=min_runtime,
        max_runtime=max_runtime,
    )


@router.get("/movies/{movie_id}", response_model=MovieDetail)
async def get_movie(
    movie_id: UUID,
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> MovieDetail:
    return await CatalogService(session, settings=settings).get_movie_detail(movie_id)


@router.get("/movies/{movie_id}/providers", response_model=WatchProvidersResponse)
async def get_movie_providers(
    movie_id: UUID,
    region: str = Query(default="US", min_length=2, max_length=8),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> WatchProvidersResponse:
    return await CatalogService(session, settings=settings).get_watch_providers(
        movie_id=movie_id,
        region=region,
    )


@router.get("/movies/{movie_id}/trailer", response_model=MovieTrailerResponse)
async def get_movie_trailer(
    movie_id: UUID,
    session: AsyncSession = Depends(get_db),
    redis: RedisManager = Depends(get_redis),
    settings: Settings = Depends(get_app_settings),
) -> MovieTrailerResponse:
    return await CatalogService(session, redis=redis, settings=settings).get_movie_trailer(
        movie_id=movie_id
    )


@router.get("/search", response_model=SearchResponse)
async def search_movies(
    request: Request,
    q: str = Query(min_length=1, max_length=300),
    limit: int = Query(default=20, ge=1, le=50),
    session: AsyncSession = Depends(get_db),
    redis: RedisManager = Depends(get_redis),
    settings: Settings = Depends(get_app_settings),
) -> SearchResponse:
    client_ip = request.client.host if request.client else "unknown"
    await enforce_rate_limit(redis, "search", client_ip, limit=60, window_seconds=60, settings=settings)
    return await SearchService(session, settings=settings).search(q, limit=limit)


@router.get("/recommendations", response_model=RecommendationsResponse)
async def get_recommendations(
    limit: int = Query(default=20, ge=1, le=50),
    auth: AuthContext | None = Depends(get_optional_auth),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> RecommendationsResponse:
    return await LibraryAndRecommendationService(session, settings=settings).get_personalized_recommendations(
        principal_id=auth.principal_id if auth else None,
        limit=limit,
    )
