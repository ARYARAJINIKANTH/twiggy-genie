import { wakeBackend } from './services/api';
import { useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import Welcome from './pages/Welcome';
import Home from './pages/Home';
import Explore from './pages/Explore';
import MenuPage from './pages/Menu';
import AuthPage from './pages/Auth';
import OnboardingPage from './pages/Onboarding';
import GeniePage from './pages/Genie';
import CartPage from './pages/Cart';
import OrdersPage from './pages/Orders';
import ProfilePage from './pages/Profile';
import LabPage from './pages/Lab';
import { useAuth } from './context/AuthContext';

function Splash() {
  return (
    <div className="tg-bg flex min-h-screen items-center justify-center">
      <p className="text-sm font-extrabold uppercase tracking-widest tg-faint">Twiggy Genie</p>
    </div>
  );
}

/** First visit → cinematic welcome. Signed-in users land directly in the app. */
function RootGate() {
  const { user, loading } = useAuth();
  if (loading) return <Splash />;
  return user ? <Navigate to="/app" replace /> : <Welcome />;
}

/** Private application pages require authentication; guests are sent to log
 *  in with their intended destination preserved in `next`. */
function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <Splash />;
  if (!user) {
    const next = encodeURIComponent(loc.pathname + loc.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  return <>{children}</>;
}

export default function App() {
  // Wake a sleeping free-tier backend immediately so first actions don't hit a 502.
  useEffect(() => { wakeBackend(); }, []);

  return (
    <Routes>
      <Route path="/" element={<RootGate />} />
      <Route path="/welcome" element={<RootGate />} />
      <Route path="/login" element={<AuthPage />} />
      <Route path="/onboarding" element={<OnboardingPage />} />

      <Route element={<Layout />}>
        <Route path="/app" element={<RequireAuth><Home /></RequireAuth>} />
        <Route path="/explore" element={<RequireAuth><Explore /></RequireAuth>} />
        <Route path="/restaurant/:id" element={<RequireAuth><MenuPage /></RequireAuth>} />
        <Route path="/genie" element={<RequireAuth><GeniePage /></RequireAuth>} />
        <Route path="/cart" element={<RequireAuth><CartPage /></RequireAuth>} />
        <Route path="/orders" element={<RequireAuth><OrdersPage /></RequireAuth>} />
        <Route path="/profile" element={<RequireAuth><ProfilePage /></RequireAuth>} />
        <Route path="/lab" element={<RequireAuth><LabPage /></RequireAuth>} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
