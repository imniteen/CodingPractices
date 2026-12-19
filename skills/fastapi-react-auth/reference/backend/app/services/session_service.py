"""Refresh-token session lifecycle: creation, rotation, revocation, pruning.

The interesting security behaviour lives here rather than in the router,
because this is the part that is easy to get subtly wrong:

* only the SHA-256 of a refresh token is ever stored, so a database disclosure
  hands over no live sessions;
* every /refresh exchanges the token for a new one and marks the old one spent,
  so a stolen token has a useful life measured in minutes rather than days;
* presenting an already-spent token revokes the entire family, because that is
  the observable signature of a replay.

**Transactions.** These functions flush but do not commit; the caller owns the
transaction so a request either fully happens or fully does not. The one
exception is revocation triggered by a suspected replay, which commits
immediately — that request is about to fail with a 401, and a revocation that
rolls back with it would be no revocation at all. Each such call site says so.
"""
import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Tuple
from uuid import UUID

from sqlalchemy.orm import Session as DbSession

from app.core.config import settings
from app.core.security import (
    create_refresh_token,
    ensure_aware,
    hash_refresh_token,
    utcnow,
)
from app.db.models import AuthSession, User

logger = logging.getLogger(__name__)


class SessionInvalid(Exception):
    """The presented refresh token cannot be exchanged. Always a 401."""


class SessionReuseDetected(SessionInvalid):
    """A spent refresh token was presented again. The family has been revoked."""


# ============================================================================
# Creation
# ============================================================================

