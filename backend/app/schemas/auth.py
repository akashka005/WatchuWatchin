from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    display_name: str = Field(min_length=1, max_length=80)
    preferred_region: str = Field(default="US", min_length=2, max_length=8)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class RefreshRequest(BaseModel):
    refresh_token: str | None = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_at: datetime
    refresh_token: str | None = None
    csrf_token: str | None = None
    principal_id: UUID
    kind: str


class MeResponse(BaseModel):
    principal_id: UUID
    kind: str
    email: str | None = None
    display_name: str | None = None
    preferred_region: str = "US"
    seed_genres: list[int] = Field(default_factory=list)
    seed_languages: list[str] = Field(default_factory=list)
    created_at: datetime


class UpdateMeRequest(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=80)
    preferred_region: str | None = Field(default=None, min_length=2, max_length=8)
    seed_genres: list[int] | None = None
    seed_languages: list[str] | None = None
