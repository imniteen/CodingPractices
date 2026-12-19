"""Authentication routes: email/password and Google OAuth.

Token model, in one paragraph. The access token is a short-lived JWT returned
in the response body and held in memory by the browser — never localStorage,
which any XSS can read at leisure. The refresh token is an opaque random string
delivered only as an httpOnly cookie scoped to this router's path, so page
JavaScript cannot read it and it is not attached to unrelated API calls. Every
/refresh rotates it. Nothing here ever puts a credential in a URL.
"""
import logging
import secrets
from datetime import timedelta
from typing import Optional
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Cookie, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import RedirectResponse
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session as DbSession

from app.core.auth_dependencies import get_current_user
from app.core.config import settings
from app.core.ratelimit import client_ip, rate_limit
from app.core.security import (
    constant_time_compare,
    create_access_token,
    dummy_verify,
    ensure_aware,
    hash_password,
    password_needs_rehash,
    utcnow,
    verify_password,
)
from app.db.database import get_db
from app.db.models import OAuthAccount, User
from app.schemas.auth import (
    AuthResponse,
    SignInRequest,
    SignUpRequest,
    TokenResponse,
    UserResponse,
)
from app.services.session_service import (
    SessionInvalid,
    SessionReuseDetected,
    create_session,
    revoke_all_sessions,
    revoke_session,
    rotate_session,
)

logger = logging.getLogger(__name__)

router = APIRouter()

REFRESH_COOKIE = "refresh_token"
OAUTH_STATE_COOKIE = "oauth_state"
# Both cookies are scoped here, so they ride along with /api/auth/* and nothing
# else. A refresh token on every /api/patients call is a refresh token in every
# access log and every misrouted proxy buffer.
COOKIE_PATH = "/api/auth"
OAUTH_STATE_MAX_AGE = 600  # a consent screen the user leaves open past this re-starts


# ============================================================================
# Cookies
# ============================================================================

def _cookie_kwargs() -> dict:
    return {
        "httponly": True,
        # Secure would stop the cookie being sent over plain http, which is what
        # local development is. Production is https-enforced in config.
        "secure": settings.is_production,
        # Lax, not Strict: the OAuth callback is a top-level GET navigation from
        # Google, and Strict would withhold the cookie exactly there.
        "samesite": "lax",
        "path": COOKIE_PATH,
    }


def _set_refresh_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        REFRESH_COOKIE,
        token,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 24 * 60 * 60,
        **_cookie_kwargs(),
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(REFRESH_COOKIE, path=COOKIE_PATH)


def _clearing_unauthorized(detail: str) -> HTTPException:
    """401 that also expires the refresh cookie.

    An HTTPException does not inherit cookies set on the injected `Response`, so
    the Set-Cookie header has to be built and attached to the exception itself.
    Without this a client whose session was revoked keeps a dead cookie and
    retries forever.
    """
    stub = Response()
    stub.delete_cookie(REFRESH_COOKIE, path=COOKIE_PATH)
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={
            "WWW-Authenticate": "Bearer",
            "set-cookie": stub.headers["set-cookie"],
        },
    )


def _auth_payload(user: User, access_token: str) -> AuthResponse:
    return AuthResponse(
        user=UserResponse.model_validate(user),
        access_token=access_token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


def _invalid_credentials() -> HTTPException:
    # One message for every rejection: wrong password, no such account, and
    # OAuth-only account are indistinguishable to the caller. Anything more
    # specific is a free account-existence check.
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid email or password",
    )


# ============================================================================
# Email / password
# ============================================================================

