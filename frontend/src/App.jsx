import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, homePathFor, useAuth } from './context/AuthContext.jsx';
import { RateProvider } from './context/RateContext.jsx';
import { NetworkProvider } from './context/NetworkContext.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import LoginPage from './pages/LoginPage.jsx';
import RateConfigPage from './pages/organizer/RateConfigPage.jsx';
import PosPage from './pages/entrepreneur/PosPage.jsx';
import InventoryPage from './pages/entrepreneur/InventoryPage.jsx';
import StandReportPage from './pages/entrepreneur/StandReportPage.jsx';
import DashboardPage from './pages/organizer/DashboardPage.jsx';
import StandsPage from './pages/organizer/StandsPage.jsx';
import RateStatusGate from './components/rate/RateStatusGate.jsx';
import CatalogPage from './pages/public/CatalogPage.jsx';

function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={user ? homePathFor(user) : '/login'} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <NetworkProvider>
        <RateProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/stand/:slug" element={<CatalogPage />} />

              <Route element={<ProtectedRoute role="emprendedor" />}>
                <Route path="/pos" element={<PosPage />} />
                <Route path="/inventory" element={<InventoryPage />} />
                <Route path="/reports" element={<StandReportPage />} />
              </Route>

              <Route element={<ProtectedRoute role="organizador" />}>
                <Route element={<RateStatusGate />}>
                  <Route path="/organizer" element={<DashboardPage />} />
                  <Route path="/organizer/rate" element={<RateConfigPage />} />
                  <Route path="/organizer/stands" element={<StandsPage />} />
                </Route>
              </Route>

              <Route path="*" element={<HomeRedirect />} />
            </Routes>
          </BrowserRouter>
        </RateProvider>
      </NetworkProvider>
    </AuthProvider>
  );
}
