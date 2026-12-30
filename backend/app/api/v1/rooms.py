from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import (
    AuthContext,
    enforce_guest_room_scope,
    get_app_settings,
    get_current_auth,
    get_db,
    get_optional_auth,
    get_redis,
    require_user_auth,
)
from app.core.config import Settings
from app.core.rate_limit import enforce_rate_limit
from app.core.redis import RedisManager
from app.schemas.rooms import (
    CreateRoomRequest,
    JoinRoomRequest,
    JoinRoomResponse,
    RoomInviteResponse,
    RoomSnapshotResponse,
    SocketTicketResponse,
    UpdateRoomRequest,
)
from app.services.room_service import RoomService

router = APIRouter(tags=["Rooms"])


@router.get("/rooms", response_model=list[RoomSnapshotResponse])
async def list_rooms(
    auth: AuthContext = Depends(get_current_auth),
    session: AsyncSession = Depends(get_db),
    redis: RedisManager = Depends(get_redis),
    settings: Settings = Depends(get_app_settings),
) -> list[RoomSnapshotResponse]:
    return await RoomService(session, redis=redis, settings=settings).list_rooms(
        auth.principal_id
    )


@router.post("/rooms", response_model=RoomSnapshotResponse, status_code=status.HTTP_201_CREATED)
async def create_room(
    body: CreateRoomRequest,
    auth: AuthContext = Depends(require_user_auth),
    session: AsyncSession = Depends(get_db),
    redis: RedisManager = Depends(get_redis),
    settings: Settings = Depends(get_app_settings),
) -> RoomSnapshotResponse:
    return await RoomService(session, redis=redis, settings=settings).create_room(
        auth.principal_id, body
    )


@router.post("/rooms/{room_id}/invites", response_model=RoomInviteResponse, status_code=status.HTTP_201_CREATED)
async def create_invite(
    room_id: UUID,
    auth: AuthContext = Depends(get_current_auth),
    session: AsyncSession = Depends(get_db),
    redis: RedisManager = Depends(get_redis),
    settings: Settings = Depends(get_app_settings),
) -> RoomInviteResponse:
    enforce_guest_room_scope(auth, room_id)
    await enforce_rate_limit(
        redis, "room_invites", str(auth.principal_id), limit=20, window_seconds=60, settings=settings
    )
    return await RoomService(session, redis=redis, settings=settings).create_invite(
        room_id, auth.principal_id
    )


@router.post("/rooms/join", response_model=JoinRoomResponse)
async def join_room(
    body: JoinRoomRequest,
    request: Request,
    auth: AuthContext | None = Depends(get_optional_auth),
    session: AsyncSession = Depends(get_db),
    redis: RedisManager = Depends(get_redis),
    settings: Settings = Depends(get_app_settings),
) -> JoinRoomResponse:
    client_ip = request.client.host if request.client else "unknown"
    await enforce_rate_limit(redis, "room_join", client_ip, limit=30, window_seconds=60, settings=settings)
    return await RoomService(session, redis=redis, settings=settings).join_via_invite(
        body,
        current_principal_id=auth.principal_id if auth else None,
    )


@router.get("/rooms/{room_id}", response_model=RoomSnapshotResponse)
async def get_room(
    room_id: UUID,
    auth: AuthContext = Depends(get_current_auth),
    session: AsyncSession = Depends(get_db),
    redis: RedisManager = Depends(get_redis),
    settings: Settings = Depends(get_app_settings),
) -> RoomSnapshotResponse:
    enforce_guest_room_scope(auth, room_id)
    return await RoomService(session, redis=redis, settings=settings).get_snapshot(
        room_id, auth.principal_id
    )


@router.patch("/rooms/{room_id}", response_model=RoomSnapshotResponse)
async def update_room(
    room_id: UUID,
    body: UpdateRoomRequest,
    auth: AuthContext = Depends(get_current_auth),
    session: AsyncSession = Depends(get_db),
    redis: RedisManager = Depends(get_redis),
    settings: Settings = Depends(get_app_settings),
) -> RoomSnapshotResponse:
    enforce_guest_room_scope(auth, room_id)
    return await RoomService(session, redis=redis, settings=settings).update_room_settings(
        room_id, auth.principal_id, body
    )


@router.post("/rooms/{room_id}/leave")
async def leave_room(
    room_id: UUID,
    auth: AuthContext = Depends(get_current_auth),
    session: AsyncSession = Depends(get_db),
    redis: RedisManager = Depends(get_redis),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, str]:
    enforce_guest_room_scope(auth, room_id)
    return await RoomService(session, redis=redis, settings=settings).leave_room(
        room_id, auth.principal_id
    )


@router.post("/rooms/{room_id}/close", response_model=RoomSnapshotResponse)
async def close_room(
    room_id: UUID,
    auth: AuthContext = Depends(get_current_auth),
    session: AsyncSession = Depends(get_db),
    redis: RedisManager = Depends(get_redis),
    settings: Settings = Depends(get_app_settings),
) -> RoomSnapshotResponse:
    enforce_guest_room_scope(auth, room_id)
    return await RoomService(session, redis=redis, settings=settings).close_room(
        room_id, auth.principal_id
    )


@router.post("/rooms/{room_id}/socket-ticket", response_model=SocketTicketResponse)
async def create_socket_ticket(
    room_id: UUID,
    auth: AuthContext = Depends(get_current_auth),
    session: AsyncSession = Depends(get_db),
    redis: RedisManager = Depends(get_redis),
    settings: Settings = Depends(get_app_settings),
) -> SocketTicketResponse:
    enforce_guest_room_scope(auth, room_id)
    return await RoomService(session, redis=redis, settings=settings).issue_socket_ticket(
        room_id, auth.principal_id
    )
