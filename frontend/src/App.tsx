import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { ProtectedRoute, SessionLoadingScreen } from './components/ProtectedRoute';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { DashboardPage } from './pages/DashboardPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { MyBookingsPage } from './pages/MyBookingsPage';
import { ProfilePage } from './pages/ProfilePage';
import { RegisterPage } from './pages/RegisterPage';
import { getSafeRedirectPath } from './utils/navigation';

export function AppRoutes() {
  const { token, user, isInitializing, logoutReason, clearLogoutReason } = useAuth();
  const { pathname, search, state } = useLocation();

  useEffect(() => {
    if (pathname === '/' && logoutReason === 'manual') {
      clearLogoutReason?.();
    }
  }, [pathname, logoutReason, clearLogoutReason]);

  const stateFrom = (state as { from?: { pathname?: string; search?: string } } | null)?.from;
  const authRedirect = getSafeRedirectPath(search, user?.role, stateFrom);

  const loginElement = isInitializing ? (
    <SessionLoadingScreen />
  ) : token && user ? (
    <Navigate to={authRedirect} replace />
  ) : (
    <LoginPage />
  );

  const registerElement = isInitializing ? (
    <SessionLoadingScreen />
  ) : token && user ? (
    <Navigate to={authRedirect} replace />
  ) : (
    <RegisterPage />
  );

  const eventsElement = isInitializing ? (
    <SessionLoadingScreen />
  ) : token && user ? (
    <ProtectedRoute>
      <DashboardPage />
    </ProtectedRoute>
  ) : (
    <LandingPage eventsOnly />
  );

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <Routes>
        <Route path="/login" element={loginElement} />
        <Route path="/register" element={registerElement} />
        {/* Always display public landing page at root / rather than auto-redirecting */}
        <Route path="/" element={<LandingPage />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          }
        />
        <Route path="/events" element={eventsElement} />
        <Route
          path="/bookings"
          element={
            <ProtectedRoute>
              <MyBookingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <ProfilePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <ProtectedRoute adminOnly>
              <AdminDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
