import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import Login from './pages/Login.jsx';
import UserDashboard from './pages/UserDashboard.jsx';
import MentorDashboard from './pages/MentorDashboard.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';

// RBAC on the frontend is purely a UX convenience (hide/redirect away from
// screens a role shouldn't see) — the REAL enforcement is server-side via
// requireRole() middleware. Never trust this layer alone.
function RoleRoute({ allow, children }) {
  const { user, loading } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (!allow.includes(user.role)) return <Navigate to={`/${user.role}`} replace />;
  return children;
}

function FullPageSpinner() {
  return (
    <div className="h-screen flex items-center justify-center text-gray-400">
      Loading…
    </div>
  );
}

export default function App() {
  const { user, loading } = useAuth();

  if (loading) return <FullPageSpinner />;

  return (
    <Routes>
      <Route
        path="/login"
        element={user ? <Navigate to={`/${user.role}`} replace /> : <Login />}
      />
      <Route
        path="/user"
        element={
          <RoleRoute allow={['user']}>
            <UserDashboard />
          </RoleRoute>
        }
      />
      <Route
        path="/mentor"
        element={
          <RoleRoute allow={['mentor']}>
            <MentorDashboard />
          </RoleRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <RoleRoute allow={['admin']}>
            <AdminDashboard />
          </RoleRoute>
        }
      />
      <Route path="*" element={<Navigate to={user ? `/${user.role}` : '/login'} replace />} />
    </Routes>
  );
}
