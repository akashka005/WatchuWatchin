from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.tables import LibraryItem, PreferenceProfile, Vote


class LibraryRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def upsert_item(
        self,
        *,
        principal_id: UUID,
        movie_id: UUID,
        status: str,
        rating: float | None,
        notes: str | None,
        watched_at: datetime | None,
    ) -> LibraryItem:
        res = await self.session.execute(
            select(LibraryItem).where(
                LibraryItem.principal_id == principal_id,
                LibraryItem.movie_id == movie_id,
            )
        )
        item = res.scalar_one_or_none()
        now = datetime.now(UTC)
        if item is None:
            item = LibraryItem(
                principal_id=principal_id,
                movie_id=movie_id,
                status=status,
                rating=rating,
                notes=notes,
                watched_at=watched_at or (now if status == "watched" else None),
                updated_at=now,
            )
            self.session.add(item)
        else:
            item.status = status
            item.rating = rating
            item.notes = notes
            if watched_at is not None:
                item.watched_at = watched_at
            elif status == "watched" and item.watched_at is None:
                item.watched_at = now
            item.updated_at = now
        await self.session.flush()
        return item

    async def delete_item(self, principal_id: UUID, movie_id: UUID) -> bool:
        res = await self.session.execute(
            delete(LibraryItem).where(
                LibraryItem.principal_id == principal_id,
                LibraryItem.movie_id == movie_id,
            )
        )
        return int(getattr(res, "rowcount", 0) or 0) > 0

    async def list_items(self, principal_id: UUID, status: str | None = None) -> list[LibraryItem]:
        stmt = select(LibraryItem).where(LibraryItem.principal_id == principal_id)
        if status:
            stmt = stmt.where(LibraryItem.status == status)
        stmt = stmt.order_by(LibraryItem.updated_at.desc())
        res = await self.session.execute(stmt)
        return list(res.scalars().all())

    async def list_votes_for_principal(self, principal_id: UUID, limit: int = 200) -> list[Vote]:
        res = await self.session.execute(
            select(Vote)
            .where(Vote.principal_id == principal_id)
            .order_by(Vote.updated_at.desc())
            .limit(limit)
        )
        return list(res.scalars().all())

    async def get_preference_profile(
        self,
        principal_id: UUID,
        model_version: str,
    ) -> PreferenceProfile | None:
        res = await self.session.execute(
            select(PreferenceProfile).where(
                PreferenceProfile.principal_id == principal_id,
                PreferenceProfile.model_version == model_version,
            )
        )
        return res.scalar_one_or_none()

    async def get_preference_profiles(
        self,
        principal_ids: list[UUID],
        model_version: str,
    ) -> dict[UUID, PreferenceProfile]:
        if not principal_ids:
            return {}
        res = await self.session.execute(
            select(PreferenceProfile).where(
                PreferenceProfile.principal_id.in_(principal_ids),
                PreferenceProfile.model_version == model_version,
            )
        )
        return {p.principal_id: p for p in res.scalars().all()}

    async def upsert_preference_profile(
        self,
        principal_id: UUID,
        model_version: str,
        vector: list[float],
        interaction_count: int,
    ) -> PreferenceProfile:
        prof = await self.get_preference_profile(principal_id, model_version)
        now = datetime.now(UTC)
        if prof is None:
            prof = PreferenceProfile(
                principal_id=principal_id,
                model_version=model_version,
                vector=vector,
                interaction_count=interaction_count,
                updated_at=now,
            )
            self.session.add(prof)
        else:
            prof.vector = vector
            prof.interaction_count = interaction_count
            prof.updated_at = now
        await self.session.flush()
        return prof
