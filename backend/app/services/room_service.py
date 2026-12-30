from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.errors import ConflictError, ForbiddenError, NotFoundError, UnauthorizedError
from app.core.redis import RedisManager, redis_manager
from app.core.security import create_access_token, generate_opaque_token, hash_token
from app.domain.enums import EventType, PrincipalKind, RoomRole, RoomStatus
from app.domain.lifecycle import assert_host_role, assert_room_transition
from app.models.tables import Room
from app.realtime.manager import RealtimeManager, realtime_manager
from app.repositories.identity_repo import IdentityRepository
from app.repositories.room_repo import RoomRepository
from app.repositories.round_repo import RoundRepository
from app.schemas.rooms import (
    CreateRoomRequest,
    JoinRoomRequest,
    JoinRoomResponse,
    RoomInviteResponse,
    RoomMemberOut,
    RoomSnapshotResponse,
    RoundSummaryOut,
    SocketTicketResponse,
    UpdateRoomRequest,
)


class RoomService:
    def __init__(
        self,
        session: AsyncSession,
        *,
        redis: RedisManager | None = None,
        realtime: RealtimeManager | None = None,
        settings: Settings | None = None,
    ) -> None:
        self.session = session
        self.settings = settings or get_settings()
        self.redis = redis or redis_manager
        self.realtime = realtime or realtime_manager
        self.room_repo = RoomRepository(session)
        self.round_repo = RoundRepository(session)
        self.identity_repo = IdentityRepository(session)

    async def _require_active_room(self, room_id: UUID, *, for_update: bool = False) -> Room:
        room = await self.room_repo.get_room(room_id, for_update=for_update)
        if room is None:
            raise NotFoundError("Room not found", code="ROOM_NOT_FOUND")
        exp = room.expires_at if room.expires_at.tzinfo else room.expires_at.replace(tzinfo=UTC)
        if exp <= datetime.now(UTC) and room.status in {RoomStatus.LOBBY.value, RoomStatus.ACTIVE.value}:
            room.status = RoomStatus.EXPIRED.value
            await self.session.flush()
        return room

    async def create_room(self, host_principal_id: UUID, body: CreateRoomRequest) -> RoomSnapshotResponse:
        principal = await self.identity_repo.get_principal(host_principal_id)
        if principal is None or principal.kind != PrincipalKind.USER.value:
            raise ForbiddenError("Only authenticated users can create a room", code="USER_REQUIRED")
        user = await self.identity_repo.get_user_by_principal_id(host_principal_id)
        display_name = user.display_name if user else "Host"

        expires_at = datetime.now(UTC) + timedelta(seconds=self.settings.room_ttl)
        room = await self.room_repo.create_room(
            host_id=host_principal_id,
            name=body.name.strip(),
            region=body.region.upper(),
            settings=body.settings.model_dump(mode="json"),
            expires_at=expires_at,
        )
        await self.room_repo.add_member(
            room_id=room.id,
            principal_id=host_principal_id,
            role=RoomRole.HOST.value,
            display_name=display_name,
        )
        await self.session.commit()
        return await self.get_snapshot(room.id, host_principal_id)

    async def create_invite(self, room_id: UUID, principal_id: UUID) -> RoomInviteResponse:
        room = await self._require_active_room(room_id)
        if room.status in {RoomStatus.CLOSED.value, RoomStatus.EXPIRED.value}:
            raise ConflictError("Room is closed or expired", code="ROOM_CLOSED")

        member = await self.room_repo.get_active_member(room_id, principal_id)
        if member is None:
            raise ForbiddenError("Not a member of this room", code="ROOM_FORBIDDEN")
        assert_host_role(member.role)

        raw_token = generate_opaque_token(24)
        expires_at = datetime.now(UTC) + timedelta(seconds=self.settings.invite_ttl)
        invite = await self.room_repo.create_invite(
            room_id=room_id,
            token_hash=hash_token(raw_token),
            created_by=principal_id,
            expires_at=expires_at,
        )
        await self.session.commit()
        return RoomInviteResponse(
            invite_id=invite.id,
            room_id=room_id,
            invite_token=raw_token,
            expires_at=expires_at,
        )

    async def join_via_invite(
        self,
        body: JoinRoomRequest,
        *,
        current_principal_id: UUID | None = None,
    ) -> JoinRoomResponse:
        invite = await self.room_repo.get_invite_by_hash(hash_token(body.invite_token))
        now = datetime.now(UTC)
        if invite is None or invite.revoked_at is not None:
            raise NotFoundError("Invite token is invalid or revoked", code="INVALID_INVITE")
        exp = invite.expires_at if invite.expires_at.tzinfo else invite.expires_at.replace(tzinfo=UTC)
        if exp <= now:
            raise ConflictError("Invite token has expired", code="INVITE_EXPIRED")

        room = await self._require_active_room(invite.room_id, for_update=True)
        if room.status in {RoomStatus.CLOSED.value, RoomStatus.EXPIRED.value}:
            raise ConflictError("Room is closed or expired", code="ROOM_CLOSED")

        members = await self.room_repo.list_active_members(room.id)
        already_member = (
            any(m.principal_id == current_principal_id for m in members)
            if current_principal_id is not None
            else False
        )
        if not already_member and len(members) >= self.settings.room_max_members:
            raise ConflictError("Room has reached maximum capacity", code="ROOM_FULL")

        access_token: str | None = None
        token_exp: datetime | None = None

        if current_principal_id is not None:
            principal = await self.identity_repo.get_principal(current_principal_id)
            if principal is None or principal.deleted_at is not None:
                raise UnauthorizedError("Invalid account")
            if principal.kind == PrincipalKind.GUEST.value and principal.scoped_room_id != room.id:
                raise ForbiddenError("Guest sessions are scoped to a single room", code="GUEST_SCOPE_VIOLATION")
            user = await self.identity_repo.get_user_by_principal_id(current_principal_id)
            display_name = (body.display_name or (user.display_name if user else "Member")).strip()
            role = RoomRole.HOST.value if room.host_id == current_principal_id else RoomRole.MEMBER.value
            pid = current_principal_id
        else:
            guest_exp = now + timedelta(seconds=self.settings.guest_session_ttl)
            guest = await self.identity_repo.create_principal(
                PrincipalKind.GUEST.value,
                scoped_room_id=room.id,
                expires_at=guest_exp,
            )
            pid = guest.id
            role = RoomRole.GUEST.value
            display_name = (body.display_name or f"Guest-{str(pid)[:4]}").strip()
            access_token, token_exp = create_access_token(
                principal_id=pid,
                kind=PrincipalKind.GUEST.value,
                room_id=room.id,
                settings=self.settings,
                ttl_seconds=self.settings.guest_session_ttl,
            )

        await self.room_repo.add_member(
            room_id=room.id,
            principal_id=pid,
            role=role,
            display_name=display_name,
        )
        room.version += 1
        ev = await self.room_repo.append_outbox_event(
            room_id=room.id,
            event_type=EventType.ROOM_MEMBER_JOINED.value,
            payload={
                "principal_id": str(pid),
                "display_name": display_name,
                "role": role,
                "room_version": room.version,
            },
        )
        await self.session.commit()
        await self.realtime.publish_outbox_events([ev], self.session)

        return JoinRoomResponse(
            room_id=room.id,
            principal_id=pid,
            role=role,
            access_token=access_token,
            expires_at=token_exp,
        )

    async def list_rooms(self, principal_id: UUID) -> list[RoomSnapshotResponse]:
        rooms = await self.room_repo.list_rooms_for_principal(principal_id)
        snapshots: list[RoomSnapshotResponse] = []
        for room in rooms:
            snapshots.append(await self.get_snapshot(room.id, principal_id))
        return snapshots

    async def get_snapshot(self, room_id: UUID, principal_id: UUID) -> RoomSnapshotResponse:
        room = await self._require_active_room(room_id)
        member = await self.room_repo.get_active_member(room_id, principal_id)
        if member is None:
            raise ForbiddenError("Not authorized to view this room", code="ROOM_FORBIDDEN")

        members = await self.room_repo.list_active_members(room_id)
        online_ids = await self.realtime.presence.online_principals(room_id)
        last_seq = await self.room_repo.get_last_sequence(room_id)

        active_round_out: RoundSummaryOut | None = None
        latest_round = await self.round_repo.get_latest_round(room_id)
        if latest_round is not None:
            eligible_cnt = await self.round_repo.count_round_members(latest_round.id)
            cand_cnt = await self.round_repo.count_candidates(latest_round.id)
            matches = await self.round_repo.list_active_matches(latest_round.id)
            sel = await self.round_repo.get_selection(latest_round.id)
            active_round_out = RoundSummaryOut(
                id=latest_round.id,
                room_id=latest_round.room_id,
                number=latest_round.number,
                status=latest_round.status,
                consensus_rule=latest_round.consensus_rule,
                threshold=latest_round.threshold,
                eligible_count=eligible_cnt,
                candidate_count=cand_cnt,
                match_count=len(matches),
                version=latest_round.version,
                selected_movie_id=sel.movie_id if sel else None,
                created_at=latest_round.created_at,
            )

        return RoomSnapshotResponse(
            id=room.id,
            name=room.name,
            host_id=room.host_id,
            status=room.status,
            region=room.region,
            settings=dict(room.settings or {}),
            version=room.version,
            last_sequence=last_seq,
            expires_at=room.expires_at,
            members=[
                RoomMemberOut(
                    principal_id=m.principal_id,
                    role=m.role,
                    display_name=m.display_name,
                    joined_at=m.joined_at,
                    online=str(m.principal_id) in online_ids,
                )
                for m in members
            ],
            active_round=active_round_out,
        )

    async def update_room_settings(
        self,
        room_id: UUID,
        principal_id: UUID,
        body: UpdateRoomRequest,
    ) -> RoomSnapshotResponse:
        room = await self._require_active_room(room_id, for_update=True)
        member = await self.room_repo.get_active_member(room_id, principal_id)
        if member is None:
            raise ForbiddenError("Not authorized to access this room", code="ROOM_FORBIDDEN")
        assert_host_role(member.role)

        if room.status != RoomStatus.LOBBY.value:
            raise ConflictError("Room settings can only be changed while in LOBBY", code="ROOM_NOT_IN_LOBBY")

        if body.name is not None:
            room.name = body.name.strip()
        if body.region is not None:
            room.region = body.region.upper()
        if body.settings is not None:
            room.settings = body.settings.model_dump(mode="json")
        room.version += 1
        room.updated_at = datetime.now(UTC)

        ev = await self.room_repo.append_outbox_event(
            room_id=room.id,
            event_type=EventType.ROOM_SETTINGS_CHANGED.value,
            payload={
                "region": room.region,
                "settings": room.settings,
                "room_version": room.version,
            },
        )
        await self.session.commit()
        await self.realtime.publish_outbox_events([ev], self.session)
        return await self.get_snapshot(room_id, principal_id)

    async def leave_room(self, room_id: UUID, principal_id: UUID) -> dict[str, str]:
        room = await self._require_active_room(room_id, for_update=True)
        member = await self.room_repo.get_active_member(room_id, principal_id)
        if member is None:
            raise ForbiddenError("Not a member of this room", code="ROOM_FORBIDDEN")

        member.left_at = datetime.now(UTC)
        room.version += 1

        if member.role == RoomRole.HOST.value:
            remaining = [
                m for m in await self.room_repo.list_active_members(room_id) if m.principal_id != principal_id
            ]
            if remaining:
                new_host = next((m for m in remaining if m.role == RoomRole.MEMBER.value), remaining[0])
                new_host.role = RoomRole.HOST.value
                room.host_id = new_host.principal_id

        ev = await self.room_repo.append_outbox_event(
            room_id=room.id,
            event_type=EventType.ROOM_MEMBER_LEFT.value,
            payload={
                "principal_id": str(principal_id),
                "new_host_id": str(room.host_id),
                "room_version": room.version,
            },
        )
        await self.session.commit()
        await self.realtime.publish_outbox_events([ev], self.session)
        return {"status": "left", "room_id": str(room_id)}

    async def close_room(self, room_id: UUID, principal_id: UUID) -> RoomSnapshotResponse:
        room = await self._require_active_room(room_id, for_update=True)
        member = await self.room_repo.get_active_member(room_id, principal_id)
        if member is None:
            raise ForbiddenError("Not a member of this room", code="ROOM_FORBIDDEN")
        assert_host_role(member.role)

        assert_room_transition(room.status, RoomStatus.CLOSED)
        room.status = RoomStatus.CLOSED.value
        room.version += 1
        room.updated_at = datetime.now(UTC)

        ev = await self.room_repo.append_outbox_event(
            room_id=room.id,
            event_type=EventType.ROOM_CLOSED.value,
            payload={"closed_by": str(principal_id), "room_version": room.version},
        )
        await self.session.commit()
        await self.realtime.publish_outbox_events([ev], self.session)
        return await self.get_snapshot(room_id, principal_id)

    async def issue_socket_ticket(self, room_id: UUID, principal_id: UUID) -> SocketTicketResponse:
        room = await self._require_active_room(room_id)
        if room.status in {RoomStatus.CLOSED.value, RoomStatus.EXPIRED.value}:
            raise ConflictError("Room is closed or expired", code="ROOM_CLOSED")
        member = await self.room_repo.get_active_member(room_id, principal_id)
        if member is None:
            raise ForbiddenError("Not authorized for this room", code="ROOM_FORBIDDEN")

        raw_ticket = generate_opaque_token(24)
        ticket_hash = hash_token(raw_ticket)
        expires_at = datetime.now(UTC) + timedelta(seconds=self.settings.socket_ticket_ttl)
        await self.redis.set(
            f"ws_ticket:{ticket_hash}",
            f"{room_id}:{principal_id}",
            ex=self.settings.socket_ticket_ttl,
        )
        return SocketTicketResponse(
            ticket=raw_ticket,
            expires_at=expires_at,
            ws_path=f"/ws/v1/rooms/{room_id}",
        )
