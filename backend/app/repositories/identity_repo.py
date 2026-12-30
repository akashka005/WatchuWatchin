from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.tables import Principal, RefreshSession, User


class IdentityRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def create_principal(
        self,
        kind: str,
        *,
        scoped_room_id: UUID | None = None,
        expires_at: datetime | None = None,
    ) -> Principal:
        principal = Principal(kind=kind, scoped_room_id=scoped_room_id, expires_at=expires_at)
        self.session.add(principal)
        await self.session.flush()
        return principal

    async def get_principal(self, principal_id: UUID) -> Principal | None:
        res = await self.session.execute(select(Principal).where(Principal.id == principal_id))
        return res.scalar_one_or_none()

    async def create_user(
        self,
        principal_id: UUID,
        email: str,
        display_name: str,
        password_hash: str | None,
        preferred_region: str = "US",
    ) -> User:
        user = User(
            principal_id=principal_id,
            email=email.lower().strip(),
            display_name=display_name.strip(),
            password_hash=password_hash,
            preferred_region=preferred_region.upper(),
        )
        self.session.add(user)
        await self.session.flush()
        return user

    async def get_user_by_email(self, email: str) -> User | None:
        res = await self.session.execute(select(User).where(User.email == email.lower().strip()))
        return res.scalar_one_or_none()

    async def get_user_by_principal_id(self, principal_id: UUID) -> User | None:
        res = await self.session.execute(select(User).where(User.principal_id == principal_id))
        return res.scalar_one_or_none()

    async def create_refresh_session(
        self,
        principal_id: UUID,
        token_hash: str,
        expires_at: datetime,
    ) -> RefreshSession:
        rs = RefreshSession(
            principal_id=principal_id,
            token_hash=token_hash,
            expires_at=expires_at,
        )
        self.session.add(rs)
        await self.session.flush()
        return rs

    async def get_refresh_session_by_hash(self, token_hash: str) -> RefreshSession | None:
        res = await self.session.execute(
            select(RefreshSession).where(RefreshSession.token_hash == token_hash)
        )
        return res.scalar_one_or_none()

    async def revoke_all_refresh_sessions(self, principal_id: UUID) -> None:
        await self.session.execute(
            update(RefreshSession)
            .where(RefreshSession.principal_id == principal_id, RefreshSession.revoked_at.is_(None))
            .values(revoked_at=datetime.now(UTC))
        )

    async def soft_delete_principal(self, principal_id: UUID) -> None:
        await self.session.execute(
            update(Principal)
            .where(Principal.id == principal_id)
            .values(deleted_at=datetime.now(UTC))
        )
        await self.revoke_all_refresh_sessions(principal_id)
