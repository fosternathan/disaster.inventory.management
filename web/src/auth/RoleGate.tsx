import type { ReactNode } from 'react';
import { useAuth, type Role } from './AuthContext';

interface RoleGateProps {
  allow: Role[];
  children: ReactNode;
  fallback?: ReactNode;
}

/** Renders children only if the current dev-stub role is in `allow`. */
export function RoleGate({ allow, children, fallback = null }: RoleGateProps) {
  const { user } = useAuth();
  return allow.includes(user.role) ? <>{children}</> : <>{fallback}</>;
}
