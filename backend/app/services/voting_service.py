from __future__ import annotations

import asyncio
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.errors import ConflictError, ForbiddenError, NotFoundError, ValidationAppError
from app.core.metrics import Timer, metrics
from app.core.security import compute_request_hash
from app.domain.consensus import compute_threshold, count_positive_votes, is_candidate_matched
from app.domain.enums import ConsensusRule, EventType, RoomStatus, RoundStatus, VoteDecision
from app.domain.filters import HardFilterConstraints, passes_hard_filters
from app.domain.lifecycle import assert_host_role, assert_round_transition, assert_round_votable
from app.ml.ranking import CandidateItem, rank_and_diversify_deck
from app.realtime.manager import RealtimeManager, realtime_manager
from app.repositories.catalog_repo import CatalogRepository
from app.repositories.library_repo import LibraryRepository
from app.repositories.room_repo import RoomRepository
from app.repositories.round_repo import RoundRepository
from app.schemas.rooms import (
    CandidateOut,
    CandidatesResponse,
    MatchesResponse,
    MatchOut,
    RoundSummaryOut,
    SelectionResponse,
    StartRoundRequest,
    VoteRequest,
    VoteResponse,
)

_round_locks: dict[UUID, asyncio.Lock] = defaultdict(asyncio.Lock)


