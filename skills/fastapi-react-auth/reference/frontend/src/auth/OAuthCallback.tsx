import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { useAuth } from './AuthContext';
import { completeOAuthLogin } from '../services/auth';

/**
 * Landing route for the OAuth redirect. Mount at `/auth/callback`.
 *
 * There is no token in the URL to parse. The backend has already set the
 * refresh cookie, so this route just exchanges it for an access token and gets
 * out of the way — which is the whole reason the token is not in the query
 * string where history, Referer headers and proxy logs would keep a copy.
 */
export const OAuthCallback: React.FC = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const [failed, setFailed] = useState(false);
  // React 18 StrictMode mounts effects twice in development. Without this the
  // second run fires a concurrent refresh, which the server reads as a replay.
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const providerError = params.get('error');
    if (providerError) {
      setFailed(true);
      return;
    }

    const destination = params.get('next') || '/';

    completeOAuthLogin().then((user) => {
      if (!user) {
        setFailed(true);
        return;
      }
      setUser(user);
      // replace, so Back does not return to this transient route.
      navigate(destination, { replace: true });
    });
  }, [params, navigate, setUser]);

  if (failed) {
    return (
      <div role="alert">
        <p>We could not complete your sign-in.</p>
        <button type="button" onClick={() => navigate('/login', { replace: true })}>
          Back to sign in
        </button>
      </div>
    );
  }

  return <p>Signing you in…</p>;
};

export default OAuthCallback;
