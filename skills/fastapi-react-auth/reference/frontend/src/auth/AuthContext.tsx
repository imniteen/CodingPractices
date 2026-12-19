import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  User,
  bootstrapSession,
  clearAccessToken,
  nextRefreshDelayMs,
  refresh,
  signin as apiSignin,
  signout as apiSignout,
  signoutEverywhere as apiSignoutEverywhere,
  signup as apiSignup,
  signInWithGoogle as apiSignInWithGoogle,
} from '../services/auth';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  error: string | null;
  isAuthenticated: boolean;
  signup: (email: string, password: string, fullName: string) => Promise<void>;
  signin: (email: string, password: string) => Promise<void>;
  signout: () => Promise<void>;
  signoutEverywhere: () => Promise<void>;
  signInWithGoogle: (next?: string) => void;
  setUser: (user: User | null) => void;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  // Starts true so guarded routes render a spinner rather than briefly
  // redirecting a signed-in user to the login page on every reload.
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // One bootstrap, once. Two mount effects both calling this is a common
  // accident and it doubles every page load — and with rotating refresh tokens
  // the second call can look like a replay.
  useEffect(() => {
    let cancelled = false;

    bootstrapSession()
      .then((restored) => {
        if (!cancelled) setUser(restored);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Renew ahead of expiry, timed off the server's expires_in rather than a
  // hardcoded interval — otherwise changing ACCESS_TOKEN_EXPIRE_MINUTES on the
  // backend silently breaks the frontend.
  useEffect(() => {
    if (!user) return undefined;

    let cancelled = false;

    const scheduleNext = () => {
      if (cancelled) return;
      refreshTimer.current = setTimeout(async () => {
        const token = await refresh();
        if (cancelled) return;
        if (!token) {
          setUser(null);
          return;
        }
        scheduleNext();
      }, nextRefreshDelayMs());
    };

    scheduleNext();

    return () => {
      cancelled = true;
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
    };
  }, [user]);

  const run = useCallback(async (action: () => Promise<User>) => {
    setError(null);
    setLoading(true);
    try {
      setUser(await action());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const signup = useCallback(
    async (email: string, password: string, fullName: string) => {
      await run(async () => (await apiSignup(email, password, fullName)).user);
    },
    [run]
  );

  const signin = useCallback(
    async (email: string, password: string) => {
      await run(async () => (await apiSignin(email, password)).user);
    },
    [run]
  );

  const signout = useCallback(async () => {
    await apiSignout();
    setUser(null);
  }, []);

  const signoutEverywhere = useCallback(async () => {
    await apiSignoutEverywhere();
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      error,
      isAuthenticated: user !== null,
      signup,
      signin,
      signout,
      signoutEverywhere,
      signInWithGoogle: apiSignInWithGoogle,
      setUser,
      clearError: () => setError(null),
    }),
    [user, loading, error, signup, signin, signout, signoutEverywhere]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (ctx === undefined) {
    throw new Error('useAuth must be used inside an <AuthProvider>');
  }
  return ctx;
}

/** Escape hatch for non-React code that needs to drop the session. */
export const forceSignOut = clearAccessToken;
