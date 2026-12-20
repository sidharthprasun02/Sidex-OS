import { useContext } from "react";
import { Navigate } from "react-router-dom";
import { AuthContext } from "./Context/session";

const ProtectedRoute = ({ children }) => {
  const { auth } = useContext(AuthContext);

  if (!auth?.token) {
    return <Navigate to="/login" />;
  }

  return children;
};

export default ProtectedRoute;