@router.post(
    "/signup",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("signup", limit=5, window_seconds=3600))],
)
def signup(
    payload: SignUpRequest,
    request: Request,
    response: Response,
    db: DbSession = Depends(get_db),
):
    """Register with email and password.

    Note this endpoint does disclose whether an email is registered. Hiding that
    means always returning 201 and moving the real signal into an email, which
    needs mail infrastructure and a verification flow — worth doing, but do it
    deliberately rather than half-way.
    """
    email = payload.email.lower().strip()

    if db.query(User).filter(User.email == email).first():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered",
        )

    user = User(
        email=email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name,
        email_verified=False,
    )
    db.add(user)

    try:
        # flush, not commit: assigns the id while leaving the transaction open,
        # so a failure creating the session cannot strand a user row with no way
        # to sign in.
        db.flush()
    except IntegrityError:
        db.rollback()
        # Two concurrent signups for the same address; the unique index caught
        # the one that lost.
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered",
        )

    refresh_token = create_session(
        db,
        user,
        user_agent=request.headers.get("user-agent"),
        ip_address=client_ip(request),
    )
    db.commit()
    db.refresh(user)

    _set_refresh_cookie(response, refresh_token)
    return _auth_payload(user, create_access_token(user.id))


@router.post(
    "/signin",
    response_model=AuthResponse,
    dependencies=[Depends(rate_limit("signin", limit=10, window_seconds=60))],
)
def signin(
    payload: SignInRequest,
    request: Request,
    response: Response,
    db: DbSession = Depends(get_db),
):
    """Sign in with email and password."""
    email = payload.email.lower().strip()
    user = db.query(User).filter(User.email == email).first()
    now = utcnow()

    if user is None:
        # Match the timing of the wrong-password path below.
        dummy_verify(payload.password)
        raise _invalid_credentials()

    if user.locked_until is not None and ensure_aware(user.locked_until) > now:
        retry_after = int((ensure_aware(user.locked_until) - now).total_seconds())
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed sign-in attempts. Please try again later.",
            headers={"Retry-After": str(max(1, retry_after))},
        )

    if not user.password_hash:
        # OAuth-only account. Same timing and same message as a wrong password.
        dummy_verify(payload.password)
        raise _invalid_credentials()

    if not verify_password(payload.password, user.password_hash):
        user.failed_login_attempts += 1
        if user.failed_login_attempts >= settings.MAX_FAILED_LOGINS:
            user.locked_until = now + timedelta(minutes=settings.LOCKOUT_MINUTES)
            user.failed_login_attempts = 0
            logger.warning("Locked account %s after repeated failures", user.id)
        db.commit()
        raise _invalid_credentials()

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been disabled",
        )

    # Only moment the plaintext exists, so the only moment a legacy hash can be
    # upgraded to the current scheme.
    if password_needs_rehash(user.password_hash):
        user.password_hash = hash_password(payload.password)

    user.failed_login_attempts = 0
    user.locked_until = None
    user.last_login_at = now

    refresh_token = create_session(
        db,
        user,
        user_agent=request.headers.get("user-agent"),
        ip_address=client_ip(request),
    )
    db.commit()

    _set_refresh_cookie(response, refresh_token)
    return _auth_payload(user, create_access_token(user.id))


@router.post("/signout")
def signout(
    response: Response,
    db: DbSession = Depends(get_db),
    refresh_token: Optional[str] = Cookie(None, alias=REFRESH_COOKIE),
):
    """Sign out this device. Idempotent, and never reports failure."""
    if refresh_token:
        revoke_session(db, refresh_token)
        db.commit()
    _clear_refresh_cookie(response)
    return {"message": "Signed out"}


@router.post("/signout-all")
def signout_all(
    response: Response,
    current_user: User = Depends(get_current_user),
    db: DbSession = Depends(get_db),
):
    """Sign out every device. The correct response to a suspected compromise,
    and what a password change should call."""
    revoked = revoke_all_sessions(db, current_user.id)
    db.commit()
    _clear_refresh_cookie(response)
    return {"message": "Signed out everywhere", "sessions_revoked": revoked}


