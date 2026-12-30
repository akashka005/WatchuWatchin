from __future__ import annotations

import asyncio
import random
import re
from dataclasses import dataclass, field
from datetime import date
from typing import Any

import httpx

from app.core.config import Settings, get_settings
from app.core.errors import DependencyUnavailableError
from app.core.logging import get_logger
from app.core.metrics import metrics
from app.core.security import validate_provider_url

logger = get_logger(__name__)

JUSTWATCH_ATTRIBUTION = "Streaming availability data provided by JustWatch via TMDB"


@dataclass
class NormalizedMovie:
    tmdb_id: int
    title: str
    original_title: str
    overview: str
    release_date: date | None
    runtime: int | None
    language: str
    adult: bool
    vote_average: float
    vote_count: int
    popularity: float
    poster_path: str | None
    backdrop_path: str | None
    genre_ids: list[int] = field(default_factory=list)
    keywords: list[str] = field(default_factory=list)
    cast_crew: dict[str, Any] = field(default_factory=dict)


YOUTUBE_KEY_RE = re.compile(r"^[A-Za-z0-9_-]{6,20}$")


@dataclass
class NormalizedTrailer:
    video_key: str
    name: str
    site: str
    video_type: str
    official: bool
    embed_url: str
    watch_url: str


@dataclass
class NormalizedProviderOffer:
    provider_id: int
    provider_name: str
    logo_path: str | None
    offer_type: str
    source_link: str | None
    attribution: str = JUSTWATCH_ATTRIBUTION


