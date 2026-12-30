from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import AuthContext, get_app_settings, get_db, require_user_auth
from app.core.config import Settings
from app.schemas.rooms import LibraryItemOut, LibraryUpsertRequest, TasteSummaryResponse
from app.services.recommendation_service import LibraryAndRecommendationService

router = APIRouter(tags=["Library & Taste"])


@router.get("/me/library", response_model=list[LibraryItemOut])
async def get_library(
    status_filter: str | None = Query(default=None, alias="status"),
    auth: AuthContext = Depends(require_user_auth),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> list[LibraryItemOut]:
    return await LibraryAndRecommendationService(session, settings=settings).list_library(
        auth.principal_id, status=status_filter
    )


@router.put("/me/library/{movie_id}", response_model=LibraryItemOut)
async def upsert_library_item(
    movie_id: UUID,
    body: LibraryUpsertRequest,
    auth: AuthContext = Depends(require_user_auth),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> LibraryItemOut:
    return await LibraryAndRecommendationService(session, settings=settings).upsert_library_item(
        auth.principal_id, movie_id, body
    )


@router.delete("/me/library/{movie_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_library_item(
    movie_id: UUID,
    auth: AuthContext = Depends(require_user_auth),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> Response:
    await LibraryAndRecommendationService(session, settings=settings).delete_library_item(
        auth.principal_id, movie_id
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me/taste", response_model=TasteSummaryResponse)
async def get_taste(
    auth: AuthContext = Depends(require_user_auth),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> TasteSummaryResponse:
    return await LibraryAndRecommendationService(session, settings=settings).get_taste_summary(
        auth.principal_id
    )
