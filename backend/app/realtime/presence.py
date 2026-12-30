from __future__ import annotations

from uuid import UUID

from app.core.redis import RedisManager

PRESENCE_TTL_SECONDS = 45


class PresenceTracker:

    def __init__(self, redis: RedisManager) -> None:
        self.redis = redis

    @staticmethod
    def _key(room_id: UUID, principal_id: UUID) -> str:
        return f"presence:{room_id}:{principal_id}"

    async def mark_online(self, room_id: UUID, principal_id: UUID) -> None:
        await self.redis.set(self._key(room_id, principal_id), "1", ex=PRESENCE_TTL_SECONDS)

    async def heartbeat(self, room_id: UUID, principal_id: UUID) -> None:
        await self.mark_online(room_id, principal_id)

    async def mark_offline(self, room_id: UUID, principal_id: UUID) -> None:
        await self.redis.delete(self._key(room_id, principal_id))

    async def online_principals(self, room_id: UUID) -> set[str]:
        prefix = f"presence:{room_id}:"
        keys = await self.redis.scan_prefix(prefix)
        return {k.split(":")[-1] for k in keys}
