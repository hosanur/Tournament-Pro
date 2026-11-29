import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/store/AuthProvider';
import { LoadingScreen } from '@/components/ui/Feedback';
import type { AppRole, Permission } from '@/types';

export function RequireAuth({
  children,
  permission,
  roles,
}: {
  children: ReactNode;
  permission?: Permission;
  roles?: readonly AppRole[];
}) {
  const { loading, isAuthenticated, profile, can, role } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingScreen />;

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  }

  if (profile?.status === 'pending') {
    return <Navigate to="/pending" state={{ reason: 'Your account is waiting for approval.' }} replace />;
  }

  if (profile?.status !== 'active') {
    return <Navigate to="/forbidden" state={{ reason: 'Your account is not active.' }} replace />;
  }

  if (permission && !can(permission)) {
    return <Navigate to="/forbidden" state={{ reason: `You need “${permission}” access to open this page.` }} replace />;
  }

  if (roles && role && !roles.includes(role)) {
    return <Navigate to="/forbidden" state={{ reason: 'Your role cannot open this page.' }} replace />;
  }

  return <>{children}</>;
}

export function PermissionGate({
  permission,
  children,
  fallback = null,
}: {
  permission: Permission;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const { can, loading } = useAuth();
  if (loading || !can(permission)) return <>{fallback}</>;
  return <>{children}</>;
}
