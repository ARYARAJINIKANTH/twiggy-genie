import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, getToken, setToken, type Cart, type UserProfile } from '../services/api';

interface AuthState {
  user: UserProfile | null;
  cart: Cart | null;
  loading: boolean;
  login: (email: string, password: string, remember?: boolean) => Promise<UserProfile>;
  signup: (body: Record<string, unknown>, remember?: boolean) => Promise<UserProfile>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  refreshCart: () => Promise<void>;
  setCart: (c: Cart) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      return;
    }
    try {
      setUser(await api.me());
    } catch {
      setToken(null);
      setUser(null);
    }
  }, []);

  const refreshCart = useCallback(async () => {
    if (!getToken()) {
      setCart(null);
      return;
    }
    try {
      setCart(await api.cart());
    } catch {
      setCart(null);
    }
  }, []);

  useEffect(() => {
    (async () => {
      await refreshUser();
      await refreshCart();
      setLoading(false);
    })();
  }, [refreshUser, refreshCart]);

  const login = async (email: string, password: string, remember = true): Promise<UserProfile> => {
    const res = await api.login(email, password);
    setToken(res.access_token, remember);
    setUser(res.user);
    await refreshCart();
    return res.user;
  };

  const signup = async (body: Record<string, unknown>, remember = true): Promise<UserProfile> => {
    const res = await api.signup(body);
    setToken(res.access_token, remember);
    setUser(res.user);
    await refreshCart();
    return res.user;
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    setCart(null);
  };

  return (
    <AuthContext.Provider value={{ user, cart, loading, login, signup, logout, refreshUser, refreshCart, setCart }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