class TMDBAdapter:
    def __init__(
        self,
        settings: Settings | None = None,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self._semaphore = asyncio.Semaphore(self.settings.tmdb_max_concurrency)
        self._client = client
        self._owns_client = client is None

    @property
    def configured(self) -> bool:
        return bool(self.settings.tmdb_api_token)

    async def _get_client(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = httpx.AsyncClient(
                base_url=self.settings.tmdb_base_url,
                timeout=httpx.Timeout(self.settings.tmdb_timeout_seconds),
                headers={
                    "Authorization": f"Bearer {self.settings.tmdb_api_token}",
                    "Accept": "application/json",
                },
            )
        return self._client

    async def close(self) -> None:
        if self._owns_client and self._client is not None:
            await self._client.aclose()
            self._client = None

    async def _request(self, method: str, path: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        if not self.configured:
            raise DependencyUnavailableError(
                message="TMDB API token is not configured",
                code="TMDB_NOT_CONFIGURED",
            )

        client = await self._get_client()
        max_attempts = 3
        for attempt in range(1, max_attempts + 1):
            async with self._semaphore:
                try:
                    resp = await client.request(method, path, params=params)
                except (httpx.TimeoutException, httpx.NetworkError) as exc:
                    metrics.inc("provider_errors")
                    if attempt == max_attempts:
                        raise DependencyUnavailableError(
                            message="TMDB request timed out or failed",
                            code="TMDB_UNAVAILABLE",
                        ) from exc
                    await asyncio.sleep((0.25 * (2**attempt)) + random.uniform(0, 0.15))
                    continue

            if resp.status_code == 429:
                metrics.inc("provider_rate_limited")
                if attempt == max_attempts:
                    raise DependencyUnavailableError(
                        message="TMDB rate limit exceeded",
                        code="TMDB_RATE_LIMITED",
                    )
                retry_after = float(resp.headers.get("Retry-After", "1"))
                await asyncio.sleep(min(retry_after, 5.0) + random.uniform(0, 0.25))
                continue

            if resp.status_code >= 500:
                metrics.inc("provider_errors")
                if attempt == max_attempts:
                    raise DependencyUnavailableError(
                        message=f"TMDB server error ({resp.status_code})",
                        code="TMDB_SERVER_ERROR",
                    )
                await asyncio.sleep((0.25 * (2**attempt)) + random.uniform(0, 0.15))
                continue

            if resp.status_code >= 400:
                metrics.inc("provider_errors")
                raise DependencyUnavailableError(
                    message=f"TMDB returned status {resp.status_code}",
                    code="TMDB_CLIENT_ERROR",
                )

            return dict(resp.json())

        raise DependencyUnavailableError("TMDB request failed", code="TMDB_UNAVAILABLE")

    @staticmethod
    def _parse_date(val: str | None) -> date | None:
        if not val:
            return None
        try:
            return date.fromisoformat(val)
        except ValueError:
            return None

    @classmethod
    def normalize_movie(cls, raw: dict[str, Any]) -> NormalizedMovie:
        genre_ids = [int(g) for g in raw.get("genre_ids", [])]
        if not genre_ids and "genres" in raw:
            genre_ids = [int(g["id"]) for g in raw.get("genres", []) if "id" in g]

        keywords: list[str] = []
        kw_block = raw.get("keywords", {})
        if isinstance(kw_block, dict):
            keywords = [str(k["name"]) for k in kw_block.get("keywords", []) if "name" in k]

        cast_crew: dict[str, Any] = {}
        credits = raw.get("credits", {})
        if isinstance(credits, dict):
            cast = [c["name"] for c in credits.get("cast", [])[:8] if "name" in c]
            directors = [
                c["name"]
                for c in credits.get("crew", [])
                if c.get("job") == "Director" and "name" in c
            ]
            cast_crew = {"cast": cast, "directors": directors}

        return NormalizedMovie(
            tmdb_id=int(raw["id"]),
            title=str(raw.get("title") or raw.get("original_title") or "Untitled"),
            original_title=str(raw.get("original_title") or raw.get("title") or "Untitled"),
            overview=str(raw.get("overview") or ""),
            release_date=cls._parse_date(raw.get("release_date")),
            runtime=int(raw["runtime"]) if raw.get("runtime") else None,
            language=str(raw.get("original_language") or "en"),
            adult=bool(raw.get("adult", False)),
            vote_average=float(raw.get("vote_average") or 0.0),
            vote_count=int(raw.get("vote_count") or 0),
            popularity=float(raw.get("popularity") or 0.0),
            poster_path=raw.get("poster_path"),
            backdrop_path=raw.get("backdrop_path"),
            genre_ids=genre_ids,
            keywords=keywords,
            cast_crew=cast_crew,
        )

    async def fetch_genres(self) -> list[tuple[int, str]]:
        data = await self._request("GET", "/genre/movie/list")
        return [(int(g["id"]), str(g["name"])) for g in data.get("genres", [])]

    async def discover_popular(self, page: int = 1, include_adult: bool = False) -> list[NormalizedMovie]:
        data = await self._request(
            "GET",
            "/discover/movie",
            params={
                "sort_by": "popularity.desc",
                "include_adult": str(include_adult).lower(),
                "page": page,
            },
        )
        return [self.normalize_movie(item) for item in data.get("results", [])]

    async def fetch_movie_details(self, tmdb_id: int) -> NormalizedMovie:
        data = await self._request(
            "GET",
            f"/movie/{tmdb_id}",
            params={"append_to_response": "credits,keywords"},
        )
        return self.normalize_movie(data)

    async def fetch_watch_providers(self, tmdb_id: int, region: str) -> list[NormalizedProviderOffer]:
        data = await self._request("GET", f"/movie/{tmdb_id}/watch/providers")
        results = data.get("results", {})
        region_data = results.get(region.upper())
        if not isinstance(region_data, dict):
            return []

        source_link = validate_provider_url(region_data.get("link"))
        offers: list[NormalizedProviderOffer] = []
        for offer_type in ("flatrate", "rent", "buy", "free", "ads"):
            for entry in region_data.get(offer_type, []):
                offers.append(
                    NormalizedProviderOffer(
                        provider_id=int(entry["provider_id"]),
                        provider_name=str(entry["provider_name"]),
                        logo_path=entry.get("logo_path"),
                        offer_type=offer_type,
                        source_link=source_link,
                        attribution=JUSTWATCH_ATTRIBUTION,
                    )
                )
        return offers

    async def fetch_best_trailer(self, tmdb_id: int) -> NormalizedTrailer | None:
        data = await self._request("GET", f"/movie/{tmdb_id}/videos")
        raw_results = data.get("results", [])
        candidates: list[tuple[int, str, dict[str, Any]]] = []
        type_priority = {
            "Trailer": 4,
            "Teaser": 3,
            "Clip": 2,
            "Featurette": 1,
        }
        for item in raw_results:
            if not isinstance(item, dict):
                continue
            if str(item.get("site") or "").lower() != "youtube":
                continue
            key = str(item.get("key") or "").strip()
            if not YOUTUBE_KEY_RE.match(key):
                continue
            vtype = str(item.get("type") or "")
            official = bool(item.get("official", False))
            lang = str(item.get("iso_639_1") or "")
            score = (
                (type_priority.get(vtype, 0) * 10)
                + (5 if official else 0)
                + (2 if lang == "en" else 0)
            )
            published = str(item.get("published_at") or "")
            candidates.append((score, published, item))

        if not candidates:
            return None

        candidates.sort(key=lambda tup: (tup[0], tup[1]), reverse=True)
        best = candidates[0][2]
        key = str(best["key"]).strip()
        return NormalizedTrailer(
            video_key=key,
            name=str(best.get("name") or "Official Trailer"),
            site="YouTube",
            video_type=str(best.get("type") or "Trailer"),
            official=bool(best.get("official", False)),
            embed_url=f"https://www.youtube-nocookie.com/embed/{key}?autoplay=1&rel=0",
            watch_url=f"https://www.youtube.com/watch?v={key}",
        )
