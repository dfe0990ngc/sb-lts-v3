import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { Loading } from '../components/ui';

export function RequireAuth({ children }) {
  const { user, loading } = useAuth(); const loc = useLocation();
  if (loading) return <Loading />;
  return user ? children : <Navigate to="/login" replace state={{ from: loc }} />;
}
export function RequireRole({ roles, children }) {
  const { role } = useAuth();
  return roles.includes(role) ? children : <p role="alert" className="err pad">You do not have access to this page.</p>;
}
