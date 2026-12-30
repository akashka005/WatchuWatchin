from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.tables import OutboxEvent, Room, RoomInvite, RoomMember


class RoomRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def create_room(
        self,
        host_id: UUID,
        name: str,
        region: str,
        settings: dict[str, Any],
        expires_at: datetime,
    ) -> Room:
        room = Room(
            host_id=host_id,
            name=name,
            region=region.upper(),
            settings=settings,
            expires_at=expires_at,
        )
        self.session.add(room)
        await self.session.flush()
        return room

    async def get_room(self, room_id: UUID, *, for_update: bool = False) -> Room | None:
        stmt = select(Room).where(Room.id == room_id)
        if for_update and self.session.bind and self.session.bind.dialect.name == "postgresql":
            stmt = stmt.with_for_update()
        res = await self.session.execute(stmt)
        return res.scalar_one_or_none()

    async def add_member(
        self,
        room_id: UUID,
        principal_id: UUID,
        role: str,
        display_name: str,
    ) -> RoomMember:
        existing = await self.get_member(room_id, principal_id)
        if existing is not None:
            existing.left_at = None
            existing.role = role
            existing.display_name = display_name
            await self.session.flush()
            return existing
        member = RoomMember(
            room_id=room_id,
            principal_id=principal_id,
            role=role,
            display_name=display_name,
        )
        self.session.add(member)
        await self.session.flush()
        return member

    async def get_member(self, room_id: UUID, principal_id: UUID) -> RoomMember | None:
        res = await self.session.execute(
            select(RoomMember).where(
                RoomMember.room_id == room_id,
                RoomMember.principal_id == principal_id,
            )
        )
        return res.scalar_one_or_none()

    async def get_active_member(self, room_id: UUID, principal_id: UUID) -> RoomMember | None:
        res = await self.session.execute(
            select(RoomMember).where(
                RoomMember.room_id == room_id,
                RoomMember.principal_id == principal_id,
                RoomMember.left_at.is_(None),
            )
        )
        return res.scalar_one_or_none()

    async def list_active_members(self, room_id: UUID) -> list[RoomMember]:
        res = await self.session.execute(
            select(RoomMember)
            .where(RoomMember.room_id == room_id, RoomMember.left_at.is_(None))
            .order_by(RoomMember.joined_at.asc())
        )
        return list(res.scalars().all())

    async def list_rooms_for_principal(self, principal_id: UUID) -> list[Room]:
        res = await self.session.execute(
            select(Room)
            .join(RoomMember, RoomMember.room_id == Room.id)
            .where(
                RoomMember.principal_id == principal_id,
                RoomMember.left_at.is_(None),
            )
            .order_by(Room.created_at.desc())
        )
        return list(res.scalars().all())

    async def create_invite(
        self,
        room_id: UUID,
        token_hash: str,
        created_by: UUID,
        expires_at: datetime,
    ) -> RoomInvite:
        invite = RoomInvite(
            room_id=room_id,
            token_hash=token_hash,
            created_by=created_by,
            expires_at=expires_at,
        )
        self.session.add(invite)
        await self.session.flush()
        return invite

    async def get_invite_by_hash(self, token_hash: str) -> RoomInvite | None:
        res = await self.session.execute(
            select(RoomInvite).where(RoomInvite.token_hash == token_hash)
        )
        return res.scalar_one_or_none()

    async def get_last_sequence(self, room_id: UUID) -> int:
        res = await self.session.execute(
            select(func.coalesce(func.max(OutboxEvent.sequence), 0)).where(
                OutboxEvent.room_id == room_id
            )
        )
        return int(res.scalar_one())

    async def append_outbox_event(
        self,
        room_id: UUID,
        event_type: str,
        payload: dict[str, Any],
    ) -> OutboxEvent:
        next_seq = (await self.get_last_sequence(room_id)) + 1
        ev = OutboxEvent(
            room_id=room_id,
            sequence=next_seq,
            type=event_type,
            payload=payload,
            occurred_at=datetime.now(UTC),
        )
        self.session.add(ev)
        await self.session.flush()
        return ev

    async def list_events_since(self, room_id: UUID, last_seq: int, limit: int = 200) -> list[OutboxEvent]:
        res = await self.session.execute(
            select(OutboxEvent)
            .where(OutboxEvent.room_id == room_id, OutboxEvent.sequence > last_seq)
            .order_by(OutboxEvent.sequence.asc())
            .limit(limit)
        )
        return list(res.scalars().all())
