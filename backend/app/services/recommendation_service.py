from __future__ import annotations

from collections import Counter
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.errors import ForbiddenError, NotFoundError
from app.core.metrics import Timer
from app.domain.enums import PrincipalKind
from app.ml.profiles import (
    PreferenceSignal,
    build_preference_vector,
    signal_weight_for_library,
    signal_weight_for_vote,
)
from app.ml.ranking import CandidateItem, rank_and_diversify_deck
from app.repositories.catalog_repo import CatalogRepository
from app.repositories.identity_repo import IdentityRepository
from app.repositories.library_repo import LibraryRepository
from app.schemas.movies import RecommendationItem, RecommendationsResponse
from app.schemas.rooms import LibraryItemOut, LibraryUpsertRequest, TasteSummaryResponse
from app.services.catalog_service import movie_to_summary


class LibraryAndRecommendationService:
    def __init__(self, session: AsyncSession, settings: Settings | None = None) -> None:
        self.session = session
        self.settings = settings or get_settings()
        self.identity_repo = IdentityRepository(session)
        self.catalog_repo = CatalogRepository(session)
        self.library_repo = LibraryRepository(session)

    async def _require_user(self, principal_id: UUID) -> None:
        p = await self.identity_repo.get_principal(principal_id)
        if p is None or p.kind != PrincipalKind.USER.value:
            raise ForbiddenError("Library and taste endpoints require an authenticated user", code="USER_REQUIRED")

    async def list_library(self, principal_id: UUID, status: str | None = None) -> list[LibraryItemOut]:
        await self._require_user(principal_id)
        items = await self.library_repo.list_items(principal_id, status=status)
        movies = await self.catalog_repo.get_movies_by_ids([i.movie_id for i in items])
        return [
            LibraryItemOut(
                movie_id=i.movie_id,
                title=movies[i.movie_id].title if i.movie_id in movies else "Unknown",
                status=i.status,
                rating=i.rating,
                notes=i.notes,
                watched_at=i.watched_at,
                updated_at=i.updated_at,
            )
            for i in items
        ]

    async def upsert_library_item(
        self,
        principal_id: UUID,
        movie_id: UUID,
        body: LibraryUpsertRequest,
    ) -> LibraryItemOut:
        await self._require_user(principal_id)
        movie = await self.catalog_repo.get_movie(movie_id)
        if movie is None:
            raise NotFoundError("Movie not found", code="MOVIE_NOT_FOUND")

        item = await self.library_repo.upsert_item(
            principal_id=principal_id,
            movie_id=movie_id,
            status=body.status.value,
            rating=body.rating,
            notes=body.notes,
            watched_at=body.watched_at,
        )
        await self._recompute_profile(principal_id)
        await self.session.commit()

        return LibraryItemOut(
            movie_id=item.movie_id,
            title=movie.title,
            status=item.status,
            rating=item.rating,
            notes=item.notes,
            watched_at=item.watched_at,
            updated_at=item.updated_at,
        )

    async def delete_library_item(self, principal_id: UUID, movie_id: UUID) -> None:
        await self._require_user(principal_id)
        deleted = await self.library_repo.delete_item(principal_id, movie_id)
        if not deleted:
            raise NotFoundError("Library item not found", code="LIBRARY_ITEM_NOT_FOUND")
        await self._recompute_profile(principal_id)
        await self.session.commit()

    async def _recompute_profile(self, principal_id: UUID) -> None:
        items = await self.library_repo.list_items(principal_id)
        votes = await self.library_repo.list_votes_for_principal(principal_id)
        all_movie_ids = list({i.movie_id for i in items} | {v.movie_id for v in votes})
        emb_map = await self.catalog_repo.get_embeddings_map(all_movie_ids, self.settings.embedding_version)

        signals: list[PreferenceSignal] = []
        for it in items:
            vec = emb_map.get(it.movie_id)
            if vec is None:
                continue
            w = signal_weight_for_library(it.status, it.rating)
            if w != 0.0:
                signals.append(PreferenceSignal(embedding=vec, weight=w, occurred_at=it.updated_at))

        for v in votes:
            vec = emb_map.get(v.movie_id)
            if vec is None:
                continue
            w = signal_weight_for_vote(v.decision)
            if w != 0.0:
                signals.append(PreferenceSignal(embedding=vec, weight=w, occurred_at=v.updated_at))

        vector = build_preference_vector(signals, dim=self.settings.embedding_dim, now=datetime.now(UTC))
        await self.library_repo.upsert_preference_profile(
            principal_id=principal_id,
            model_version=self.settings.embedding_version,
            vector=vector,
            interaction_count=len(signals),
        )

    async def get_taste_summary(self, principal_id: UUID) -> TasteSummaryResponse:
        await self._require_user(principal_id)
        items = await self.library_repo.list_items(principal_id)
        movies = await self.catalog_repo.get_movies_by_ids([i.movie_id for i in items])
        profile = await self.library_repo.get_preference_profile(
            principal_id, self.settings.embedding_version
        )

        genre_counts: Counter[str] = Counter()
        lang_counts: Counter[str] = Counter()
        ratings: list[float] = []
        watched_count = 0
        watchlist_count = 0

        for it in items:
            if it.status == "watched":
                watched_count += 1
            elif it.status == "watchlist":
                watchlist_count += 1
            if it.rating is not None:
                ratings.append(it.rating)
            m = movies.get(it.movie_id)
            if m is not None and (it.rating is None or it.rating >= 6.0):
                lang_counts[m.language] += 1
                for g in m.genres or []:
                    genre_counts[g.name] += 1

        avg_rating = round(sum(ratings) / len(ratings), 2) if ratings else None
        return TasteSummaryResponse(
            interaction_count=profile.interaction_count if profile else len(items),
            profile_ready=bool(profile and any(abs(x) > 1e-9 for x in profile.vector)),
            top_genres=[g for g, _ in genre_counts.most_common(5)],
            preferred_languages=[lang for lang, _ in lang_counts.most_common(3)],
            average_rating=avg_rating,
            watched_count=watched_count,
            watchlist_count=watchlist_count,
        )

    async def get_personalized_recommendations(
        self,
        principal_id: UUID | None,
        *,
        limit: int = 20,
    ) -> RecommendationsResponse:
        with Timer("recommendation_latency"):
            user_vec: list[float] | None = None
            excluded_ids: set[UUID] = set()
            if principal_id is not None:
                prof = await self.library_repo.get_preference_profile(
                    principal_id, self.settings.embedding_version
                )
                if prof is not None and any(abs(x) > 1e-9 for x in prof.vector):
                    user_vec = prof.vector
                items = await self.library_repo.list_items(principal_id)
                excluded_ids = {i.movie_id for i in items if i.status == "watched"}

            movies = await self.catalog_repo.list_all_movies(include_adult=False, limit=300)
            pool = [m for m in movies if m.id not in excluded_ids]
            emb_map = await self.catalog_repo.get_embeddings_map(
                [m.id for m in pool], self.settings.embedding_version
            )
            movie_by_id = {str(m.id): m for m in pool}

            candidates = [
                CandidateItem(
                    movie_id=str(m.id),
                    title=m.title,
                    embedding=emb_map.get(m.id),
                    vote_average=m.vote_average,
                    vote_count=m.vote_count,
                    popularity=m.popularity,
                    genres=[g.name for g in (m.genres or [])],
                    language=m.language,
                    runtime=m.runtime,
                    release_year=m.release_date.year if m.release_date else None,
                )
                for m in pool
            ]
            ranked = rank_and_diversify_deck(candidates, [user_vec], limit=max(1, min(limit, 50)))

            return RecommendationsResponse(
                profile_ready=user_vec is not None,
                items=[
                    RecommendationItem(
                        movie=movie_to_summary(movie_by_id[r.movie_id]),
                        score=r.score,
                        reasons=r.reasons,
                    )
                    for r in ranked
                    if r.movie_id in movie_by_id
                ],
            )
