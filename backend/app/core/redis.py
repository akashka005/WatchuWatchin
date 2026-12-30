from __future__ import annotations

import asyncio
import contextlib
import time
from collections import defaultdict

from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.config import Settings, get_settings
from app.core.logging import get_logger

logger = get_logger(__name__)


class InMemoryRedisFallback:

    def __init__(self) -> None:
        self._kv: dict[str, tuple[str, float | None]] = {}
        self._sets: dict[str, dict[str, float | None]] = defaultdict(dict)
        self._subscribers: dict[str, list[asyncio.Queue[str]]] = defaultdict(list)

    def _cleanup_key(self, key: str) -> None:
        item = self._kv.get(key)
        if item is not None and item[1] is not None and time.monotonic() > item[1]:
            self._kv.pop(key, None)

    async def get(self, key: str) -> str | None:
        self._cleanup_key(key)
        item = self._kv.get(key)
        return item[0] if item else None

    async def set(self, key: str, value: str, ex: int | None = None) -> bool:
        expiry = time.monotonic() + ex if ex is not None else None
        self._kv[key] = (value, expiry)
        return True

    async def getdel(self, key: str) -> str | None:
        self._cleanup_key(key)
        item = self._kv.pop(key, None)
        return item[0] if item else None

    async def delete(self, *keys: str) -> int:
        deleted = 0
        for key in keys:
            if key in self._kv:
                del self._kv[key]
                deleted += 1
        return deleted

    async def incr(self, key: str) -> int:
        self._cleanup_key(key)
        cur = self._kv.get(key)
        val = int(cur[0]) + 1 if cur else 1
        exp = cur[1] if cur else None
        self._kv[key] = (str(val), exp)
        return val

    async def expire(self, key: str, ex: int) -> bool:
        self._cleanup_key(key)
        if key in self._kv:
            self._kv[key] = (self._kv[key][0], time.monotonic() + ex)
            return True
        return False

    async def scan_prefix(self, prefix: str) -> list[str]:
        now = time.monotonic()
        results: list[str] = []
        for k, (_v, exp) in list(self._kv.items()):
            if exp is not None and now > exp:
                self._kv.pop(k, None)
                continue
            if k.startswith(prefix):
                results.append(k)
        return results

    async def publish(self, channel: str, message: str) -> int:
        queues = self._subscribers.get(channel, [])
        for q in queues:
            with contextlib.suppress(asyncio.QueueFull):
                q.put_nowait(message)
        return len(queues)

    def subscribe_queue(self, channel: str) -> asyncio.Queue[str]:
        q: asyncio.Queue[str] = asyncio.Queue(maxsize=256)
        self._subscribers[channel].append(q)
        return q

    def unsubscribe_queue(self, channel: str, q: asyncio.Queue[str]) -> None:
        if channel in self._subscribers and q in self._subscribers[channel]:
            self._subscribers[channel].remove(q)


class RedisManager:
    def __init__(self, settings: Settings | None = None, force_memory: bool = False) -> None:
        self.settings = settings or get_settings()
        self._client: Redis | None = None
        self._fallback = InMemoryRedisFallback()
        self._force_memory = force_memory
        self._redis_available = not force_memory

    async def connect(self) -> None:
        if self._force_memory:
            return
        try:
            self._client = Redis.from_url(
                self.settings.redis_url,
                decode_responses=True,
                socket_connect_timeout=2.0,
                socket_timeout=2.0,
            )
            await self._client.ping()
            self._redis_available = True
        except Exception as exc:
            logger.warning("Redis unavailable, falling back to in-memory ephemeral store: %s", exc)
            self._redis_available = False
            self._client = None

    async def close(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    async def ping(self) -> bool:
        if self._force_memory or self._client is None:
            return False
        try:
            return bool(await self._client.ping())
        except RedisError:
            self._redis_available = False
            return False

    @property
    def using_fallback(self) -> bool:
        return self._force_memory or self._client is None or not self._redis_available

    async def get(self, key: str) -> str | None:
        if not self.using_fallback and self._client is not None:
            try:
                return await self._client.get(key)
            except RedisError:
                self._redis_available = False
        return await self._fallback.get(key)

    async def set(self, key: str, value: str, ex: int | None = None) -> bool:
        if not self.using_fallback and self._client is not None:
            try:
                return bool(await self._client.set(key, value, ex=ex))
            except RedisError:
                self._redis_available = False
        return await self._fallback.set(key, value, ex=ex)

    async def getdel(self, key: str) -> str | None:
        if not self.using_fallback and self._client is not None:
            try:
                return await self._client.getdel(key)
            except RedisError:
                self._redis_available = False
        return await self._fallback.getdel(key)

    async def delete(self, *keys: str) -> int:
        if not self.using_fallback and self._client is not None:
            try:
                return int(await self._client.delete(*keys))
            except RedisError:
                self._redis_available = False
        return await self._fallback.delete(*keys)

    async def incr_with_ttl(self, key: str, ttl: int) -> int:
        if not self.using_fallback and self._client is not None:
            try:
                pipe = self._client.pipeline()
                pipe.incr(key)
                pipe.expire(key, ttl, nx=True)
                res = await pipe.execute()
                return int(res[0])
            except RedisError:
                self._redis_available = False
        count = await self._fallback.incr(key)
        if count == 1:
            await self._fallback.expire(key, ttl)
        return count

    async def scan_prefix(self, prefix: str) -> list[str]:
        if not self.using_fallback and self._client is not None:
            try:
                keys: list[str] = []
                async for k in self._client.scan_iter(match=f"{prefix}*"):
                    keys.append(str(k))
                return keys
            except RedisError:
                self._redis_available = False
        return await self._fallback.scan_prefix(prefix)

    async def publish(self, channel: str, message: str) -> int:
        if not self.using_fallback and self._client is not None:
            try:
                return int(await self._client.publish(channel, message))
            except RedisError:
                self._redis_available = False
        return await self._fallback.publish(channel, message)

    @property
    def raw_client(self) -> Redis | None:
        return None if self.using_fallback else self._client

    @property
    def fallback(self) -> InMemoryRedisFallback:
        return self._fallback


redis_manager = RedisManager()
