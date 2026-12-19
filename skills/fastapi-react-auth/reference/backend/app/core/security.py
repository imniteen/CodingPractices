"""Password hashing, JWT access tokens, and refresh-token primitives.

Deliberately free of FastAPI, SQLAlchemy, and request state. This is the one
file a hashing or JWT advisory has to be applied to, so it stays copyable
verbatim between projects and keeps policy out (who may sign in, how sessions
rotate — those live in session_service.py and api/auth.py).
"""
import hashlib
import logging
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional, Tuple, Union
from uuid import UUID

from jose import JWTError, jwt
from passlib.context import CryptContext

from app.core.config import settings

logger = logging.getLogger(__name__)

# bcrypt silently truncates anything past 72 bytes, so a 100-character
# passphrase is no stronger than its first 72 bytes. bcrypt_sha256 pre-hashes
# with HMAC-SHA256 and removes the limit; plain bcrypt stays registered as a
# deprecated scheme so existing hashes still verify and get upgraded in place
# by password_needs_rehash() on the next successful sign-in.
pwd_context = CryptContext(
    schemes=["bcrypt_sha256", "bcrypt"],
    default="bcrypt_sha256",
    deprecated=["bcrypt"],
    bcrypt_sha256__rounds=12,
    bcrypt__rounds=12,
)

ALGORITHM = "HS256"
ACCESS_TOKEN_TYPE = "access"

# 32 bytes = 256 bits. Guessing is not a threat model at this size, which is why
# refresh tokens are stored under SHA-256 rather than a slow KDF (see below).
REFRESH_TOKEN_BYTES = 32

_dummy_hash: Optional[str] = None


# ============================================================================
# Time
# ============================================================================

def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def ensure_aware(value: datetime) -> datetime:
    """Attach UTC to a naive datetime.

    SQLite has no timezone type, so DateTime(timezone=True) columns come back
    naive there and comparing them against an aware now() raises TypeError.
    Postgres returns aware values and this is a no-op. Wrap every datetime read
    back out of the database before comparing it.
    """
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


# ============================================================================
# Passwords
# ============================================================================

def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain: str, hashed: str) -> bool:
    return pwd_context.verify(plain, hashed)


def password_needs_rehash(hashed: str) -> bool:
    """True when `hashed` used a weaker scheme or cost than current policy.

    Successful sign-in is the only moment the plaintext is available to upgrade
    a legacy hash, so check it there and re-hash in place.
    """
    return pwd_context.needs_update(hashed)


def dummy_verify(password: str) -> None:
    """Burn one password verification and discard the result.

    Call on the sign-in branches that fail before any real hash comparison
    ("no such user", "OAuth-only account"). Without it those branches return in
    microseconds while a wrong-password attempt takes ~250ms, and that gap is a
    reliable account-existence oracle.
    """
    global _dummy_hash
    if _dummy_hash is None:
        # Computed lazily rather than at import so a cold start and the test
        # suite don't each pay for a bcrypt round they may never use.
        _dummy_hash = pwd_context.hash("timing-equalisation-placeholder")
    pwd_context.verify(password, _dummy_hash)


# ============================================================================
# Access tokens (short-lived JWT, never stored)
# ============================================================================

def create_access_token(
    user_id: Union[UUID, str],
    *,
    extra_claims: Optional[Dict[str, Any]] = None,
) -> str:
    """Mint a signed access token.

    Keep this token short-lived and keep authorisation data out of it unless you
    accept that revoking a role takes effect only after it expires.
    """
    now = utcnow()
    payload: Dict[str, Any] = {
        "sub": str(user_id),
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)).timestamp()),
        "iss": settings.JWT_ISSUER,
        "aud": settings.JWT_AUDIENCE,
        # Cheap now, and the only way to blacklist a single token later.
        "jti": secrets.token_urlsafe(16),
        "type": ACCESS_TOKEN_TYPE,
    }
    if extra_claims:
        payload.update(extra_claims)
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=ALGORITHM)


def decode_access_token(token: str) -> Optional[Dict[str, Any]]:
    """Validate signature, expiry, issuer, audience and token type.

    Returns the claims, or None for any failure. Callers must not distinguish
    the failure reasons to the client.
    """
    try:
        claims = jwt.decode(
            token,
            settings.JWT_SECRET,
            algorithms=[ALGORITHM],
            audience=settings.JWT_AUDIENCE,
            issuer=settings.JWT_ISSUER,
        )
    except JWTError as exc:
        # Never log the token itself; it is a live credential until it expires.
        logger.debug("Access token rejected: %s", exc)
        return None

    # An attacker who obtains any other signed artefact from this secret must
    # not be able to present it as an access token.
    if claims.get("type") != ACCESS_TOKEN_TYPE:
        logger.warning("Token presented with unexpected type: %r", claims.get("type"))
        return None
    return claims


# ============================================================================
# Refresh tokens (opaque, hashed at rest)
# ============================================================================

def create_refresh_token() -> Tuple[str, str]:
    """Return `(plaintext, sha256_hex)`.

    Only the hash is ever persisted. The plaintext goes into the httpOnly
    cookie and is never written to a log, a column, or a URL.
    """
    token = secrets.token_urlsafe(REFRESH_TOKEN_BYTES)
    return token, hash_refresh_token(token)


def hash_refresh_token(token: str) -> str:
    """SHA-256, not bcrypt, and that is deliberate.

    The token is 256 bits of CSPRNG output, so there is nothing for a slow KDF
    to defend against — and a per-row salt would make lookup-by-token
    impossible without scanning every session.
    """
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def constant_time_compare(a: str, b: str) -> bool:
    """For comparing values an attacker supplies, e.g. the OAuth state token."""
    return secrets.compare_digest(a, b)