@router.post(
    "/refresh",
    response_model=TokenResponse,
    dependencies=[Depends(rate_limit("refresh", limit=60, window_seconds=60))],
)
def refresh(
    response: Response,
    db: DbSession = Depends(get_db),
    refresh_token: Optional[str] = Cookie(None, alias=REFRESH_COOKIE),
):
    """Exchange the refresh cookie for a new access token, rotating the cookie.

    Clients must serialise their calls here. Two concurrent refreshes with the
    same cookie make the second one look exactly like a replay, and the session
    family gets revoked — see the single-flight guard in the frontend service.
    """
    if not refresh_token:
        raise _clearing_unauthorized("Not authenticated")

    try:
        user, new_refresh_token = rotate_session(db, refresh_token)
    except SessionReuseDetected as exc:
        logger.warning("Refresh token replay: %s", exc)
        raise _clearing_unauthorized(
            "Your session was ended for security reasons. Please sign in again."
        ) from exc
    except SessionInvalid as exc:
        logger.info("Refresh rejected: %s", exc)
        raise _clearing_unauthorized("Session expired. Please sign in again.") from exc

    db.commit()
    _set_refresh_cookie(response, new_refresh_token)
    return TokenResponse(
        access_token=create_access_token(user.id),
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return UserResponse.model_validate(current_user)


# ============================================================================
# Google OAuth
# ============================================================================

def _safe_next(path: Optional[str]) -> str:
    """Reduce a caller-supplied redirect target to a same-origin path.

    Anything else is an open redirect: `?next=https://evil.example` on an
    otherwise legitimate sign-in link is a credible phishing primitive, and
    `//evil.example` is protocol-relative and reads as a path if you only check
    the first character.
    """
    if not path or not path.startswith("/") or path.startswith("//"):
        return "/"
    if "\\" in path or any(ch in path for ch in "\r\n"):
        return "/"
    return path[:512]


def _frontend_redirect(path: str, **params: str) -> str:
    query = f"?{urlencode(params)}" if params else ""
    return f"{settings.APP_URL}{path}{query}"


@router.get("/google")
def google_signin(next_path: str = Query("/", alias="next")):
    """Send the user to Google's consent screen."""
    if not settings.google_oauth_configured:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="Google sign-in is not configured",
        )

    # Double-submit CSRF: the same random value goes to Google as `state` and
    # into a short-lived httpOnly cookie, and the callback requires both to
    # match. No server-side store, so this works unchanged across workers,
    # replicas and restarts — which a process-local dict does not.
    state = secrets.token_urlsafe(32)

    params = {
        "client_id": settings.GOOGLE_CLIENT_ID,
        "redirect_uri": settings.google_redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
    }
    redirect = RedirectResponse(
        url=f"https://accounts.google.com/o/oauth2/v2/auth?{urlencode(params)}"
    )
    # The post-login destination rides in the cookie, not in `state`, so Google
    # never sees it and the user cannot tamper with it in transit.
    redirect.set_cookie(
        OAUTH_STATE_COOKIE,
        f"{state}|{_safe_next(next_path)}",
        max_age=OAUTH_STATE_MAX_AGE,
        **_cookie_kwargs(),
    )
    return redirect


