from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.tables import (
    IdempotencyKey,
    Match,
    Round,
    RoundCandidate,
    RoundMember,
    Selection,
    Vote,
)


class RoundRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_next_round_number(self, room_id: UUID) -> int:
        res = await self.session.execute(
            select(func.coalesce(func.max(Round.number), 0)).where(Round.room_id == room_id)
        )
        return int(res.scalar_one()) + 1

    async def create_round(
        self,
        *,
        room_id: UUID,
        number: int,
        status: str,
        consensus_rule: str,
        threshold: int,
        custom_proportion: float | None,
        settings_snapshot: dict[str, Any],
    ) -> Round:
        rnd = Round(
            room_id=room_id,
            number=number,
            status=status,
            consensus_rule=consensus_rule,
            threshold=threshold,
            custom_proportion=custom_proportion,
            settings_snapshot=settings_snapshot,
        )
        self.session.add(rnd)
        await self.session.flush()
        return rnd

    async def get_round(self, round_id: UUID, *, for_update: bool = False) -> Round | None:
        stmt = select(Round).where(Round.id == round_id)
        if for_update and self.session.bind and self.session.bind.dialect.name == "postgresql":
            stmt = stmt.with_for_update()
        res = await self.session.execute(stmt)
        return res.scalar_one_or_none()

    async def get_latest_round(self, room_id: UUID) -> Round | None:
        res = await self.session.execute(
            select(Round).where(Round.room_id == room_id).order_by(Round.number.desc()).limit(1)
        )
        return res.scalar_one_or_none()

    async def add_round_members(self, round_id: UUID, principal_ids: list[UUID]) -> None:
        for pid in principal_ids:
            self.session.add(RoundMember(round_id=round_id, principal_id=pid))
        await self.session.flush()

    async def is_round_member(self, round_id: UUID, principal_id: UUID) -> bool:
        res = await self.session.execute(
            select(RoundMember).where(
                RoundMember.round_id == round_id,
                RoundMember.principal_id == principal_id,
            )
        )
        return res.scalar_one_or_none() is not None

    async def count_round_members(self, round_id: UUID) -> int:
        res = await self.session.execute(
            select(func.count()).select_from(RoundMember).where(RoundMember.round_id == round_id)
        )
        return int(res.scalar_one())

    async def add_candidates(
        self,
        round_id: UUID,
        items: list[tuple[UUID, int, float, list[str]]],
    ) -> list[RoundCandidate]:
        created: list[RoundCandidate] = []
        for movie_id, position, score, reasons in items:
            rc = RoundCandidate(
                round_id=round_id,
                movie_id=movie_id,
                position=position,
                score=score,
                reasons=reasons,
            )
            self.session.add(rc)
            created.append(rc)
        await self.session.flush()
        return created

    async def is_candidate(self, round_id: UUID, movie_id: UUID) -> bool:
        res = await self.session.execute(
            select(RoundCandidate.id).where(
                RoundCandidate.round_id == round_id,
                RoundCandidate.movie_id == movie_id,
            )
        )
        return res.scalar_one_or_none() is not None

    async def list_candidates(
        self,
        round_id: UUID,
        *,
        cursor: int = 0,
        limit: int = 20,
    ) -> list[RoundCandidate]:
        res = await self.session.execute(
            select(RoundCandidate)
            .where(RoundCandidate.round_id == round_id, RoundCandidate.position >= cursor)
            .order_by(RoundCandidate.position.asc())
            .limit(limit)
        )
        return list(res.scalars().all())

    async def count_candidates(self, round_id: UUID) -> int:
        res = await self.session.execute(
            select(func.count()).select_from(RoundCandidate).where(RoundCandidate.round_id == round_id)
        )
        return int(res.scalar_one())

    async def get_vote(self, round_id: UUID, principal_id: UUID, movie_id: UUID) -> Vote | None:
        res = await self.session.execute(
            select(Vote).where(
                Vote.round_id == round_id,
                Vote.principal_id == principal_id,
                Vote.movie_id == movie_id,
            )
        )
        return res.scalar_one_or_none()

    async def upsert_vote(
        self,
        round_id: UUID,
        principal_id: UUID,
        movie_id: UUID,
        decision: str,
    ) -> Vote:
        vote = await self.get_vote(round_id, principal_id, movie_id)
        now = datetime.now(UTC)
        if vote is None:
            vote = Vote(
                round_id=round_id,
                principal_id=principal_id,
                movie_id=movie_id,
                decision=decision,
                revision=1,
                updated_at=now,
            )
            self.session.add(vote)
        else:
            vote.decision = decision
            vote.revision += 1
            vote.updated_at = now
        await self.session.flush()
        return vote

    async def list_votes_for_candidate(self, round_id: UUID, movie_id: UUID) -> list[Vote]:
        res = await self.session.execute(
            select(Vote).where(Vote.round_id == round_id, Vote.movie_id == movie_id)
        )
        return list(res.scalars().all())

    async def list_votes_for_principal_in_round(self, round_id: UUID, principal_id: UUID) -> list[Vote]:
        res = await self.session.execute(
            select(Vote).where(Vote.round_id == round_id, Vote.principal_id == principal_id)
        )
        return list(res.scalars().all())

    async def count_votes_in_round(self, round_id: UUID) -> int:
        res = await self.session.execute(
            select(func.count()).select_from(Vote).where(Vote.round_id == round_id)
        )
        return int(res.scalar_one())

    async def get_match(self, round_id: UUID, movie_id: UUID) -> Match | None:
        res = await self.session.execute(
            select(Match).where(Match.round_id == round_id, Match.movie_id == movie_id)
        )
        return res.scalar_one_or_none()

    async def list_active_matches(self, round_id: UUID) -> list[Match]:
        res = await self.session.execute(
            select(Match)
            .where(Match.round_id == round_id, Match.revoked_at.is_(None))
            .order_by(Match.vote_count.desc(), Match.created_at.asc())
        )
        return list(res.scalars().all())

    async def upsert_match(self, round_id: UUID, movie_id: UUID, vote_count: int) -> tuple[Match, bool]:
        existing = await self.get_match(round_id, movie_id)
        if existing is None:
            m = Match(round_id=round_id, movie_id=movie_id, vote_count=vote_count)
            self.session.add(m)
            await self.session.flush()
            return m, True
        was_revoked = existing.revoked_at is not None
        existing.vote_count = vote_count
        existing.revoked_at = None
        await self.session.flush()
        return existing, was_revoked

    async def revoke_match(self, round_id: UUID, movie_id: UUID) -> Match | None:
        existing = await self.get_match(round_id, movie_id)
        if existing is not None and existing.revoked_at is None:
            existing.revoked_at = datetime.now(UTC)
            await self.session.flush()
            return existing
        return None

    async def create_selection(self, round_id: UUID, movie_id: UUID, selected_by: UUID) -> Selection:
        sel = Selection(round_id=round_id, movie_id=movie_id, selected_by=selected_by)
        self.session.add(sel)
        await self.session.flush()
        return sel

    async def get_selection(self, round_id: UUID) -> Selection | None:
        res = await self.session.execute(select(Selection).where(Selection.round_id == round_id))
        return res.scalar_one_or_none()

    async def get_idempotency_key(
        self,
        principal_id: UUID,
        scope: str,
        key: str,
    ) -> IdempotencyKey | None:
        res = await self.session.execute(
            select(IdempotencyKey).where(
                IdempotencyKey.principal_id == principal_id,
                IdempotencyKey.scope == scope,
                IdempotencyKey.key == key,
            )
        )
        return res.scalar_one_or_none()

    async def save_idempotency_key(
        self,
        *,
        principal_id: UUID,
        scope: str,
        key: str,
        request_hash: str,
        status_code: int,
        response: dict[str, Any],
        expires_at: datetime,
    ) -> IdempotencyKey:
        record = IdempotencyKey(
            principal_id=principal_id,
            scope=scope,
            key=key,
            request_hash=request_hash,
            status_code=status_code,
            response=response,
            expires_at=expires_at,
        )
        self.session.add(record)
        await self.session.flush()
        return record
