"""Auth models — merge into the project's models module.

`AuthSession` is one row per refresh *token*, not one per login. Rotation marks
the presented row `rotated_at` and appends a child row sharing its `family_id`.
Keeping spent parents for a grace window is precisely what makes replay
detectable; see session_service.rotate_session.

Named `AuthSession` / `auth_sessions` rather than `Session` / `sessions` because
a model called Session collides with sqlalchemy.orm.Session and forces every
importer into `from app.db.models import Session as UserSession`.

Requires SQLAlchemy 2.0 for the dialect-portable `Uuid` type.
"""
import uuid

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Text,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import relationship

from app.db.database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Uuid, primary_key=True, default=uuid.uuid4)
    email = Column(Text, unique=True, nullable=False, index=True)
    # Nullable: an OAuth-only account has no password and must never be
    # sign-in-able with an empty one.
    password_hash = Column(Text, nullable=True)
    full_name = Column(Text)
    avatar_url = Column(Text)

    email_verified = Column(Boolean, nullable=False, default=False)
    # Soft disable. Checked on every authenticated request and on refresh, so
    # flipping it ends access within one access-token lifetime.
    is_active = Column(Boolean, nullable=False, default=True)

    # Per-account lockout. In the database rather than in memory so it holds
    # across workers and restarts — the IP rate limiter cannot promise that.
    failed_login_attempts = Column(Integer, nullable=False, default=0)
    locked_until = Column(DateTime(timezone=True), nullable=True)
    last_login_at = Column(DateTime(timezone=True), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    sessions = relationship(
        "AuthSession", back_populates="user", cascade="all, delete-orphan"
    )
    oauth_accounts = relationship(
        "OAuthAccount", back_populates="user", cascade="all, delete-orphan"
    )


class AuthSession(Base):
    """One refresh token. See module docstring for the rotation model."""

    __tablename__ = "auth_sessions"

    id = Column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id = Column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    # Shared by every token descended from one sign-in. Revocation works on the
    # family, so detecting one replayed token ends that whole device's access.
    family_id = Column(Uuid, nullable=False)

    # SHA-256 of the token. The plaintext exists only in the client's cookie, so
    # a database disclosure yields no usable sessions.
    token_hash = Column(Text, nullable=False, unique=True, index=True)

    expires_at = Column(DateTime(timezone=True), nullable=False)
    # Ceiling for the whole family, carried unchanged across rotations.
    absolute_expires_at = Column(DateTime(timezone=True), nullable=False)
    # Non-null once exchanged. Presenting a row with this set is the replay
    # signal.
    rotated_at = Column(DateTime(timezone=True), nullable=True)

    # For a "your active sessions" screen, and for telling a user what was
    # revoked after a replay. Not used in any auth decision.
    user_agent = Column(Text, nullable=True)
    ip_address = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    user = relationship("User", back_populates="sessions")

    __table_args__ = (
        Index("ix_auth_sessions_user_id", "user_id"),
        Index("ix_auth_sessions_family_id", "family_id"),
        # Supports the grace-window sweep in prune_sessions.
        Index("ix_auth_sessions_rotated_at", "rotated_at"),
    )


class OAuthAccount(Base):
    __tablename__ = "oauth_accounts"

    id = Column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id = Column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    provider = Column(Text, nullable=False)            # "google", "github", ...
    provider_account_id = Column(Text, nullable=False)  # provider's stable subject id
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    user = relationship("User", back_populates="oauth_accounts")

    __table_args__ = (
        # Match on the provider's immutable id, never on email — an email can be
        # reassigned, a subject id cannot.
        UniqueConstraint(
            "provider", "provider_account_id", name="uq_oauth_provider_account"
        ),
        Index("ix_oauth_accounts_user_id", "user_id"),
    )
