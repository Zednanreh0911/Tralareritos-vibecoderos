import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { homePathFor, useAuth } from '../context/AuthContext.jsx';
import Navbar from './Navbar.jsx';
import SyncPanel from './offline/SyncPanel.jsx';

// Protege un grupo de rutas por rol y les pone el Navbar.
export default function ProtectedRoute({ role }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (!user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <Navigate to={homePathFor(user)} replace />;

  return (
    <>
      <Navbar />
      <main key={pathname} className="anim-fade mx-auto max-w-7xl px-4 py-6">
        <Outlet />
      </main>
      <SyncPanel />
    </>
  );
}
