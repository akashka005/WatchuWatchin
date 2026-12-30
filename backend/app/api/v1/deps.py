from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

from fastapi import Cookie, Depends, Header, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.db import db_manager
from app.core.errors import ForbiddenError, UnauthorizedError
from app.core.redis import RedisManager, redis_manager
from app.core.security import constant_time_compare, decode_access_token
from app.domain.enums import PrincipalKind
from app.repositories.identity_repo import IdentityRepository

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthContext:
    principal_id: UUID
    kind: str
    scoped_room_id: UUID | None = None


async def get_db() -> AsyncSession:  # type: ignore[misc]
    async for session in db_manager.get_session():
        yield session


def get_redis() -> RedisManager:
    return redis_manager


def get_app_settings() -> Settings:
    return get_settings()


async def get_optional_auth(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> AuthContext | None:
    if credentials is None:
        return None
    claims = decode_access_token(credentials.credentials, settings=settings)
    pid = UUID(claims["sub"])
    kind = str(claims["kind"])
    room_id = UUID(claims["room_id"]) if claims.get("room_id") else None

    repo = IdentityRepository(session)
    principal = await repo.get_principal(pid)
    if principal is None or principal.deleted_at is not None:
        raise UnauthorizedError("Account or session is no longer active", code="PRINCIPAL_INACTIVE")
    if principal.expires_at is not None:
        exp = (
            principal.expires_at
            if principal.expires_at.tzinfo
            else principal.expires_at.replace(tzinfo=UTC)
        )
        if exp <= datetime.now(UTC):
            raise UnauthorizedError("Guest session has expired", code="GUEST_EXPIRED")

    return AuthContext(
        principal_id=pid,
        kind=kind,
        scoped_room_id=room_id or principal.scoped_room_id,
    )


async def get_current_auth(
    auth: AuthContext | None = Depends(get_optional_auth),
) -> AuthContext:
    if auth is None:
        raise UnauthorizedError("Missing bearer access token")
    return auth


async def require_user_auth(
    auth: AuthContext = Depends(get_current_auth),
) -> AuthContext:
    if auth.kind != PrincipalKind.USER.value:
        raise ForbiddenError("Guest sessions cannot access this endpoint", code="GUEST_FORBIDDEN")
    return auth


def enforce_guest_room_scope(auth: AuthContext, room_id: UUID) -> None:
    if auth.kind == PrincipalKind.GUEST.value and auth.scoped_room_id != room_id:
        raise ForbiddenError("Guest session is scoped to another room", code="GUEST_SCOPE_VIOLATION")


def verify_csrf_if_cookie_used(
    request: Request,
    refresh_cookie: str | None = Cookie(default=None, alias="ww_refresh_token"),
    csrf_cookie: str | None = Cookie(default=None, alias="ww_csrf_token"),
    x_csrf_token: str | None = Header(default=None, alias="X-CSRF-Token"),
    settings: Settings = Depends(get_app_settings),
) -> None:
    if not settings.csrf_enabled:
        return
    if refresh_cookie is not None and (
        not csrf_cookie or not x_csrf_token or not constant_time_compare(csrf_cookie, x_csrf_token)
    ):
        raise ForbiddenError("Invalid or missing CSRF token", code="CSRF_INVALID")
    _ = request