@router.get("/google/callback")
async def google_callback(
    request: Request,
    db: DbSession = Depends(get_db),
    code: Optional[str] = None,
    state: Optional[str] = None,
    error: Optional[str] = None,
    oauth_state: Optional[str] = Cookie(None, alias=OAUTH_STATE_COOKIE),
):
    """Handle Google's redirect back.

    Ends in a redirect to the frontend carrying **no token**. The refresh cookie
    is already set by then, so the landing page calls /refresh to obtain its
    access token. Putting the token in the query string instead — as is common —
    writes a live credential into browser history, the Referer header of the
    next request, and every access log between here and the user.
    """
    def _fail(reason: str) -> RedirectResponse:
        logger.warning("Google OAuth callback failed: %s", reason)
        # A fixed code, not the raw reason: this string is reflected into a page
        # the user sees, and provider errors are attacker-influenced.
        failure = RedirectResponse(
            url=_frontend_redirect("/auth/callback", error="oauth_failed"),
            status_code=302,
        )
        failure.delete_cookie(OAUTH_STATE_COOKIE, path=COOKIE_PATH)
        return failure

    if error:
        return _fail(f"provider returned error={error}")
    if not code or not state or not oauth_state:
        return _fail("missing code, state, or state cookie")

    expected_state, _, next_path = oauth_state.partition("|")
    if not constant_time_compare(state, expected_state):
        return _fail("state mismatch")

    async with httpx.AsyncClient(timeout=10.0) as client:
        token_response = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "client_id": settings.GOOGLE_CLIENT_ID,
                "client_secret": settings.GOOGLE_CLIENT_SECRET,
                "code": code,
                "grant_type": "authorization_code",
                "redirect_uri": settings.google_redirect_uri,
            },
        )
        if token_response.status_code != 200:
            # Never log the body: it can contain the client secret on some error
            # paths and the authorisation code on others.
            return _fail(f"token exchange returned {token_response.status_code}")

        google_access_token = token_response.json().get("access_token")
        if not google_access_token:
            return _fail("token exchange returned no access_token")

        userinfo_response = await client.get(
            "https://www.googleapis.com/oauth2/v2/userinfo",
            headers={"Authorization": f"Bearer {google_access_token}"},
        )
        if userinfo_response.status_code != 200:
            return _fail(f"userinfo returned {userinfo_response.status_code}")
        profile = userinfo_response.json()

    google_id = profile.get("id")
    email = (profile.get("email") or "").lower().strip()
    # v2/userinfo calls it verified_email; the OIDC v3 endpoint calls it
    # email_verified. Accept whichever arrives, default to False.
    email_verified = bool(
        profile.get("verified_email", profile.get("email_verified", False))
    )
    if not google_id or not email:
        return _fail("profile missing id or email")

    oauth_account = (
        db.query(OAuthAccount)
        .filter(
            OAuthAccount.provider == "google",
            OAuthAccount.provider_account_id == google_id,
        )
        .first()
    )

    if oauth_account is not None:
        user = oauth_account.user
    else:
        existing = db.query(User).filter(User.email == email).first()

        if existing is not None:
            # Attaching a provider to an existing local account on an email
            # match alone is an account-takeover path: anyone who can make the
            # provider assert an address they do not control inherits that
            # account. Require the provider to say it verified the address.
            if not email_verified:
                return _fail("provider did not verify the email; refusing to link")
            oauth_account = OAuthAccount(
                user_id=existing.id,
                provider="google",
                provider_account_id=google_id,
            )
            db.add(oauth_account)
            if not existing.avatar_url and profile.get("picture"):
                existing.avatar_url = profile["picture"]
            existing.email_verified = True
            user = existing
        else:
            user = User(
                email=email,
                full_name=profile.get("name"),
                avatar_url=profile.get("picture"),
                email_verified=email_verified,
                # No password_hash. This account can only sign in through the
                # provider until the user sets one.
            )
            db.add(user)
            try:
                db.flush()
            except IntegrityError:
                db.rollback()
                return _fail("concurrent account creation for the same email")
            db.add(
                OAuthAccount(
                    user_id=user.id,
                    provider="google",
                    provider_account_id=google_id,
                )
            )

    if not user.is_active:
        return _fail("account is disabled")

    user.last_login_at = utcnow()
    refresh_token = create_session(
        db,
        user,
        user_agent=request.headers.get("user-agent"),
        ip_address=client_ip(request),
    )
    db.commit()

    redirect = RedirectResponse(
        url=_frontend_redirect("/auth/callback", next=_safe_next(next_path)),
        status_code=302,
    )
    _set_refresh_cookie(redirect, refresh_token)
    redirect.delete_cookie(OAUTH_STATE_COOKIE, path=COOKIE_PATH)
    return redirect
