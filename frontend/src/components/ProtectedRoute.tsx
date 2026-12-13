import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '../context/AuthContext';

export function SessionLoadingScreen() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[60vh] items-center justify-center px-4 text-sm font-medium text-slate-600"
    >
      Verifying your session...
    </div>
  );
}

export function ProtectedRoute({
  children,
  adminOnly = false,
}: {
  children: ReactNode;
  adminOnly?: boolean;
}) {
  const { user, token, isInitializing, logoutReason } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return <SessionLoadingScreen />;
  }

  if (!token || !user) {
    if (logoutReason === 'manual') {
      return <Navigate to="/" replace />;
    }
    const intendedPath = `${location.pathname}${location.search}`;
    const params = new URLSearchParams();
    if (intendedPath && intendedPath !== '/') {
      params.set('redirect', intendedPath);
    }
    const target = params.toString() ? `/login?${params.toString()}` : '/login';
    return <Navigate to={target} replace state={{ from: location }} />;
  }

  if (adminOnly && user.role !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}
