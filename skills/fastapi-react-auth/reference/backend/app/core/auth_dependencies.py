"""FastAPI dependencies for resolving the caller from an access token."""
from typing import Optional
from uuid import UUID

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session as DbSession

from app.core.security import decode_access_token
from app.db.database import get_db
from app.db.models import User

# auto_error=False so a missing header reaches our own handlers rather than
# FastAPI's generic 403. Using HTTPBearer rather than parsing the header by hand
# also gives /docs a working Authorize button for free.
bearer_scheme = HTTPBearer(auto_error=False, description="JWT access token")


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: DbSession = Depends(get_db),
) -> User:
    """The authenticated user, or 401.

    Note this reads the user row on every request. That is one indexed primary
    key lookup and it is what makes `is_active` and deletions take effect
    immediately; only trade it for claims-in-the-token once you have measured
    that it matters and accepted the staleness.
    """
    if credentials is None:
        raise _unauthorized("Not authenticated")

    claims = decode_access_token(credentials.credentials)
    if claims is None:
        # One message for every failure mode. Distinguishing "expired" from
        # "bad signature" tells an attacker which half of the forgery worked.
        raise _unauthorized("Invalid or expired token")

    subject = claims.get("sub")
    if not subject:
        raise _unauthorized("Invalid or expired token")

    try:
        user_id = UUID(subject)
    except (ValueError, TypeError):
        raise _unauthorized("Invalid or expired token")

    user = db.get(User, user_id)
    if user is None:
        raise _unauthorized("Invalid or expired token")

    if not user.is_active:
        # 403, not 401: the credential is valid, the account is not. A 401 would
        # send the client into a refresh loop it can never win.
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been disabled",
        )

    return user


def get_current_user_optional(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: DbSession = Depends(get_db),
) -> Optional[User]:
    """The caller, or None when no Authorization header was sent.

    A malformed or expired token still raises. Swallowing that and returning
    None looks tolerant but means an expired session silently degrades to
    anonymous: the client is never told to refresh, the user sees public data,
    and nothing in the logs says why.
    """
    if credentials is None:
        return None
    return get_current_user(credentials=credentials, db=db)


def require_verified_email(user: User = Depends(get_current_user)) -> User:
    """Gate routes that must not run for an unconfirmed address.

    Only meaningful once a verification flow exists — without one, every
    password-signup user is permanently locked out of these routes.
    """
    if not user.email_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Please verify your email address to continue",
        )
    return user
