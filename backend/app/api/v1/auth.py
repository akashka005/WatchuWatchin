from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Cookie, Depends, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import (
    AuthContext,
    get_app_settings,
    get_db,
    get_optional_auth,
    get_redis,
    require_user_auth,
    verify_csrf_if_cookie_used,
)
from app.core.config import Settings
from app.core.errors import UnauthorizedError
from app.core.rate_limit import enforce_rate_limit
from app.core.redis import RedisManager
from app.schemas.auth import (
    LoginRequest,
    MeResponse,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    UpdateMeRequest,
)
from app.services.auth_service import AuthService

router = APIRouter(tags=["Identity & Auth"])


def _set_auth_cookies(response: Response, tokens: TokenResponse, settings: Settings) -> None:
    if tokens.refresh_token:
        response.set_cookie(
            key="ww_refresh_token",
            value=tokens.refresh_token,
            httponly=True,
            secure=settings.cookie_secure,
            samesite=settings.cookie_samesite,
            max_age=settings.refresh_token_ttl,
            path="/api/v1/auth",
        )
    if tokens.csrf_token:
        response.set_cookie(
            key="ww_csrf_token",
            value=tokens.csrf_token,
            httponly=False,
            secure=settings.cookie_secure,
            samesite=settings.cookie_samesite,
            max_age=settings.refresh_token_ttl,
            path="/",
        )


def _clear_auth_cookies(response: Response) -> None:
    response.delete_cookie("ww_refresh_token", path="/api/v1/auth")
    response.delete_cookie("ww_csrf_token", path="/")


@router.post("/auth/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(
    body: RegisterRequest,
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_db),
    redis: RedisManager = Depends(get_redis),
    settings: Settings = Depends(get_app_settings),
) -> TokenResponse:
    client_ip = request.client.host if request.client else "unknown"
    await enforce_rate_limit(redis, "auth_register", client_ip, limit=10, window_seconds=60, settings=settings)
    svc = AuthService(session, settings=settings)
    tokens = await svc.register(
        email=str(body.email),
        password=body.password,
        display_name=body.display_name,
        preferred_region=body.preferred_region,
    )
    _set_auth_cookies(response, tokens, settings)
    return tokens


@router.post("/auth/login", response_model=TokenResponse)
async def login(
    body: LoginRequest,
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_db),
    redis: RedisManager = Depends(get_redis),
    settings: Settings = Depends(get_app_settings),
) -> TokenResponse:
    client_ip = request.client.host if request.client else "unknown"
    await enforce_rate_limit(redis, "auth_login", f"{client_ip}:{body.email.lower()}", limit=15, window_seconds=60, settings=settings)
    svc = AuthService(session, settings=settings)
    tokens = await svc.login(email=str(body.email), password=body.password)
    _set_auth_cookies(response, tokens, settings)
    return tokens


@router.post("/auth/refresh", response_model=TokenResponse)
async def refresh_session(
    response: Response,
    body: RefreshRequest | None = None,
    refresh_cookie: str | None = Cookie(default=None, alias="ww_refresh_token"),
    _: None = Depends(verify_csrf_if_cookie_used),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> TokenResponse:
    raw_token = (body.refresh_token if body and body.refresh_token else None) or refresh_cookie
    if not raw_token:
        raise UnauthorizedError("Missing refresh token", code="MISSING_REFRESH_TOKEN")
    svc = AuthService(session, settings=settings)
    tokens = await svc.refresh(raw_refresh_token=raw_token)
    _set_auth_cookies(response, tokens, settings)
    return tokens


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    response: Response,
    body: RefreshRequest | None = None,
    refresh_cookie: str | None = Cookie(default=None, alias="ww_refresh_token"),
    _: None = Depends(verify_csrf_if_cookie_used),
    auth: AuthContext | None = Depends(get_optional_auth),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> Response:
    raw_token = (body.refresh_token if body and body.refresh_token else None) or refresh_cookie
    svc = AuthService(session, settings=settings)
    await svc.logout(
        raw_refresh_token=raw_token,
        principal_id=auth.principal_id if auth else None,
    )
    _clear_auth_cookies(response)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.get("/me", response_model=MeResponse)
async def get_me(
    auth: AuthContext = Depends(require_user_auth),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> MeResponse:
    return await AuthService(session, settings=settings).get_me(auth.principal_id)


@router.patch("/me", response_model=MeResponse)
async def update_me(
    body: UpdateMeRequest,
    auth: AuthContext = Depends(require_user_auth),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> MeResponse:
    return await AuthService(session, settings=settings).update_me(auth.principal_id, body)


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
async def delete_me(
    response: Response,
    auth: AuthContext = Depends(require_user_auth),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> Response:
    await AuthService(session, settings=settings).delete_me(auth.principal_id)
    _clear_auth_cookies(response)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.get("/me/export")
async def export_me(
    auth: AuthContext = Depends(require_user_auth),
    session: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> dict[str, Any]:
    return await AuthService(session, settings=settings).export_me(auth.principal_id)
