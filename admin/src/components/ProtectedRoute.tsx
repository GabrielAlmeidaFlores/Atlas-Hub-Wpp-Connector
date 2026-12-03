import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '@/lib/auth/AuthContext';
import { PageSpinner } from '@/components/ui/spinner';

export function ProtectedRoute() {
  const { session, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <PageSpinner />
      </div>
    );
  }
  if (session === null) {
    return <Navigate to="/login" replace />;
  }
  return <Outlet />;
}