def create_session(
    db: DbSession,
    user: User,
    *,
    user_agent: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> str:
    """Start a new session family and return the plaintext refresh token.

    The plaintext is returned once and never stored. Put it straight into the
    httpOnly cookie; do not log it, return it in a body, or place it in a URL.
    """
    now = utcnow()
    token, token_hash = create_refresh_token()

    db.add(
        AuthSession(
            user_id=user.id,
            family_id=uuid.uuid4(),
            token_hash=token_hash,
            expires_at=now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
            absolute_expires_at=now
            + timedelta(days=settings.REFRESH_TOKEN_ABSOLUTE_EXPIRE_DAYS),
            user_agent=(user_agent or "")[:500] or None,
            ip_address=ip_address,
        )
    )
    db.flush()

    # After insert, so the new session counts toward the cap and a user who
    # signs in repeatedly cannot grow the table without bound.
    prune_sessions(db, user.id)
    return token


# ============================================================================
# Rotation
# ============================================================================

def rotate_session(db: DbSession, plaintext_token: str) -> Tuple[User, str]:
    """Exchange a refresh token for its successor.

    Returns `(user, new_plaintext_token)`. Raises SessionReuseDetected if the
    token was already spent, SessionInvalid for unknown, expired, or
    disabled-user cases. The caller must commit on success.
    """
    row = (
        db.query(AuthSession)
        .filter(AuthSession.token_hash == hash_refresh_token(plaintext_token))
        .first()
    )
    if row is None:
        # Either never issued, or issued and already pruned past the grace
        # window. Indistinguishable, and both are a plain 401.
        raise SessionInvalid("refresh token not recognised")

    now = utcnow()

    if row.rotated_at is not None:
        # This token was already exchanged. It is either an attacker replaying a
        # stolen token or an honest client retrying a request whose response it
        # never saw — and nothing in the request distinguishes them. Assume
        # compromise: the cost of being wrong is one re-login, the cost of the
        # other mistake is an attacker riding the session for a month.
        _revoke_family_and_commit(db, row.family_id)
        raise SessionReuseDetected(
            f"replayed refresh token for user {row.user_id}; family revoked"
        )

    if ensure_aware(row.expires_at) <= now or ensure_aware(row.absolute_expires_at) <= now:
        _revoke_family_and_commit(db, row.family_id)
        raise SessionInvalid("refresh token expired")

    user = row.user
    if user is None or not user.is_active:
        _revoke_family_and_commit(db, row.family_id)
        raise SessionInvalid("user is missing or disabled")

    row.rotated_at = now
    new_token, new_hash = create_refresh_token()
    db.add(
        AuthSession(
            user_id=row.user_id,
            family_id=row.family_id,
            token_hash=new_hash,
            # Sliding window, clamped to the family's absolute deadline: a
            # session that keeps refreshing must still eventually end.
            expires_at=min(
                now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
                ensure_aware(row.absolute_expires_at),
            ),
            absolute_expires_at=ensure_aware(row.absolute_expires_at),
            user_agent=row.user_agent,
            ip_address=row.ip_address,
        )
    )
    db.flush()
    return user, new_token


# ============================================================================
# Revocation
# ============================================================================

def revoke_session(db: DbSession, plaintext_token: str) -> bool:
    """Sign out one device. Revokes the whole family, not just this token.

    Returns False when the token is unknown — sign-out is idempotent and must
    never surface an error to the client.
    """
    row = (
        db.query(AuthSession)
        .filter(AuthSession.token_hash == hash_refresh_token(plaintext_token))
        .first()
    )
    if row is None:
        return False
    _revoke_family(db, row.family_id)
    db.flush()
    return True


def revoke_all_sessions(db: DbSession, user_id: UUID) -> int:
    """Sign out everywhere. Use after a password change or a reported theft."""
    count = (
        db.query(AuthSession)
        .filter(AuthSession.user_id == user_id)
        .delete(synchronize_session=False)
    )
    db.flush()
    return count


def _revoke_family(db: DbSession, family_id: UUID) -> int:
    return (
        db.query(AuthSession)
        .filter(AuthSession.family_id == family_id)
        .delete(synchronize_session=False)
    )


def _revoke_family_and_commit(db: DbSession, family_id: UUID) -> None:
    """Revoke and persist immediately.

    Breaks the caller-owns-the-transaction rule on purpose: the request that
    triggered this is about to raise a 401, and a revocation rolled back with it
    would leave the attacker's session alive.
    """
    count = _revoke_family(db, family_id)
    db.commit()
    logger.warning("Revoked %d session row(s) for family %s", count, family_id)


# ============================================================================
# Pruning
# ============================================================================

def prune_sessions(db: DbSession, user_id: UUID) -> None:
    """Keep one user's session rows bounded. Cheap; called on every sign-in.

    Three sweeps: fully expired rows, spent rows past the replay-detection grace
    window, and live families beyond the concurrency cap.
    """
    now = utcnow()
    grace_cutoff = now - timedelta(hours=settings.ROTATED_SESSION_GRACE_HOURS)

    db.query(AuthSession).filter(
        AuthSession.user_id == user_id,
        AuthSession.absolute_expires_at <= now,
    ).delete(synchronize_session=False)

    # Spent tokens have no purpose beyond replay detection, and replay stops
    # being interesting once the family would have expired anyway.
    db.query(AuthSession).filter(
        AuthSession.user_id == user_id,
        AuthSession.rotated_at.isnot(None),
        AuthSession.rotated_at < grace_cutoff,
    ).delete(synchronize_session=False)

    # One family is one device, so the cap evicts whole families — dropping
    # individual rows would leave a device holding a token whose lineage is
    # half-deleted and get it misread as a replay.
    live: List[Tuple[UUID, Optional[datetime]]] = (
        db.query(AuthSession.family_id, AuthSession.created_at)
        .filter(
            AuthSession.user_id == user_id,
            AuthSession.rotated_at.is_(None),
        )
        .all()
    )
    if not live:
        db.flush()
        return

    epoch = datetime.min.replace(tzinfo=timezone.utc)
    last_seen: Dict[UUID, datetime] = {}
    for family_id, created_at in live:
        stamp = ensure_aware(created_at) if created_at is not None else epoch
        if stamp > last_seen.get(family_id, epoch):
            last_seen[family_id] = stamp

    # Sorted in Python rather than SQL: ordering by an aggregate alias is one of
    # the few things that genuinely differs between Postgres and SQLite.
    ordered = sorted(last_seen.items(), key=lambda item: item[1], reverse=True)
    for family_id, _ in ordered[settings.MAX_SESSIONS_PER_USER:]:
        _revoke_family(db, family_id)

    db.flush()
