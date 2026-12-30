from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import (
    AuthContext,
    enforce_guest_room_scope,
    get_app_settings,
    get_current_auth,
    get_db,
    get_redis,
)
from app.core.config import Settings
from app.core.rate_limit import enforce_rate_limit
from app.core.redis import RedisManager
from app.schemas.rooms import (
    CandidatesResponse,
    MatchesResponse,
    RoundSummaryOut,
    SelectionRequest,
    SelectionResponse,
    StartRoundRequest,
    VoteRequest,
    VoteResponse,
)
from app.services.voting_service import VotingService

router = APIRouter(tags=["Rounds & Voting"])


@router.post("/rooms/{room_id}/rounds", response_model=RoundSummaryOut, status_code=status.HTTP_201_CREATED)
async def start_round(
    room_id: UUID,
    body: StartRoundRequest | None = None,
    auth: AuthContext = Depends(get_current_auth),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> RoundSummaryOut:
    enforce_guest_room_scope(auth, room_id)
    return await VotingService(session, settings=settings).start_round(
        room_id, auth.principal_id, body or StartRoundRequest()
    )


@router.get("/rounds/{round_id}/candidates", response_model=CandidatesResponse)
async def get_round_candidates(
    round_id: UUID,
    cursor: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
    auth: AuthContext = Depends(get_current_auth),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> CandidatesResponse:
    return await VotingService(session, settings=settings).get_candidates(
        round_id, auth.principal_id, cursor=cursor, limit=limit
    )


@router.put("/rounds/{round_id}/votes/{movie_id}", response_model=VoteResponse)
async def submit_vote(
    round_id: UUID,
    movie_id: UUID,
    body: VoteRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    auth: AuthContext = Depends(get_current_auth),
    session: AsyncSession = Depends(get_db),
    redis: RedisManager = Depends(get_redis),
    settings: Settings = Depends(get_app_settings),
) -> VoteResponse:
    await enforce_rate_limit(
        redis, "votes", f"{auth.principal_id}:{round_id}", limit=120, window_seconds=60, settings=settings
    )
    return await VotingService(session, settings=settings).submit_vote(
        round_id=round_id,
        movie_id=movie_id,
        principal_id=auth.principal_id,
        body=body,
        idempotency_key=idempotency_key,
    )


@router.get("/rounds/{round_id}/matches", response_model=MatchesResponse)
async def get_round_matches(
    round_id: UUID,
    auth: AuthContext = Depends(get_current_auth),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> MatchesResponse:
    return await VotingService(session, settings=settings).get_matches(round_id, auth.principal_id)


@router.post("/rounds/{round_id}/selection", response_model=SelectionResponse)
async def finalize_round(
    round_id: UUID,
    body: SelectionRequest,
    auth: AuthContext = Depends(get_current_auth),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> SelectionResponse:
    return await VotingService(session, settings=settings).finalize_selection(
        round_id, body.movie_id, auth.principal_id
    )


@router.post("/rounds/{round_id}/cancel", response_model=RoundSummaryOut)
async def cancel_round(
    round_id: UUID,
    auth: AuthContext = Depends(get_current_auth),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> RoundSummaryOut:
    return await VotingService(session, settings=settings).cancel_round(round_id, auth.principal_id)
