from __future__ import annotations

from datetime import date, datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field


class GenreOut(BaseModel):
    id: UUID
    provider_id: int
    name: str


class MovieSummary(BaseModel):
    id: UUID
    tmdb_id: int
    title: str
    original_title: str
    overview: str
    release_date: date | None = None
    runtime: int | None = None
    language: str
    adult: bool
    vote_average: float
    vote_count: int
    popularity: float
    poster_path: str | None = None
    backdrop_path: str | None = None
    genres: list[str] = Field(default_factory=list)


class MovieDetail(MovieSummary):
    keywords: list[str] = Field(default_factory=list)
    cast_crew: dict[str, Any] = Field(default_factory=dict)
    metadata_updated_at: datetime


class PaginatedMoviesResponse(BaseModel):
    items: list[MovieSummary]
    next_cursor: str | None = None


class WatchProviderOfferOut(BaseModel):
    provider_id: int
    provider_name: str
    logo_path: str | None = None
    offer_type: str
    source_link: str | None = None
    attribution: str


class WatchProvidersResponse(BaseModel):
    movie_id: UUID
    region: str
    status: str
    stale: bool
    fetched_at: datetime | None = None
    attribution: str
    disclaimer: str = (
        "Streaming availability is informational, may change, and links point to provider/JustWatch pages rather than direct video playback."
    )
    offers: list[WatchProviderOfferOut] = Field(default_factory=list)


class MovieTrailerResponse(BaseModel):
    movie_id: UUID
    available: bool
    video_key: str | None = None
    name: str | None = None
    site: str | None = None
    video_type: str | None = None
    official: bool = False
    embed_url: str | None = None
    watch_url: str | None = None


class SearchResultItem(BaseModel):
    movie: MovieSummary
    score: float
    reasons: list[str] = Field(default_factory=list)


class SearchResponse(BaseModel):
    query: str
    parsed_constraints: dict[str, Any] = Field(default_factory=dict)
    items: list[SearchResultItem]


class RecommendationItem(BaseModel):
    movie: MovieSummary
    score: float
    reasons: list[str] = Field(default_factory=list)


class RecommendationsResponse(BaseModel):
    items: list[RecommendationItem]
    profile_ready: bool
