from __future__ import annotations

import asyncio
import contextlib
import json
from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from fastapi import WebSocket
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.core.metrics import metrics
from app.core.redis import RedisManager, redis_manager
from app.models.tables import OutboxEvent
from app.realtime.events import outbox_to_envelope
from app.realtime.presence import PresenceTracker

logger = get_logger(__name__)

MAX_CLIENT_QUEUE_SIZE = 128


@dataclass(eq=False)
class SocketConnection:
    websocket: WebSocket
    room_id: UUID
    principal_id: UUID
    send_queue: asyncio.Queue[str]


class RealtimeManager:
    def __init__(self, redis: RedisManager | None = None) -> None:
        self.redis = redis or redis_manager
        self.presence = PresenceTracker(self.redis)
        self._rooms: dict[UUID, set[SocketConnection]] = defaultdict(set)

    @staticmethod
    def _channel(room_id: UUID) -> str:
        return f"room:{room_id}:events"

    def active_connection_count(self) -> int:
        return sum(len(conns) for conns in self._rooms.values())

    async def register(self, websocket: WebSocket, room_id: UUID, principal_id: UUID) -> SocketConnection:
        conn = SocketConnection(
            websocket=websocket,
            room_id=room_id,
            principal_id=principal_id,
            send_queue=asyncio.Queue(maxsize=MAX_CLIENT_QUEUE_SIZE),
        )
        self._rooms[room_id].add(conn)
        metrics.set_gauge("socket_connections", float(self.active_connection_count()))
        await self.presence.mark_online(room_id, principal_id)
        return conn

    async def unregister(self, conn: SocketConnection) -> None:
        conns = self._rooms.get(conn.room_id)
        if conns is not None:
            conns.discard(conn)
            if not conns:
                self._rooms.pop(conn.room_id, None)
        metrics.set_gauge("socket_connections", float(self.active_connection_count()))
        await self.presence.mark_offline(conn.room_id, conn.principal_id)

    async def broadcast_local(self, room_id: UUID, envelope: dict[str, Any]) -> None:
        raw = json.dumps(envelope, default=str)
        conns = list(self._rooms.get(room_id, set()))
        for conn in conns:
            try:
                conn.send_queue.put_nowait(raw)
            except asyncio.QueueFull:
                logger.warning("Dropping slow WebSocket consumer for room=%s", room_id)
                with contextlib.suppress(Exception):
                    await conn.websocket.close(code=1008, reason="Slow consumer")
                await self.unregister(conn)

    async def publish_envelope(self, room_id: UUID, envelope: dict[str, Any]) -> None:
        await self.broadcast_local(room_id, envelope)
        raw = json.dumps(envelope, default=str)
        await self.redis.publish(self._channel(room_id), raw)

    async def publish_outbox_events(
        self,
        events: list[OutboxEvent],
        session: AsyncSession | None = None,
    ) -> None:
        if not events:
            return
        published_ids: list[UUID] = []
        for ev in events:
            env = outbox_to_envelope(ev)
            await self.publish_envelope(ev.room_id, env)
            published_ids.append(ev.id)

        if session is not None and published_ids:
            await session.execute(
                update(OutboxEvent)
                .where(OutboxEvent.id.in_(published_ids))
                .values(published_at=datetime.now(UTC))
            )
            await session.commit()


realtime_manager = RealtimeManager()
