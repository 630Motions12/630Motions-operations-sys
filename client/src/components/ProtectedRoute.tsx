import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Loader } from './ui';

export function FullPageLoader() {
  return (
    <div className="full-page-loader">
      <Loader label="Preparing your workspace…" />
    </div>
  );
}

export function ProtectedRoute({ requirePasswordChange = true }: { requirePasswordChange?: boolean }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  if (requirePasswordChange && user.mustChangePassword) return <Navigate to="/change-password" replace />;
  return <Outlet />;
}

export function RoleRoute({ role }: { role: 'admin' | 'manager' }) {
  const { isAdmin, isManager } = useAuth();
  if (role === 'admin' ? !isAdmin : !isManager) return <Navigate to="/" replace />;
  return <Outlet />;
}
