---
name: fastapi-react-auth
description: Add or review email/password + OAuth authentication in a FastAPI backend with a React/TypeScript frontend. Use when the user asks to add login, signup, sign-in, sessions, JWT, refresh tokens, Google/social sign-in, "protect this endpoint", account lockout, or an auth layer to a project — and when reviewing existing auth for token storage, refresh rotation, or cookie problems. Carries a reference implementation and a fixed set of questions to confirm before writing any code.
---

# FastAPI + React authentication

A house pattern with a working reference implementation in `reference/`. The
files there are meant to be copied and adapted, not regenerated from this
description — read the one you need before writing the equivalent.

## Step 0: confirm before writing anything

**Do not create or modify files until the user has answered.** The point of this
skill is a consistent design, and the questions below are the only places where
projects legitimately differ. Ask them together, propose the default, and let
the user correct it.

| Question | Default |
|---|---|
| Database and driver? | PostgreSQL + psycopg2, SQLAlchemy 2.0 **sync** |
| Sync or async SQLAlchemy? | Sync — matches the reference; async needs mechanical edits |
| Which providers besides email/password? | Google |
| Roles / permissions now, or just "signed in"? | Just signed in — add RBAC when a second role exists |
| Email verification and password reset? | **Not included.** Needs mail infrastructure — ask before building |
| Multi-worker or multi-replica deployment? | If yes, Redis is required for rate limiting |
| Frontend: React Router + Context? | Yes — adapt for Next.js or TanStack Router |
| Existing `User` table to extend, or greenfield? | Ask — never silently redefine an existing model |

Then state which reference files you will copy and what you will change, and
proceed once the user agrees.

## The design, and why

| Decision | Reason |
|---|---|
| Access token: JWT, 15 min, response body, **held in memory only** | localStorage is readable by any XSS; memory-only costs one refresh per page load |
| Refresh token: opaque random, **SHA-256 at rest**, httpOnly cookie on `/api/auth` | A database disclosure yields no live sessions; the cookie is invisible to JS and not attached to unrelated API calls |
| **Rotation on every refresh**, with family revocation on replay | A stolen refresh token is useful for minutes, not a week, and its use is detectable |
| Sliding expiry bounded by an absolute ceiling | An actively-used session still ends eventually |
| bcrypt_sha256, cost 12, rehash-on-login | Plain bcrypt truncates past 72 bytes; the deprecated scheme stays registered so old hashes still verify |
| Per-account DB lockout **plus** per-IP throttle | The IP key is rotatable, the account key is not; the DB one survives restarts and holds across replicas |
| OAuth CSRF state as a double-submit cookie | No server-side store, so it works with any number of workers and across restarts |
| OAuth returns **no token in the URL** | The landing page calls `/refresh` using the cookie already set; a token in a query string is written to history, Referer, and every access log |
| `get_current_user` reads the user row per request | One indexed lookup, and `is_active` takes effect immediately |

## Never

- Put an access or refresh token in localStorage, sessionStorage, a URL, or a
  log line.
- Return the refresh token in a response body.
- Keep OAuth state, sessions, or rate-limit counters in a module-level dict.
  It works on one worker and fails silently on two.
- Store a refresh token in a form you could read back out of the database.
- Ship a config where a secret has a working default in production.
- Link an OAuth identity to an existing account on an email match alone —
  require the provider to assert the address is verified.
- Distinguish "no such user" from "wrong password" in a response, a status code,
  or response time.
- Let the frontend guard be the only guard. Every protected route needs
  `Depends(get_current_user)`.

## Build order

Backend, then frontend. Full step-by-step wiring and a pre-ship verification
list are in `CHECKLIST.md` — follow it rather than improvising the order.

```
reference/backend/app/
  core/security.py            hashing, JWT, refresh-token primitives (no framework imports)
  core/config_auth.py         settings fragment + the production fail-fast validator
  core/auth_dependencies.py   get_current_user / _optional / require_verified_email
  core/ratelimit.py           per-IP throttle, in-memory or Redis
  db/models_auth.py           User, AuthSession (rotation families), OAuthAccount
  schemas/auth.py             request/response models
  services/session_service.py create / rotate / revoke / prune — the security core
  api/auth.py                 routes: signup signin signout signout-all refresh me google
reference/frontend/src/
  services/auth.ts            token state, single-flight refresh, authFetch
  auth/AuthContext.tsx        provider, one bootstrap, expiry-driven renewal
  auth/OAuthCallback.tsx      /auth/callback route
  auth/ProtectedRoute.tsx     router guard
```

Read `services/session_service.py` and the `refresh` route together — rotation
and replay detection are the parts that are easy to get subtly wrong.

## Deliberate tradeoffs

Things that look like bugs and are not. Do not "fix" them without saying so.

- **A replayed refresh token revokes the whole family.** An honest client that
  retried a request whose response it never saw gets signed out. That is the
  accepted cost; the alternative is an attacker riding the session for a month.
  If the client is a flaky mobile network, add a short grace window that
  re-serves the already-issued child — and write down that you weakened it.
- **`/signup` reveals whether an email is registered.** Hiding it means always
  returning 201 and moving the signal into an email, which needs mail
  infrastructure. Half-doing it is worse than not doing it.
- **`get_current_user_optional` raises on a bad token** instead of returning
  None. An expired session that degrades silently to anonymous never prompts a
  refresh and shows the user public data while they believe they are signed in.
- **The frontend refresh is single-flight.** It looks like an optimisation; with
  rotation it is a correctness requirement. Two concurrent refreshes revoke the
  session.
- **`_revoke_family_and_commit` commits mid-request** while everything else in
  `session_service` only flushes. A revocation that rolls back with the failing
  request is not a revocation.

## Adapting

- **Async SQLAlchemy** — `session_service` and the routes become `async def`
  with `await db.execute(select(...))`. `security.py` is unaffected.
- **Another provider** — the Google routes are the template. Only
  `provider`/`provider_account_id`, the endpoint URLs, and the profile field
  names change. Keep the verified-email requirement before linking.
- **Next.js** — the App Router can hold the access token in a server-side
  session instead. The backend is unchanged; do not port the memory-token
  pattern into a server component.
- **No frontend** (service-to-service) — drop the cookie and refresh machinery
  and issue long-lived API keys hashed the same way as refresh tokens.

## Not included

Ask before building any of these; each is a real feature, not a snippet:
email verification, password reset, MFA/TOTP, RBAC beyond `is_active`, an
active-sessions management screen, and account deletion. The one-time-token
primitive for verification and reset is `create_refresh_token()` in
`security.py` — same shape, hash at rest, single use.
