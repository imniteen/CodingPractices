"""Pydantic schemas for the auth endpoints."""
from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

# 8 is a floor, not a recommendation. Length beats composition rules, so there
# is deliberately no "must contain a symbol" check here — those push users
# toward Password1! and buy nothing. Screen against a breached-password list
# instead if you want real gains.
MIN_PASSWORD_LENGTH = 8
# An upper bound so a multi-megabyte body cannot turn one request into a CPU
# sink. bcrypt_sha256 has no 72-byte limit, so this is purely a DoS guard.
MAX_PASSWORD_LENGTH = 128


# ============================================================================
# Requests
# ============================================================================

class SignUpRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=MIN_PASSWORD_LENGTH, max_length=MAX_PASSWORD_LENGTH)
    full_name: str = Field(..., min_length=1, max_length=100)

    @field_validator("full_name")
    @classmethod
    def _strip_name(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("full_name cannot be blank")
        return stripped


class SignInRequest(BaseModel):
    email: EmailStr
    # No length bounds on sign-in: an existing password must stay usable even if
    # the policy tightened after it was set.
    password: str


# ============================================================================
# Responses
# ============================================================================

class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    full_name: Optional[str] = None
    avatar_url: Optional[str] = None
    email_verified: bool
    created_at: datetime


class TokenResponse(BaseModel):
    """Access token only — the refresh token travels in an httpOnly cookie and
    must never appear in a response body, where JavaScript could read it."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int  # seconds


class AuthResponse(TokenResponse):
    user: UserResponse