class VotingService:

    def __init__(
        self,
        session: AsyncSession,
        *,
        realtime: RealtimeManager | None = None,
        settings: Settings | None = None,
    ) -> None:
        self.session = session
        self.settings = settings or get_settings()
        self.realtime = realtime or realtime_manager
        self.room_repo = RoomRepository(session)
        self.round_repo = RoundRepository(session)
        self.catalog_repo = CatalogRepository(session)
        self.library_repo = LibraryRepository(session)

    async def start_round(
        self,
        room_id: UUID,
        host_principal_id: UUID,
        body: StartRoundRequest,
    ) -> RoundSummaryOut:
        room = await self.room_repo.get_room(room_id, for_update=True)
        if room is None:
            raise NotFoundError("Room not found", code="ROOM_NOT_FOUND")
        if room.status in {RoomStatus.CLOSED.value, RoomStatus.EXPIRED.value}:
            raise ConflictError("Room is closed or expired", code="ROOM_CLOSED")

        member = await self.room_repo.get_active_member(room_id, host_principal_id)
        if member is None:
            raise ForbiddenError("Not a member of this room", code="ROOM_FORBIDDEN")
        assert_host_role(member.role)

        latest = await self.round_repo.get_latest_round(room_id)
        if latest is not None and latest.status in {RoundStatus.VOTING.value, RoundStatus.MATCHED.value}:
            raise ConflictError(
                "An active round is already in progress. Finalize or cancel it first.",
                code="ROUND_ALREADY_ACTIVE",
            )

        members = await self.room_repo.list_active_members(room_id)
        if len(members) < self.settings.room_min_members:
            raise ConflictError(
                f"At least {self.settings.room_min_members} active members are required to start a round",
                code="INSUFFICIENT_MEMBERS",
            )

        room_cfg: dict[str, Any] = dict(room.settings or {})
        rule = body.consensus_rule or ConsensusRule(room_cfg.get("consensus_rule", ConsensusRule.UNANIMOUS.value))
        custom_p = body.custom_proportion if body.custom_proportion is not None else room_cfg.get("custom_proportion")
        deck_size = body.deck_size or int(room_cfg.get("deck_size", self.settings.deck_default_size))
        deck_size = max(self.settings.deck_min_size, min(deck_size, self.settings.deck_max_size))

        try:
            threshold = compute_threshold(len(members), rule, custom_p)
        except ValueError as exc:
            raise ValidationAppError(str(exc), code="INVALID_CONSENSUS_RULE") from exc

        with Timer("recommendation_latency"):
            ranked_candidates = await self._build_ranked_candidates(
                region=room.region,
                settings_dict=room_cfg,
                member_ids=[m.principal_id for m in members],
                limit=deck_size,
            )

        if not ranked_candidates:
            raise ConflictError(
                "No movies matched the current room filters. Relax filters and try again.",
                code="EMPTY_CANDIDATE_POOL",
            )

        round_num = await self.round_repo.get_next_round_number(room_id)
        rnd = await self.round_repo.create_round(
            room_id=room_id,
            number=round_num,
            status=RoundStatus.VOTING.value,
            consensus_rule=rule.value,
            threshold=threshold,
            custom_proportion=custom_p,
            settings_snapshot=room_cfg,
        )
        await self.round_repo.add_round_members(rnd.id, [m.principal_id for m in members])
        await self.round_repo.add_candidates(
            rnd.id,
            [
                (UUID(rc.movie_id), idx, rc.score, rc.reasons)
                for idx, rc in enumerate(ranked_candidates)
            ],
        )

        room.status = RoomStatus.ACTIVE.value
        room.version += 1
        ev = await self.room_repo.append_outbox_event(
            room_id=room.id,
            event_type=EventType.ROUND_STARTED.value,
            payload={
                "round_id": str(rnd.id),
                "round_number": rnd.number,
                "consensus_rule": rnd.consensus_rule,
                "threshold": rnd.threshold,
                "eligible_count": len(members),
                "candidate_count": len(ranked_candidates),
                "room_version": room.version,
            },
        )
        await self.session.commit()
        await self.realtime.publish_outbox_events([ev], self.session)

        return RoundSummaryOut(
            id=rnd.id,
            room_id=rnd.room_id,
            number=rnd.number,
            status=rnd.status,
            consensus_rule=rnd.consensus_rule,
            threshold=rnd.threshold,
            eligible_count=len(members),
            candidate_count=len(ranked_candidates),
            match_count=0,
            version=rnd.version,
            created_at=rnd.created_at,
        )

    async def _build_ranked_candidates(
        self,
        *,
        region: str,
        settings_dict: dict[str, Any],
        member_ids: list[UUID],
        limit: int,
    ) -> list[Any]:
        constraints = HardFilterConstraints(
            include_adult=bool(settings_dict.get("include_adult", False)),
            languages=frozenset(settings_dict.get("languages") or []),
            include_genre_ids=frozenset(int(x) for x in (settings_dict.get("include_genre_ids") or [])),
            exclude_genre_ids=frozenset(int(x) for x in (settings_dict.get("exclude_genre_ids") or [])),
            min_runtime=settings_dict.get("min_runtime"),
            max_runtime=settings_dict.get("max_runtime"),
            min_year=settings_dict.get("min_year"),
            max_year=settings_dict.get("max_year"),
            required_provider_ids=frozenset(int(x) for x in (settings_dict.get("required_provider_ids") or [])),
            exclude_movie_ids=frozenset(str(x) for x in (settings_dict.get("exclude_movie_ids") or [])),
        )

        movies = await self.catalog_repo.list_all_movies(include_adult=constraints.include_adult, limit=500)
        movie_ids = [m.id for m in movies]
        provider_map = (
            await self.catalog_repo.get_provider_ids_by_movie(movie_ids, region)
            if constraints.required_provider_ids
            else {}
        )

        filtered = [
            m
            for m in movies
            if passes_hard_filters(
                movie_id=str(m.id),
                adult=m.adult,
                language=m.language,
                runtime=m.runtime,
                release_date=m.release_date,
                genre_ids={g.provider_id for g in (m.genres or [])},
                provider_ids=provider_map.get(m.id, set()),
                constraints=constraints,
            )
        ]

        if not filtered:
            return []

        emb_map = await self.catalog_repo.get_embeddings_map(
            [m.id for m in filtered], self.settings.embedding_version
        )
        profiles = await self.library_repo.get_preference_profiles(
            member_ids, self.settings.embedding_version
        )
        user_vectors = [profiles[mid].vector if mid in profiles else None for mid in member_ids]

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
            for m in filtered
        ]
        return rank_and_diversify_deck(candidates, user_vectors, limit=limit)

    async def get_candidates(
        self,
        round_id: UUID,
        principal_id: UUID,
        *,
        cursor: int = 0,
        limit: int = 20,
    ) -> CandidatesResponse:
        rnd = await self.round_repo.get_round(round_id)
        if rnd is None:
            raise NotFoundError("Round not found", code="ROUND_NOT_FOUND")
        member = await self.room_repo.get_active_member(rnd.room_id, principal_id)
        if member is None:
            raise ForbiddenError("Not authorized for this room", code="ROOM_FORBIDDEN")

        page_size = max(1, min(limit, 100))
        rows = await self.round_repo.list_candidates(round_id, cursor=cursor, limit=page_size + 1)
        has_more = len(rows) > page_size
        page_rows = rows[:page_size]
        movies_map = await self.catalog_repo.get_movies_by_ids([r.movie_id for r in page_rows])

        items: list[CandidateOut] = []
        for rc in page_rows:
            m = movies_map.get(rc.movie_id)
            if m is None:
                continue
            items.append(
                CandidateOut(
                    movie_id=m.id,
                    position=rc.position,
                    score=rc.score,
                    reasons=list(rc.reasons or []),
                    title=m.title,
                    overview=m.overview,
                    runtime=m.runtime,
                    language=m.language,
                    vote_average=m.vote_average,
                    poster_path=m.poster_path,
                    genres=[g.name for g in (m.genres or [])],
                )
            )

        my_vote_rows = await self.round_repo.list_votes_for_principal_in_round(round_id, principal_id)
        my_votes = {str(v.movie_id): v.decision for v in my_vote_rows}

        next_cursor = page_rows[-1].position + 1 if has_more and page_rows else None
        return CandidatesResponse(
            round_id=round_id,
            status=rnd.status,
            items=items,
            my_votes=my_votes,
            next_cursor=next_cursor,
        )

    async def submit_vote(
        self,
        *,
        round_id: UUID,
        movie_id: UUID,
        principal_id: UUID,
        body: VoteRequest,
        idempotency_key: str | None = None,
    ) -> VoteResponse:
        with Timer("vote_commit_latency"):
            async with _round_locks[round_id]:
                return await self._submit_vote_locked(
                    round_id=round_id,
                    movie_id=movie_id,
                    principal_id=principal_id,
                    body=body,
                    idempotency_key=idempotency_key,
                )

    async def _submit_vote_locked(
        self,
        *,
        round_id: UUID,
        movie_id: UUID,
        principal_id: UUID,
        body: VoteRequest,
        idempotency_key: str | None = None,
    ) -> VoteResponse:
        rnd = await self.round_repo.get_round(round_id, for_update=True)
        if rnd is None:
            raise NotFoundError("Round not found", code="ROUND_NOT_FOUND")

        assert_round_votable(rnd.status)

        if not await self.round_repo.is_round_member(round_id, principal_id):
            raise ForbiddenError(
                "You are not in the frozen voter roster for this round",
                code="NOT_ELIGIBLE_VOTER",
            )

        if not await self.round_repo.is_candidate(round_id, movie_id):
            raise NotFoundError("Movie is not in this round's candidate deck", code="CANDIDATE_NOT_FOUND")

        scope = f"vote:{round_id}:{movie_id}"
        req_hash = compute_request_hash({"decision": body.decision.value})
        if idempotency_key:
            existing_idem = await self.round_repo.get_idempotency_key(principal_id, scope, idempotency_key)
            if existing_idem is not None:
                if existing_idem.request_hash != req_hash:
                    metrics.inc("vote_conflicts")
                    raise ConflictError(
                        "Idempotency-Key already used with a different vote payload",
                        code="IDEMPOTENCY_CONFLICT",
                    )
                return VoteResponse.model_validate(existing_idem.response)

        existing_vote = await self.round_repo.get_vote(round_id, principal_id, movie_id)
        if existing_vote is not None and not self.settings.allow_vote_undo:
            if existing_vote.decision == body.decision.value:
                votes = await self.round_repo.list_votes_for_candidate(round_id, movie_id)
                pos_count = count_positive_votes(v.decision for v in votes)
                room = await self.room_repo.get_room(rnd.room_id)
                return VoteResponse(
                    decision=VoteDecision(existing_vote.decision),
                    revision=existing_vote.revision,
                    matched=is_candidate_matched(pos_count, rnd.threshold),
                    positive_votes=pos_count,
                    threshold=rnd.threshold,
                    room_version=room.version if room else 1,
                )
            metrics.inc("vote_conflicts")
            raise ConflictError("Votes cannot be changed once submitted", code="VOTE_IMMUTABLE")

        vote = await self.round_repo.upsert_vote(
            round_id=round_id,
            principal_id=principal_id,
            movie_id=movie_id,
            decision=body.decision.value,
        )

        votes = await self.round_repo.list_votes_for_candidate(round_id, movie_id)
        pos_count = count_positive_votes(v.decision for v in votes)
        matched_now = is_candidate_matched(pos_count, rnd.threshold)

        room = await self.room_repo.get_room(rnd.room_id, for_update=True)
        assert room is not None
        room.version += 1
        rnd.version += 1

        outbox_events = []
        total_votes = await self.round_repo.count_votes_in_round(round_id)
        eligible_count = await self.round_repo.count_round_members(round_id)
        outbox_events.append(
            await self.room_repo.append_outbox_event(
                room_id=room.id,
                event_type=EventType.VOTE_PROGRESS.value,
                payload={
                    "round_id": str(round_id),
                    "total_votes_cast": total_votes,
                    "eligible_count": eligible_count,
                    "room_version": room.version,
                },
            )
        )

        match_revoked = False
        if matched_now:
            match_obj, newly_matched = await self.round_repo.upsert_match(round_id, movie_id, pos_count)
            if rnd.status == RoundStatus.VOTING.value:
                rnd.status = RoundStatus.MATCHED.value
            if newly_matched:
                outbox_events.append(
                    await self.room_repo.append_outbox_event(
                        room_id=room.id,
                        event_type=EventType.MATCH_CREATED.value,
                        payload={
                            "round_id": str(round_id),
                            "match_id": str(match_obj.id),
                            "movie_id": str(movie_id),
                            "vote_count": pos_count,
                            "threshold": rnd.threshold,
                            "room_version": room.version,
                        },
                    )
                )
        else:
            revoked = await self.round_repo.revoke_match(round_id, movie_id)
            if revoked is not None:
                match_revoked = True
                remaining_matches = await self.round_repo.list_active_matches(round_id)
                if not remaining_matches and rnd.status == RoundStatus.MATCHED.value:
                    rnd.status = RoundStatus.VOTING.value
                outbox_events.append(
                    await self.room_repo.append_outbox_event(
                        room_id=room.id,
                        event_type=EventType.MATCH_REVOKED.value,
                        payload={
                            "round_id": str(round_id),
                            "movie_id": str(movie_id),
                            "vote_count": pos_count,
                            "threshold": rnd.threshold,
                            "room_version": room.version,
                        },
                    )
                )

        response = VoteResponse(
            decision=VoteDecision(vote.decision),
            revision=vote.revision,
            matched=matched_now,
            match_revoked=match_revoked,
            positive_votes=pos_count,
            threshold=rnd.threshold,
            room_version=room.version,
        )

        if idempotency_key:
            await self.round_repo.save_idempotency_key(
                principal_id=principal_id,
                scope=scope,
                key=idempotency_key,
                request_hash=req_hash,
                status_code=200,
                response=response.model_dump(mode="json"),
                expires_at=datetime.now(UTC) + timedelta(seconds=self.settings.idempotency_ttl_seconds),
            )

        await self.session.commit()
        await self.realtime.publish_outbox_events(outbox_events, self.session)
        return response

    async def get_matches(self, round_id: UUID, principal_id: UUID) -> MatchesResponse:
        rnd = await self.round_repo.get_round(round_id)
        if rnd is None:
            raise NotFoundError("Round not found", code="ROUND_NOT_FOUND")
        member = await self.room_repo.get_active_member(rnd.room_id, principal_id)
        if member is None:
            raise ForbiddenError("Not authorized for this room", code="ROOM_FORBIDDEN")

        matches = await self.round_repo.list_active_matches(round_id)
        movies = await self.catalog_repo.get_movies_by_ids([m.movie_id for m in matches])
        return MatchesResponse(
            round_id=round_id,
            status=rnd.status,
            threshold=rnd.threshold,
            matches=[
                MatchOut(
                    id=m.id,
                    round_id=m.round_id,
                    movie_id=m.movie_id,
                    title=movies[m.movie_id].title if m.movie_id in movies else "Unknown",
                    vote_count=m.vote_count,
                    created_at=m.created_at,
                )
                for m in matches
            ],
        )

    async def finalize_selection(
        self,
        round_id: UUID,
        movie_id: UUID,
        host_principal_id: UUID,
    ) -> SelectionResponse:
        rnd = await self.round_repo.get_round(round_id, for_update=True)
        if rnd is None:
            raise NotFoundError("Round not found", code="ROUND_NOT_FOUND")

        member = await self.room_repo.get_active_member(rnd.room_id, host_principal_id)
        if member is None:
            raise ForbiddenError("Not authorized for this room", code="ROOM_FORBIDDEN")
        assert_host_role(member.role)

        assert_round_transition(rnd.status, RoundStatus.FINALIZED)

        match = await self.round_repo.get_match(round_id, movie_id)
        if match is None or match.revoked_at is not None:
            raise ConflictError(
                "Final selection must reference a currently eligible match",
                code="NOT_AN_ELIGIBLE_MATCH",
            )

        sel = await self.round_repo.create_selection(round_id, movie_id, host_principal_id)
        rnd.status = RoundStatus.FINALIZED.value
        rnd.version += 1

        room = await self.room_repo.get_room(rnd.room_id, for_update=True)
        assert room is not None
        room.status = RoomStatus.LOBBY.value
        room.version += 1

        ev = await self.room_repo.append_outbox_event(
            room_id=room.id,
            event_type=EventType.ROUND_FINALIZED.value,
            payload={
                "round_id": str(round_id),
                "movie_id": str(movie_id),
                "selected_by": str(host_principal_id),
                "room_version": room.version,
            },
        )
        await self.session.commit()
        await self.realtime.publish_outbox_events([ev], self.session)

        return SelectionResponse(
            round_id=round_id,
            movie_id=movie_id,
            selected_by=host_principal_id,
            selected_at=sel.selected_at,
            room_version=room.version,
        )

    async def cancel_round(self, round_id: UUID, host_principal_id: UUID) -> RoundSummaryOut:
        rnd = await self.round_repo.get_round(round_id, for_update=True)
        if rnd is None:
            raise NotFoundError("Round not found", code="ROUND_NOT_FOUND")

        member = await self.room_repo.get_active_member(rnd.room_id, host_principal_id)
        if member is None:
            raise ForbiddenError("Not authorized for this room", code="ROOM_FORBIDDEN")
        assert_host_role(member.role)

        assert_round_transition(rnd.status, RoundStatus.CANCELLED)
        rnd.status = RoundStatus.CANCELLED.value
        rnd.version += 1

        room = await self.room_repo.get_room(rnd.room_id, for_update=True)
        assert room is not None
        room.status = RoomStatus.LOBBY.value
        room.version += 1

        ev = await self.room_repo.append_outbox_event(
            room_id=room.id,
            event_type=EventType.ROUND_CANCELLED.value,
            payload={
                "round_id": str(round_id),
                "cancelled_by": str(host_principal_id),
                "room_version": room.version,
            },
        )
        await self.session.commit()
        await self.realtime.publish_outbox_events([ev], self.session)

        return RoundSummaryOut(
            id=rnd.id,
            room_id=rnd.room_id,
            number=rnd.number,
            status=rnd.status,
            consensus_rule=rnd.consensus_rule,
            threshold=rnd.threshold,
            eligible_count=await self.round_repo.count_round_members(rnd.id),
            candidate_count=await self.round_repo.count_candidates(rnd.id),
            match_count=len(await self.round_repo.list_active_matches(rnd.id)),
            version=rnd.version,
            created_at=rnd.created_at,
        )
