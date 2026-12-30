from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.errors import ConflictError, ForbiddenError, NotFoundError, UnauthorizedError
from app.core.security import (
    create_access_token,
    generate_opaque_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.domain.enums import PrincipalKind
from app.repositories.identity_repo import IdentityRepository
from app.repositories.library_repo import LibraryRepository
from app.schemas.auth import MeResponse, TokenResponse, UpdateMeRequest


class AuthService:
    def __init__(self, session: AsyncSession, settings: Settings | None = None) -> None:
        self.session = session
        self.settings = settings or get_settings()
        self.repo = IdentityRepository(session)

    async def register(
        self,
        *,
        email: str,
        password: str,
        display_name: str,
        preferred_region: str = "US",
    ) -> TokenResponse:
        existing = await self.repo.get_user_by_email(email)
        if existing is not None:
            raise ConflictError("An account with this email already exists", code="EMAIL_EXISTS")

        principal = await self.repo.create_principal(PrincipalKind.USER.value)
        await self.repo.create_user(
            principal_id=principal.id,
            email=email,
            display_name=display_name,
            password_hash=hash_password(password),
            preferred_region=preferred_region,
        )
        tokens = await self._issue_session_tokens(principal.id, PrincipalKind.USER.value)
        await self.session.commit()
        return tokens

    async def login(self, *, email: str, password: str) -> TokenResponse:
        user = await self.repo.get_user_by_email(email)
        if user is None or not user.password_hash or not verify_password(password, user.password_hash):
            raise UnauthorizedError("Invalid email or password", code="INVALID_CREDENTIALS")

        principal = await self.repo.get_principal(user.principal_id)
        if principal is None or principal.deleted_at is not None:
            raise UnauthorizedError("Account is no longer active", code="ACCOUNT_DELETED")

        tokens = await self._issue_session_tokens(principal.id, principal.kind)
        await self.session.commit()
        return tokens

    async def refresh(self, *, raw_refresh_token: str) -> TokenResponse:
        token_hash = hash_token(raw_refresh_token)
        rs = await self.repo.get_refresh_session_by_hash(token_hash)
        now = datetime.now(UTC)
        if rs is None:
            raise UnauthorizedError("Invalid refresh token", code="INVALID_REFRESH_TOKEN")

        if rs.revoked_at is not None:
            await self.repo.revoke_all_refresh_sessions(rs.principal_id)
            await self.session.commit()
            raise UnauthorizedError("Refresh token has been revoked", code="REFRESH_TOKEN_REUSE")

        exp = rs.expires_at if rs.expires_at.tzinfo else rs.expires_at.replace(tzinfo=UTC)
        if exp <= now:
            raise UnauthorizedError("Refresh token expired", code="REFRESH_TOKEN_EXPIRED")

        principal = await self.repo.get_principal(rs.principal_id)
        if principal is None or principal.deleted_at is not None:
            raise UnauthorizedError("Account is no longer active", code="ACCOUNT_DELETED")

        rs.revoked_at = now
        tokens = await self._issue_session_tokens(principal.id, principal.kind)
        await self.session.commit()
        return tokens

    async def logout(self, *, raw_refresh_token: str | None, principal_id: UUID | None = None) -> None:
        if raw_refresh_token:
            rs = await self.repo.get_refresh_session_by_hash(hash_token(raw_refresh_token))
            if rs is not None and rs.revoked_at is None:
                rs.revoked_at = datetime.now(UTC)
        elif principal_id is not None:
            await self.repo.revoke_all_refresh_sessions(principal_id)
        await self.session.commit()

    async def get_me(self, principal_id: UUID) -> MeResponse:
        principal = await self.repo.get_principal(principal_id)
        if principal is None or principal.deleted_at is not None:
            raise NotFoundError("Account not found")
        if principal.kind != PrincipalKind.USER.value:
            raise ForbiddenError("Guest sessions cannot access account endpoints", code="GUEST_FORBIDDEN")

        user = await self.repo.get_user_by_principal_id(principal_id)
        if user is None:
            raise NotFoundError("User profile not found")

        return MeResponse(
            principal_id=principal.id,
            kind=principal.kind,
            email=user.email,
            display_name=user.display_name,
            preferred_region=user.preferred_region,
            seed_genres=list(user.seed_genres or []),
            seed_languages=list(user.seed_languages or []),
            created_at=user.created_at,
        )

    async def update_me(self, principal_id: UUID, body: UpdateMeRequest) -> MeResponse:
        principal = await self.repo.get_principal(principal_id)
        if principal is None or principal.deleted_at is not None:
            raise NotFoundError("Account not found")
        if principal.kind != PrincipalKind.USER.value:
            raise ForbiddenError("Guest sessions cannot modify account settings", code="GUEST_FORBIDDEN")

        user = await self.repo.get_user_by_principal_id(principal_id)
        if user is None:
            raise NotFoundError("User profile not found")

        if body.display_name is not None:
            user.display_name = body.display_name.strip()
        if body.preferred_region is not None:
            user.preferred_region = body.preferred_region.upper()
        if body.seed_genres is not None:
            user.seed_genres = list(body.seed_genres)
        if body.seed_languages is not None:
            user.seed_languages = [lang.lower() for lang in body.seed_languages]
        user.updated_at = datetime.now(UTC)

        await self.session.commit()
        return await self.get_me(principal_id)

    async def delete_me(self, principal_id: UUID) -> None:
        principal = await self.repo.get_principal(principal_id)
        if principal is None:
            raise NotFoundError("Account not found")
        if principal.kind != PrincipalKind.USER.value:
            raise ForbiddenError("Guest sessions cannot delete accounts", code="GUEST_FORBIDDEN")

        await self.repo.soft_delete_principal(principal_id)
        await self.session.commit()

    async def export_me(self, principal_id: UUID) -> dict[str, Any]:
        me = await self.get_me(principal_id)
        lib_repo = LibraryRepository(self.session)
        items = await lib_repo.list_items(principal_id)
        return {
            "profile": me.model_dump(mode="json"),
            "library": [
                {
                    "movie_id": str(it.movie_id),
                    "status": it.status,
                    "rating": it.rating,
                    "watched_at": it.watched_at.isoformat() if it.watched_at else None,
                    "updated_at": it.updated_at.isoformat(),
                }
                for it in items
            ],
            "exported_at": datetime.now(UTC).isoformat(),
        }

    async def _issue_session_tokens(self, principal_id: UUID, kind: str) -> TokenResponse:
        access_token, access_exp = create_access_token(
            principal_id=principal_id,
            kind=kind,
            settings=self.settings,
        )
        raw_refresh = generate_opaque_token(32)
        csrf_token = generate_opaque_token(24)
        refresh_exp = datetime.now(UTC) + timedelta(seconds=self.settings.refresh_token_ttl)
        await self.repo.create_refresh_session(
            principal_id=principal_id,
            token_hash=hash_token(raw_refresh),
            expires_at=refresh_exp,
        )
        return TokenResponse(
            access_token=access_token,
            expires_at=access_exp,
            refresh_token=raw_refresh,
            csrf_token=csrf_token,
            principal_id=principal_id,
            kind=kind,
        )
