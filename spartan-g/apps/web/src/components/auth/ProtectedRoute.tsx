import { Navigate } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { LoadingScreen } from "../ui/LoadingScreen";
import type { Role } from "@spartan-g/shared-types";
import type { ReactNode } from "react";

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles: Role[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { user, status } = useAuth();

  // Still loading auth state
  if (status === "idle" || status === "loading") {
    return <LoadingScreen />;
  }

  // Not authenticated
  if (status === "unauthenticated" || !user) {
    return <Navigate to="/login" replace />;
  }

  // Wrong role — redirect to their correct dashboard
  if (!allowedRoles.includes(user.role)) {
    const redirectMap: Record<Role, string> = {
      student: "/student/dashboard",
      facilitator: "/facilitator/dashboard",
      super_admin: "/admin/dashboard",
    };
    return <Navigate to={redirectMap[user.role] ?? '/login'} replace />;
  }

  return <>{children}</>;
}
