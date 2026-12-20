import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { EmptyState } from "../components/ui";
export default function ProtectedRoute({ roles, resource, allowTemporary = false }) {
  const { user, can } = useAuth();
  if (!user) return <Navigate replace to="/login" />;
  if (user.mustChangePassword && !allowTemporary) return <Navigate replace to="/change-password" />;
  if ((roles && !roles.includes(user.role)) || (resource && !can("read", resource)))
    return (
      <EmptyState title="Access restricted">
        Your account does not have permission for this page.
      </EmptyState>
    );
  return <Outlet />;
}
