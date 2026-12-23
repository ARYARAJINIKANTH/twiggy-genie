import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { ChevronDown, FlaskConical, MapPin, Menu, ShoppingCart, Sparkles, User, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2.5 shrink-0">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#e4572e] text-white shadow-sm">
        <Sparkles className="h-5 w-5" strokeWidth={2.2} />
      </span>
      <span className="leading-none">
        <span className={`block text-[17px] font-extrabold tracking-tight ${light ? 'text-white' : 'text-stone-900'}`}>
          Twiggy<span className="text-[#e4572e]">Genie</span>
        </span>
        <span className={`mt-0.5 block text-[10px] font-semibold uppercase tracking-[0.14em] ${light ? 'text-stone-300' : 'text-stone-500'}`}>
          Intelligence behind every order
        </span>
      </span>
    </Link>
  );
}

export default function Layout() {
  const { user, cart, logout } = useAuth();
  const navigate = useNavigate();
  const [cities, setCities] = useState<string[]>([]);
  const [city, setCity] = useState(() => localStorage.getItem('twiggy_city') || 'Chennai');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenu, setUserMenu] = useState(false);

  useEffect(() => {
    api
      .meta()
      .then((m) => setCities(m.cities))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (user?.city && user.city !== city) setCity(user.city);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.city]);

  const pickCity = async (c: string) => {
    setCity(c);
    localStorage.setItem('twiggy_city', c);
    if (user) {
      try {
        await api.updateMe({ city: c });
      } catch {
        /* profile sync is best-effort here */
      }
    }
  };

  const navLink = ({ isActive }: { isActive: boolean }) =>
    `rounded-full px-3.5 py-2 text-sm font-semibold transition ${
      isActive ? 'bg-stone-900 text-white' : 'text-stone-700 hover:bg-stone-200/70'
    }`;

  const cartCount = cart?.item_count ?? 0;

  return (
    <div className="flex min-h-screen flex-col bg-[#faf6ef]">
      {/* ------------ header ------------ */}
      <header className="sticky top-0 z-40 border-b border-stone-200/80 bg-[#faf6ef]/95 backdrop-blur">
        <div className="mx-auto flex h-[68px] max-w-7xl items-center gap-3 px-4 sm:px-6">
          <Logo />

          <div className="relative ml-2 hidden lg:block">
            <MapPin className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#e4572e]" />
            <select
              value={city}
              onChange={(e) => pickCity(e.target.value)}
              className="appearance-none rounded-full border border-stone-300 bg-white py-2 pl-8 pr-8 text-sm font-semibold text-stone-800 outline-none focus:border-[#e4572e]"
              aria-label="Delivery city"
            >
              {(cities.length ? cities : ['Chennai', 'Coimbatore', 'Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad']).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500" />
          </div>

          <nav className="ml-auto hidden items-center gap-1 md:flex">
            <NavLink to="/explore" className={navLink}>
              Explore
            </NavLink>
            <NavLink to="/explore?open_only=true" className={navLink}>
              Offers
            </NavLink>
            <NavLink to="/orders" className={navLink}>
              Orders
            </NavLink>
            <NavLink to="/genie" className={navLink}>
              Genie
            </NavLink>
            <NavLink to="/lab" className={navLink}>
              <span className="inline-flex items-center gap-1.5">
                <FlaskConical className="h-4 w-4" /> Genie Lab
              </span>
            </NavLink>
          </nav>

          <div className="ml-auto flex items-center gap-2 md:ml-2">
            <button
              onClick={() => navigate('/cart')}
              className="relative flex h-10 w-10 items-center justify-center rounded-full border border-stone-300 bg-white text-stone-800 transition hover:border-[#e4572e] hover:text-[#e4572e]"
              aria-label="Cart"
            >
              <ShoppingCart className="h-5 w-5" />
              {cartCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#e4572e] px-1 text-[11px] font-bold text-white">
                  {cartCount}
                </span>
              )}
            </button>

            {user ? (
              <div className="relative">
                <button
                  onClick={() => setUserMenu((v) => !v)}
                  className="flex h-10 items-center gap-2 rounded-full border border-stone-300 bg-white pl-3 pr-2.5 text-sm font-semibold text-stone-800 hover:border-[#e4572e]"
                >
                  <User className="h-4 w-4 text-[#1e5631]" />
                  <span className="hidden max-w-24 truncate sm:block">{user.name || 'Account'}</span>
                  <ChevronDown className="h-4 w-4 text-stone-500" />
                </button>
                {userMenu && (
                  <div className="absolute right-0 top-12 w-52 rounded-2xl border border-stone-200 bg-white p-2 shadow-xl">
                    <div className="px-3 py-2">
                      <p className="truncate text-sm font-bold text-stone-900">{user.name}</p>
                      <p className="truncate text-xs text-stone-500">{user.email}</p>
                      <p className="mt-1 text-xs font-semibold capitalize text-[#1e5631]">
                        {user.diet} · budget ₹{user.default_budget}
                      </p>
                    </div>
                    <button
                      className="block w-full rounded-xl px-3 py-2 text-left text-sm font-semibold text-stone-700 hover:bg-stone-100"
                      onClick={() => {
                        setUserMenu(false);
                        navigate('/profile');
                      }}
                    >
                      My profile &amp; safety
                    </button>
                    <button
                      className="block w-full rounded-xl px-3 py-2 text-left text-sm font-semibold text-stone-700 hover:bg-stone-100"
                      onClick={() => {
                        setUserMenu(false);
                        navigate('/orders');
                      }}
                    >
                      My orders
                    </button>
                    <button
                      className="block w-full rounded-xl px-3 py-2 text-left text-sm font-semibold text-red-600 hover:bg-red-50"
                      onClick={() => {
                        setUserMenu(false);
                        logout();
                        navigate('/');
                      }}
                    >
                      Log out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={() => navigate('/login')}
                className="flex h-10 items-center gap-2 rounded-full bg-stone-900 px-4 text-sm font-bold text-white transition hover:bg-[#e4572e]"
              >
                <User className="h-4 w-4" /> Log in
              </button>
            )}

            <button
              className="flex h-10 w-10 items-center justify-center rounded-full border border-stone-300 bg-white md:hidden"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Menu"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav className="border-t border-stone-200 bg-white px-4 py-3 md:hidden">
            <div className="grid grid-cols-2 gap-2">
              {[
                ['/explore', 'Explore'],
                ['/orders', 'Orders'],
                ['/genie', 'Ask Genie'],
                ['/lab', 'Genie Lab'],
                ['/cart', 'Cart'],
                ['/profile', 'Profile'],
              ].map(([to, label]) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl bg-[#faf6ef] px-4 py-3 text-sm font-bold text-stone-800"
                >
                  {label}
                </NavLink>
              ))}
            </div>
            <label className="mt-3 block text-xs font-bold uppercase tracking-wide text-stone-500">
              Delivery city
              <select
                value={city}
                onChange={(e) => pickCity(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm font-semibold"
              >
                {(cities.length ? cities : ['Chennai', 'Coimbatore', 'Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad']).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </nav>
        )}
      </header>

      {/* ------------ page ------------ */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* ------------ footer ------------ */}
      <footer className="bg-[#143d23] text-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-4">
          <div>
            <Logo light />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-stone-300">
              Good food. Great mood. An intelligent food commerce platform where dietary safety, allergens and
              budgets are enforced by backend code — not just promised by AI.
            </p>
          </div>
          <div>
            <h4 className="text-sm font-bold uppercase tracking-wider text-stone-200">Order</h4>
            <ul className="mt-3 space-y-2 text-sm text-stone-300">
              <li><Link className="hover:text-white" to="/explore">Explore restaurants</Link></li>
              <li><Link className="hover:text-white" to="/genie">Ask Genie</Link></li>
              <li><Link className="hover:text-white" to="/cart">Your cart</Link></li>
              <li><Link className="hover:text-white" to="/orders">Track orders</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-sm font-bold uppercase tracking-wider text-stone-200">Trust &amp; safety</h4>
            <ul className="mt-3 space-y-2 text-sm text-stone-300">
              <li>Diet &amp; allergen guardrails in backend code</li>
              <li>Single-use order confirmations</li>
              <li>Closed restaurants never accept orders</li>
              <li>Every cart belongs to its owner</li>
            </ul>
          </div>
          <div>
            <h4 className="text-sm font-bold uppercase tracking-wider text-stone-200">Developers</h4>
            <ul className="mt-3 space-y-2 text-sm text-stone-300">
              <li><Link className="hover:text-white" to="/lab">Genie Lab traces</Link></li>
              <li>Remote MCP server at <span className="font-mono text-white">/mcp</span></li>
              <li>Bearer-token authenticated tools</li>
              <li><a className="hover:text-white" href="/docs" target="_blank" rel="noreferrer">API docs</a></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-stone-400 sm:px-6">
            <span>© 2026 Twiggy Genie. Intelligence behind every order.</span>
            <span>120 restaurants · 3,000 dishes · Genie Match ranking</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
