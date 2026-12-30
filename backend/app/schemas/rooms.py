from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field

from app.domain.enums import ConsensusRule, LibraryStatus, VoteDecision


class RoomSettings(BaseModel):
    languages: list[str] = Field(default_factory=list)
    include_genre_ids: list[int] = Field(default_factory=list)
    exclude_genre_ids: list[int] = Field(default_factory=list)
    min_runtime: int | None = Field(default=None, ge=15, le=400)
    max_runtime: int | None = Field(default=None, ge=15, le=400)
    min_year: int | None = Field(default=None, ge=1900, le=2035)
    max_year: int | None = Field(default=None, ge=1900, le=2035)
    required_provider_ids: list[int] = Field(default_factory=list)
    exclude_movie_ids: list[str] = Field(default_factory=list)
    include_adult: bool = False
    consensus_rule: ConsensusRule = ConsensusRule.UNANIMOUS
    custom_proportion: float | None = Field(default=None, gt=0.0, le=1.0)
    deck_size: int = Field(default=40, ge=1, le=100)


class CreateRoomRequest(BaseModel):
    name: str = Field(default="Movie Night", min_length=1, max_length=120)
    region: str = Field(default="US", min_length=2, max_length=8)
    settings: RoomSettings = Field(default_factory=RoomSettings)


class UpdateRoomRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    region: str | None = Field(default=None, min_length=2, max_length=8)
    settings: RoomSettings | None = None


class RoomInviteResponse(BaseModel):
    invite_id: UUID
    room_id: UUID
    invite_token: str
    expires_at: datetime


class JoinRoomRequest(BaseModel):
    invite_token: str = Field(min_length=8, max_length=256)
    display_name: str | None = Field(default=None, min_length=1, max_length=80)


class JoinRoomResponse(BaseModel):
    room_id: UUID
    principal_id: UUID
    role: str
    access_token: str | None = None
    expires_at: datetime | None = None


class RoomMemberOut(BaseModel):
    principal_id: UUID
    role: str
    display_name: str
    joined_at: datetime
    online: bool = False


class RoundSummaryOut(BaseModel):
    id: UUID
    room_id: UUID
    number: int
    status: str
    consensus_rule: str
    threshold: int
    eligible_count: int
    candidate_count: int
    match_count: int
    version: int
    selected_movie_id: UUID | None = None
    created_at: datetime


class RoomSnapshotResponse(BaseModel):
    id: UUID
    name: str
    host_id: UUID
    status: str
    region: str
    settings: dict[str, Any]
    version: int
    last_sequence: int
    expires_at: datetime
    members: list[RoomMemberOut]
    active_round: RoundSummaryOut | None = None


class StartRoundRequest(BaseModel):
    consensus_rule: ConsensusRule | None = None
    custom_proportion: float | None = Field(default=None, gt=0.0, le=1.0)
    deck_size: int | None = Field(default=None, ge=1, le=100)


class CandidateOut(BaseModel):
    movie_id: UUID
    position: int
    score: float
    reasons: list[str]
    title: str
    overview: str
    runtime: int | None = None
    language: str
    vote_average: float
    poster_path: str | None = None
    genres: list[str] = Field(default_factory=list)


class CandidatesResponse(BaseModel):
    round_id: UUID
    status: str
    items: list[CandidateOut]
    my_votes: dict[str, str] = Field(default_factory=dict)
    next_cursor: int | None = None


class VoteRequest(BaseModel):
    decision: VoteDecision


class VoteResponse(BaseModel):
    decision: VoteDecision
    revision: int
    matched: bool
    match_revoked: bool = False
    positive_votes: int
    threshold: int
    room_version: int


class MatchOut(BaseModel):
    id: UUID
    round_id: UUID
    movie_id: UUID
    title: str
    vote_count: int
    created_at: datetime


class MatchesResponse(BaseModel):
    round_id: UUID
    status: str
    threshold: int
    matches: list[MatchOut]


class SelectionRequest(BaseModel):
    movie_id: UUID


class SelectionResponse(BaseModel):
    round_id: UUID
    movie_id: UUID
    selected_by: UUID
    selected_at: datetime
    room_version: int


class SocketTicketResponse(BaseModel):
    ticket: str
    expires_at: datetime
    ws_path: str


class LibraryUpsertRequest(BaseModel):
    status: LibraryStatus = LibraryStatus.WATCHLIST
    rating: float | None = Field(default=None, ge=0.5, le=10.0)
    notes: str | None = Field(default=None, max_length=2000)
    watched_at: datetime | None = None


class LibraryItemOut(BaseModel):
    movie_id: UUID
    title: str
    status: str
    rating: float | None = None
    notes: str | None = None
    watched_at: datetime | None = None
    updated_at: datetime


class TasteSummaryResponse(BaseModel):
    interaction_count: int
    profile_ready: bool
    top_genres: list[str]
    preferred_languages: list[str]
    average_rating: float | None = None
    watched_count: int
    watchlist_count: int
