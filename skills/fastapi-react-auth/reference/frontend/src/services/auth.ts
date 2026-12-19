/**
 * Authentication service.
 *
 * The access token lives in a module variable and nowhere else. localStorage
 * and sessionStorage are readable by any script on the page, so a single XSS
 * turns a 15-minute token into a persistent one; the cost of memory-only
 * storage is that a page reload has to call refresh(), which is one request.
 *
 * The refresh token is an httpOnly cookie the server sets and rotates. This
 * file never sees it — every call just sends `credentials: 'include'`.
 */

const API_BASE = process.env.REACT_APP_API_URL || 'http://localhost:8000';

// ============================================================================
// Types
// ============================================================================

export interface User {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  email_verified: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

export interface AuthResponse extends TokenResponse {
  user: User;
}

// ============================================================================
// In-memory token state
// ============================================================================

let accessToken: string | null = null;
let accessTokenExpiresAt = 0; // epoch ms

export function getAccessToken(): string | null {
  return accessToken;
}

function storeToken(token: TokenResponse): string {
  accessToken = token.access_token;
  accessTokenExpiresAt = Date.now() + token.expires_in * 1000;
  return token.access_token;
}

export function clearAccessToken(): void {
  accessToken = null;
  accessTokenExpiresAt = 0;
}

/** When the token should be replaced: at 80% of its life, floored at 30s. */
export function nextRefreshDelayMs(): number {
  if (!accessTokenExpiresAt) return 0;
  const lifetimeRemaining = accessTokenExpiresAt - Date.now();
  return Math.max(30_000, lifetimeRemaining * 0.8);
}

// ============================================================================
// Refresh (single-flight)
// ============================================================================

let refreshInFlight: Promise<string | null> | null = null;

/**
 * Exchange the refresh cookie for a new access token.
 *
 * Single-flight, and that is not an optimisation. The server rotates the
 * refresh token on every call and treats a spent one as theft — so two
 * concurrent refreshes mean the second presents an already-exchanged token and
 * the whole session family gets revoked. Three images 401-ing at once would log
 * the user out. Every caller must await the same request.
 */
export function refresh(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = requestRefresh().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

async function requestRefresh(): Promise<string | null> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
  } catch {
    // Network failure, not an auth failure. Keep the token: the user may be
    // offline for a moment and signing them out would be wrong.
    return accessToken;
  }

  if (!res.ok) {
    clearAccessToken();
    return null;
  }
  return storeToken((await res.json()) as TokenResponse);
}

// ============================================================================
// Sign in / up / out
// ============================================================================

async function postJson<T>(path: string, body: unknown, fallbackError: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const problem = await res.json().catch(() => null);
    throw new Error(problem?.detail || fallbackError);
  }
  return (await res.json()) as T;
}

export async function signup(
  email: string,
  password: string,
  fullName: string
): Promise<AuthResponse> {
  const data = await postJson<AuthResponse>(
    '/api/auth/signup',
    { email, password, full_name: fullName },
    'Could not create your account'
  );
  storeToken(data);
  return data;
}

export async function signin(email: string, password: string): Promise<AuthResponse> {
  const data = await postJson<AuthResponse>(
    '/api/auth/signin',
    { email, password },
    'Could not sign you in'
  );
  storeToken(data);
  return data;
}

export async function signout(): Promise<void> {
  try {
    await fetch(`${API_BASE}/api/auth/signout`, {
      method: 'POST',
      credentials: 'include',
    });
  } finally {
    // Local state clears even if the request failed: the user asked to be
    // signed out and the UI must reflect that.
    clearAccessToken();
  }
}

export async function signoutEverywhere(): Promise<void> {
  try {
    await authFetch(`${API_BASE}/api/auth/signout-all`, { method: 'POST' });
  } finally {
    clearAccessToken();
  }
}

// ============================================================================
// Current user
// ============================================================================

export async function fetchCurrentUser(): Promise<User | null> {
  const res = await authFetch(`${API_BASE}/api/auth/me`);
  if (!res.ok) return null;
  return (await res.json()) as User;
}

/** Restore a session on page load. Returns null when not signed in. */
export async function bootstrapSession(): Promise<User | null> {
  const token = accessToken ?? (await refresh());
  if (!token) return null;
  return fetchCurrentUser();
}

// ============================================================================
// Google OAuth
// ============================================================================

export function signInWithGoogle(next: string = window.location.pathname): void {
  window.location.href = `${API_BASE}/api/auth/google?next=${encodeURIComponent(next)}`;
}

/**
 * Finish an OAuth sign-in on the /auth/callback route.
 *
 * There is no token in the URL to read — the server already set the refresh
 * cookie, so this is just a normal refresh. Anything that parses an
 * `access_token` query parameter is reading a credential out of the address
 * bar, where it has already been written to history and the Referer header.
 */
export async function completeOAuthLogin(): Promise<User | null> {
  const token = await refresh();
  if (!token) return null;
  return fetchCurrentUser();
}

// ============================================================================
// Authenticated fetch
// ============================================================================

/**
 * fetch() that attaches the access token and recovers from one expiry.
 *
 * Retries at most once. A second 401 after a successful refresh means the
 * server is rejecting a valid token, and retrying that in a loop just turns an
 * authorisation problem into an outage.
 */
export async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const send = (token: string | null): Promise<Response> => {
    const headers = new Headers(options.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return fetch(url, { ...options, headers, credentials: 'include' });
  };

  const res = await send(accessToken);
  if (res.status !== 401) return res;

  const renewed = await refresh();
  if (!renewed) return res;
  return send(renewed);
}
