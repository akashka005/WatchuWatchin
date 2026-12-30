from __future__ import annotations

import asyncio
import json
from uuid import UUID

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.core.config import get_settings
from app.core.db import db_manager
from app.core.logging import get_logger
from app.core.redis import redis_manager
from app.core.security import hash_token
from app.domain.enums import EventType
from app.realtime.events import build_event_envelope, outbox_to_envelope
from app.realtime.manager import realtime_manager
from app.repositories.room_repo import RoomRepository

logger = get_logger(__name__)
router = APIRouter(tags=["Realtime WebSockets"])


@router.websocket("/ws/v1/rooms/{room_id}")
async def room_websocket(websocket: WebSocket, room_id: UUID) -> None:
    settings = get_settings()
    origin = websocket.headers.get("origin")
    if origin and settings.cors_origins and origin not in settings.cors_origins:
        await websocket.close(code=1008, reason="Origin not allowed")
        return

    raw_ticket = websocket.query_params.get("ticket")
    if not raw_ticket:
        await websocket.close(code=4401, reason="Missing socket ticket")
        return

    ticket_payload = await redis_manager.getdel(f"ws_ticket:{hash_token(raw_ticket)}")
    if not ticket_payload or ":" not in ticket_payload:
        await websocket.close(code=4401, reason="Invalid or expired socket ticket")
        return

    ticket_room_str, principal_str = ticket_payload.split(":", 1)
    if ticket_room_str != str(room_id):
        await websocket.close(code=4403, reason="Ticket room mismatch")
        return

    principal_id = UUID(principal_str)
    async with db_manager.session_factory() as session:
        repo = RoomRepository(session)
        member = await repo.get_active_member(room_id, principal_id)
        if member is None:
            await websocket.close(code=4403, reason="Not an active room member")
            return

        last_seq_raw = websocket.query_params.get("last_seq")
        replay_events = []
        if last_seq_raw is not None and last_seq_raw.isdigit():
            replay_events = await repo.list_events_since(room_id, int(last_seq_raw), limit=200)

    await websocket.accept()
    conn = await realtime_manager.register(websocket, room_id, principal_id)
    for ev in replay_events:
        await websocket.send_text(json.dumps(outbox_to_envelope(ev), default=str))
    await realtime_manager.publish_envelope(
        room_id,
        build_event_envelope(
            event_type=EventType.PRESENCE_CHANGED.value,
            room_id=room_id,
            seq=None,
            payload={"principal_id": str(principal_id), "online": True},
        ),
    )

    async def writer_loop() -> None:
        while True:
            msg = await conn.send_queue.get()
            await websocket.send_text(msg)

    writer_task = asyncio.create_task(writer_loop())
    try:
        while True:
            raw_msg = await websocket.receive_text()
            if len(raw_msg) > 4096:
                await websocket.close(code=1009, reason="Message too large")
                break
            try:
                data = json.loads(raw_msg)
            except json.JSONDecodeError:
                await websocket.send_text(json.dumps({"type": "error", "code": "MALFORMED_JSON"}))
                continue

            msg_type = data.get("type") if isinstance(data, dict) else None
            if msg_type == "ping":
                await realtime_manager.presence.heartbeat(room_id, principal_id)
                await websocket.send_text(json.dumps({"type": "pong"}))
            else:
                await websocket.send_text(
                    json.dumps({"type": "error", "code": "UNSUPPORTED_CLIENT_MESSAGE"})
                )
    except WebSocketDisconnect:
        pass
    finally:
        writer_task.cancel()
        await realtime_manager.unregister(conn)
        await realtime_manager.publish_envelope(
            room_id,
            build_event_envelope(
                event_type=EventType.PRESENCE_CHANGED.value,
                room_id=room_id,
                seq=None,
                payload={"principal_id": str(principal_id), "online": False},
            ),
        )