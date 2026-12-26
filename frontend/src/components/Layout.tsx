import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, FlaskConical, MapPin, Menu, Search, ShoppingCart, Sparkles, User, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import ThemeSwitcher from './ThemeSwitcher';

export function Logo({ light = false }: { light?: boolean }) {
  const { user } = useAuth();
  return (
    <Link to={user ? '/app' : '/'} className="flex items-center gap-2.5 shrink-0" aria-label="Twiggy Genie home">
      <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#153c32] text-[#ff6b35] shadow-md shadow-[#153c32]/20">
        <Sparkles className="h-5 w-5" strokeWidth={2.2} />
      </span>
      <span className="leading-none">
        <span className={`block text-[17px] font-extrabold tracking-tight ${light ? 'text-white' : 'tg-ink'}`}>
          Twiggy<span className="text-[#ff6b35]">Genie</span>
        </span>
        <span className={`mt-0.5 block text-[9px] font-bold uppercase tracking-[0.18em] ${light ? 'text-stone-300' : 'tg-muted'}`}>
          Intelligence behind every order
        </span>
      </span>
    </Link>
  );
}

const NAV = [
  { to: '/app', label: 'Home', end: true },
  { to: '/explore', label: 'Explore', end: false },
  { to: '/genie', label: 'Genie AI', end: false },
  { to: '/orders', label: 'My Orders', end: false },
  { to: '/lab', label: 'Genie Lab', end: false },
];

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
    `rounded-full px-3.5 py-2 text-sm font-semibold transition-all duration-200 ${
      isActive
        ? 'bg-[#153c32] text-white shadow-md shadow-[#153c32]/25'
        : 'tg-ink2 hover:bg-[var(--bg-soft)] hover:text-[#153c32]'
    }`;

  const cartCount = cart?.item_count ?? 0;

  return (
    <div className="flex min-h-screen flex-col tg-bg">
      {/* ------------ floating header ------------ */}
      <header className="sticky top-0 z-40 px-3 pt-3 sm:px-5">
        <div className="glass mx-auto flex h-[64px] max-w-7xl items-center gap-3 rounded-[20px] border border-white/70 px-3 shadow-[0_10px_36px_-14px_rgba(21,60,50,0.35)] ring-1 ring-[var(--border)] sm:px-4">
          <Logo />

          <div className="relative ml-1 hidden lg:block">
            <MapPin className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#ff6b35]" />
            <select
              value={city}
              onChange={(e) => pickCity(e.target.value)}
              className="appearance-none rounded-full border tg-border tg-surface80 py-2 pl-8 pr-8 text-sm font-semibold tg-ink outline-none transition hover:border-[#ff6b35]/60 focus:border-[#ff6b35]"
              aria-label="Delivery city"
            >
              {(cities.length ? cities : ['Chennai', 'Coimbatore', 'Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad']).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 tg-muted" />
          </div>

          <nav className="ml-auto hidden items-center gap-1 md:flex" aria-label="Primary">
            {NAV.map((item) => (
              <NavLink key={item.label} to={item.to} end={item.end} className={navLink}>
                {item.label === 'Genie Lab' ? (
                  <span className="inline-flex items-center gap-1.5">
                    <FlaskConical className="h-4 w-4" /> Genie Lab
                  </span>
                ) : (
                  item.label
                )}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2 md:ml-2">
            <motion.button
              whileTap={{ scale: 0.92 }}
              onClick={() => navigate('/cart')}
              className="relative flex h-10 w-10 items-center justify-center rounded-full border tg-border tg-surface tg-ink shadow-sm transition hover:border-[#ff6b35] hover:text-[var(--brand-dark)]"
              aria-label={`Cart, ${cartCount} item${cartCount === 1 ? '' : 's'}`}
            >
              <ShoppingCart className="h-5 w-5" />
              <AnimatePresence>
                {cartCount > 0 && (
                  <motion.span
                    key={cartCount}
                    initial={{ scale: 0.4, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.4, opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 18 }}
                    className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#ff6b35] px-1 text-[11px] font-extrabold text-white shadow"
                  >
                    {cartCount}
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.button>

            <Link
              to="/explore"
              className="tg-surface tg-border tg-ink2 hidden h-10 w-10 items-center justify-center rounded-full border shadow-sm transition hover:border-[#ff6b35] hover:text-[var(--brand-dark)] sm:flex"
              aria-label="Search restaurants and dishes"
              title="Search"
            >
              <Search className="h-5 w-5" />
            </Link>

            <ThemeSwitcher compact />

            {user ? (
              <div className="relative">
                <button
                  onClick={() => setUserMenu((v) => !v)}
                  className="flex h-10 items-center gap-2 rounded-full border tg-border tg-surface pl-3 pr-2.5 text-sm font-semibold tg-ink shadow-sm transition hover:border-[#ff6b35]/70"
                  aria-haspopup="menu"
                  aria-expanded={userMenu}
                >
                  <User className="h-4 w-4 text-[#153c32]" />
                  <span className="hidden max-w-24 truncate sm:block">{user.name || 'Account'}</span>
                  <ChevronDown className="h-4 w-4 tg-muted" />
                </button>
                <AnimatePresence>
                  {userMenu && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.98 }}
                      transition={{ duration: 0.18 }}
                      className="absolute right-0 top-12 w-56 rounded-2xl border tg-border tg-surface p-2 shadow-2xl"
                      role="menu"
                    >
                      <div className="px-3 py-2">
                        <p className="truncate text-sm font-bold tg-ink">{user.name}</p>
                        <p className="truncate text-xs tg-muted">{user.email}</p>
                        <p className="mt-1 text-xs font-semibold capitalize text-[#153c32]">
                          {user.diet} · budget ₹{user.default_budget}
                        </p>
                      </div>
                      <button
                        className="block w-full rounded-xl px-3 py-2 text-left text-sm font-semibold tg-ink2 transition hover:bg-[var(--bg-soft)]"
                        onClick={() => {
                          setUserMenu(false);
                          navigate('/profile');
                        }}
                      >
                        My profile &amp; safety
                      </button>
                      <button
                        className="block w-full rounded-xl px-3 py-2 text-left text-sm font-semibold tg-ink2 transition hover:bg-[var(--bg-soft)]"
                        onClick={() => {
                          setUserMenu(false);
                          navigate('/orders');
                        }}
                      >
                        My orders
                      </button>
                      <button
                        className="block w-full rounded-xl px-3 py-2 text-left text-sm font-semibold text-red-600 transition hover:bg-red-50"
                        onClick={() => {
                          setUserMenu(false);
                          logout();
                          navigate('/');
                        }}
                      >
                        Log out
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ) : (
              <motion.button
                whileTap={{ scale: 0.96 }}
                onClick={() => navigate('/login')}
                className="flex h-10 items-center gap-2 rounded-full bg-[#153c32] px-4 text-sm font-bold text-white shadow-md shadow-[#153c32]/25 transition hover:bg-[#ff6b35]"
              >
                <User className="h-4 w-4" /> Log in
              </motion.button>
            )}

            <button
              className="flex h-11 w-11 items-center justify-center rounded-full border tg-border tg-surface shadow-sm md:hidden"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Menu"
              aria-expanded={mobileOpen}
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {mobileOpen && (
            <motion.nav
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              className="glass mx-auto mt-2 max-w-7xl rounded-[20px] border border-white/70 p-3 shadow-xl ring-1 ring-[var(--border)] md:hidden"
              aria-label="Mobile"
            >
              <div className="grid grid-cols-2 gap-2">
                {[
                  ['/app', 'Home'],
                  ['/explore', 'Explore'],
                  ['/genie', 'Genie AI'],
                  ['/orders', 'My Orders'],
                  ['/lab', 'Genie Lab'],
                  ['/cart', 'Cart'],
                  ['/profile', 'Profile'],
                ].map(([to, label]) => (
                  <NavLink
                    key={label}
                    to={to}
                    end={to === '/app'}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `rounded-xl px-4 py-3 text-sm font-bold transition ${
                        isActive ? 'bg-[#153c32] text-white' : 'tg-surface80 tg-ink hover:bg-[var(--bg-soft)]'
                      }`
                    }
                  >
                    {label}
                  </NavLink>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between rounded-xl tg-chip px-4 py-3">
                <span className="text-xs font-extrabold uppercase tracking-wide tg-muted">Appearance</span>
                <ThemeSwitcher />
              </div>
              <label className="mt-3 block text-xs font-bold uppercase tracking-wide tg-muted">
                Delivery city
                <select
                  value={city}
                  onChange={(e) => pickCity(e.target.value)}
                  className="mt-1 w-full rounded-xl border tg-border tg-surface px-3 py-2.5 text-sm font-semibold"
                >
                  {(cities.length ? cities : ['Chennai', 'Coimbatore', 'Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad']).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            </motion.nav>
          )}
        </AnimatePresence>
      </header>

      {/* ------------ page ------------ */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* ------------ footer ------------ */}
      <footer className="texture-dots-light mt-4 bg-[#0e2c25] text-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-4">
          <div>
            <Logo light />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-stone-300">
              Good food. Great mood. An intelligent food commerce platform where dietary safety, allergens and
              budgets are enforced by backend code — not just promised by AI.
            </p>
            <p className="mt-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-[color-mix(in_srgb,var(--surface)_5%,transparent)] px-3 py-1.5 text-xs font-bold text-amber-100">
              <Sparkles className="h-3.5 w-3.5 text-[#ff6b35]" /> FastAPI · MCP · Trust Engine
            </p>
          </div>
          <div>
            <h4 className="text-sm font-bold uppercase tracking-wider text-amber-100/90">Order</h4>
            <ul className="mt-3 space-y-2 text-sm text-stone-300">
              <li><Link className="transition hover:text-white" to="/explore">Explore restaurants</Link></li>
              <li><Link className="transition hover:text-white" to="/genie">Ask Genie AI</Link></li>
              <li><Link className="transition hover:text-white" to="/cart">Your cart</Link></li>
              <li><Link className="transition hover:text-white" to="/orders">Track orders</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-sm font-bold uppercase tracking-wider text-amber-100/90">Trust &amp; safety</h4>
            <ul className="mt-3 space-y-2 text-sm text-stone-300">
              <li>Diet &amp; allergen guardrails in backend code</li>
              <li>Single-use order confirmations</li>
              <li>Closed restaurants never accept orders</li>
              <li>Every cart belongs to its owner</li>
            </ul>
          </div>
          <div>
            <h4 className="text-sm font-bold uppercase tracking-wider text-amber-100/90">Developers</h4>
            <ul className="mt-3 space-y-2 text-sm text-stone-300">
              <li><Link className="transition hover:text-white" to="/lab">Genie Lab traces</Link></li>
              <li>Remote MCP server at <span className="font-mono text-white">/mcp</span></li>
              <li>Bearer-token authenticated tools</li>
              <li><a className="transition hover:text-white" href="/docs" target="_blank" rel="noreferrer">API docs</a></li>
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
