import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import Home from './pages/Home';
import Explore from './pages/Explore';
import MenuPage from './pages/Menu';
import AuthPage from './pages/Auth';
import GeniePage from './pages/Genie';
import CartPage from './pages/Cart';
import OrdersPage from './pages/Orders';
import ProfilePage from './pages/Profile';
import LabPage from './pages/Lab';
import { useAuth } from './context/AuthContext';

export default function App() {
  const { loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#fff9f0]">
        <p className="text-sm font-extrabold uppercase tracking-widest text-stone-400">Twiggy Genie</p>
      </div>
    );
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/explore" element={<Explore />} />
        <Route path="/restaurant/:id" element={<MenuPage />} />
        <Route path="/login" element={<AuthPage />} />
        <Route path="/genie" element={<GeniePage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/orders" element={<OrdersPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/lab" element={<LabPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
