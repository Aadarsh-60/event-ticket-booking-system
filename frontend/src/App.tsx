import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { DashboardPage } from './pages/DashboardPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { MyBookingsPage } from './pages/MyBookingsPage';
import { ProfilePage } from './pages/ProfilePage';
import { RegisterPage } from './pages/RegisterPage';

function AppRoutes() {
  const { token, user } = useAuth();
  const { search } = useLocation();

  const homeElement = !token ? (
    <LandingPage />
  ) : user?.role === 'admin' ? (
    <Navigate to="/admin" replace />
  ) : (
    <ProtectedRoute>
      <DashboardPage />
    </ProtectedRoute>
  );

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <Routes>
        <Route
          path="/login"
          element={token ? <Navigate to={`/${search}`} replace /> : <LoginPage />}
        />
        <Route
          path="/register"
          element={token ? <Navigate to={`/${search}`} replace /> : <RegisterPage />}
        />
        <Route path="/" element={homeElement} />
        <Route
          path="/events"
          element={token ? <ProtectedRoute><DashboardPage /></ProtectedRoute> : <LandingPage eventsOnly />}
        />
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
