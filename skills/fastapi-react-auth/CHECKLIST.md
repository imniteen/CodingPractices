# Wiring checklist

Work top to bottom. Each step assumes the one before it.

## Backend

1. **Dependencies** — `python-jose[cryptography]`, `passlib[bcrypt]`, `bcrypt`,
   `email-validator`, `httpx`, `pydantic-settings>=2`, `sqlalchemy>=2.0`.
   Optional: `redis` (shared rate limiting).
   - passlib 1.7.4 with bcrypt >= 4.1 logs `AttributeError: module 'bcrypt' has
     no attribute '__about__'` at startup. Harmless, and fixed by pinning
     `bcrypt<4.1` or ignoring it. Do not "fix" it by downgrading passlib.

2. **Settings** — merge `config_auth.py` fields into the existing `Settings`
   class. Keep the `model_validator`; it is the whole point of that file.

3. **Models** — merge `models_auth.py`. If the project already has `User`,
   reconcile rather than duplicate; the fields that must exist are
   `password_hash` (nullable), `is_active`, `failed_login_attempts`,
   `locked_until`, `email_verified`.

4. **Migration** — new tables `auth_sessions`, `oauth_accounts`; new columns on
   `users`. Adding a `NOT NULL` column to a populated table needs a server
   default or a backfill in the same migration — set `is_active` true and
   `failed_login_attempts` 0 for existing rows.
   - Migrating from an older plaintext `sessions` table: **drop it, do not
     convert.** The stored values are live tokens and the new schema stores
     hashes; a conversion would leave every existing session unrotatable. Users
     sign in again once.

5. **Files** — copy `security.py`, `auth_dependencies.py`, `ratelimit.py`,
   `services/session_service.py`, `schemas/auth.py`, `api/auth.py`.

6. **Router** — `app.include_router(auth.router, prefix="/api/auth", tags=["auth"])`.
   The prefix must match `COOKIE_PATH` in `api/auth.py`; if you mount elsewhere,
   change both.

7. **CORS** — explicit origins and `allow_credentials=True`. A wildcard origin
   is rejected by browsers alongside credentials, so the cookie silently never
   arrives.

8. **`.env.example`** — `JWT_SECRET`, `JWT_ISSUER`, `JWT_AUDIENCE`, `APP_URL`,
   `API_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `REDIS_URL`,
   `TRUST_PROXY_HEADERS`. Never commit real values.

9. **Google console** — Authorised redirect URI must equal
   `{API_URL}/api/auth/google/callback` exactly, including scheme and port.

## Frontend

10. Copy `services/auth.ts`, `auth/AuthContext.tsx`, `auth/OAuthCallback.tsx`,
    `auth/ProtectedRoute.tsx`.
11. Wrap the app in `<AuthProvider>` **inside** the router, since
    `OAuthCallback` uses router hooks.
12. Add the route `/auth/callback` → `<OAuthCallback />`.
13. Replace every direct `fetch` to the API with `authFetch`. A stray raw fetch
    gets a 401 and no retry, and it will look like a backend bug.
14. Set `REACT_APP_API_URL` per environment.

## Verify before shipping

Behaviour:
- [ ] Sign up, reload the page — still signed in (memory token + cookie refresh).
- [ ] Sign in, wait past `ACCESS_TOKEN_EXPIRE_MINUTES`, use the app — it renews
      without a visible interruption.
- [ ] Sign out in one tab, act in another — the second is rejected.
- [ ] Google sign-in for a brand new email, then for an email that already has a
      password account. Both land signed in; neither has a token in the URL.
- [ ] Fire several API calls at once against an expired token — exactly one
      `/api/auth/refresh` in the network tab, and no logout. More than one means
      the single-flight guard is broken and the session will be revoked.
- [ ] Replay a refresh token (capture the cookie, refresh, then resend the old
      value) — 401, and every session for that user is gone.
- [ ] 11 wrong passwords — the 11th returns 429, and the right password is
      refused until the lockout expires.

Configuration:
- [ ] `ENVIRONMENT=production` with a default `JWT_SECRET` refuses to boot.
- [ ] Production cookies show `Secure`, `HttpOnly`, `SameSite=Lax`, and
      `Path=/api/auth` in devtools.
- [ ] `REDIS_URL` set in any deployment running more than one worker.
- [ ] `TRUST_PROXY_HEADERS` true only when a proxy you control overwrites
      `X-Forwarded-For`.
- [ ] No credential in any log line: grep the codebase for logging of `token`,
      `password`, `code`, or a raw provider response body.
- [ ] Every non-public route carries `Depends(get_current_user)`. The frontend
      guard decides rendering, not access.
