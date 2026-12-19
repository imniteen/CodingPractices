import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { useAuth } from './AuthContext';

interface ProtectedRouteProps {
  /** Rendered while the session is being restored. */
  fallback?: React.ReactNode;
  /** Require a confirmed email address as well as a session. */
  requireVerifiedEmail?: boolean;
  children?: React.ReactNode;
}

/**
 * Route guard. Use as a layout route with <Outlet />, or wrap children.
 *
 * The `loading` branch is the important one: redirecting while the session is
 * still being restored bounces every signed-in user to /login on each reload,
 * and it is invisible in development where refresh() resolves instantly.
 *
 * This is a UX guard, not a security boundary — it only decides what renders.
 * Every protected route must also be protected server-side by
 * Depends(get_current_user).
 */
export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  fallback = null,
  requireVerifiedEmail = false,
  children,
}) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <>{fallback}</>;

  if (!user) {
    // Carry the attempted URL so sign-in can return the user to it.
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (requireVerifiedEmail && !user.email_verified) {
    return <Navigate to="/verify-email" replace />;
  }

  return <>{children ?? <Outlet />}</>;
};

export default ProtectedRoute;
