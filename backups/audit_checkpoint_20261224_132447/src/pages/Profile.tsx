import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Moon, Palette, ShieldCheck, Sparkles, Sun, WandSparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, ApiError, rs, type Order } from '../services/api';
import { motion } from 'framer-motion';
import { Eyebrow, Reveal } from '../components/ui';
import { useTheme, type ThemeName } from '../context/ThemeContext';

const DIET_OPTIONS = [
  ['veg', 'Vegetarian'],
  ['jain', 'Jain'],
  ['eggetarian', 'Eggetarian'],
  ['nonveg', 'Non-vegetarian'],
] as const;

export default function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [diet, setDiet] = useState('veg');
  const [allergensText, setAllergensText] = useState('');
  const [budget, setBudget] = useState('500');
  const [cuisine, setCuisine] = useState('');
  const [spice, setSpice] = useState('');
  const [message, setMessage] = useState('');
  const [orders, setOrders] = useState<Order[]>([]);

  useEffect(() => {
    if (!user) return;
    setName(user.name);
    setAddress(user.address);
    setCity(user.city);
    setDiet(user.diet);
    setAllergensText((user.allergens || []).join(', '));
    setBudget(String(user.default_budget));
    setCuisine(user.preferred_cuisine || '');
    setSpice(user.preferred_spice || '');
    api.orders().then((r) => setOrders(r.orders.slice(0, 5))).catch(() => undefined);
  }, [user]);

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
        <h1 className="font-display text-3xl font-bold">Log in to manage your profile</h1>
        <Link to="/login" className="mt-5 inline-block rounded-full bg-[#ff6b35] px-6 py-3 text-sm font-bold text-white shadow-lg shadow-[#ff6b35]/30 transition hover:bg-[#e4572e]">
          Log in
        </Link>
      </div>
    );
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    try {
      await api.updateMe({
        name,
        address,
        city,
        diet,
        allergens: allergensText.split(',').map((s) => s.trim()).filter(Boolean),
        default_budget: Number(budget) || 500,
        preferred_cuisine: cuisine,
        preferred_spice: spice,
      });
      await refreshUser();
      localStorage.setItem('twiggy_city', city);
      setMessage('Profile saved. Genie and search will use these safety preferences immediately.');
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : 'Could not save your profile.');
    }
  };

  const inputCls =
    'w-full rounded-xl border tg-borders tg-surface px-3.5 py-3 text-[15px] font-medium shadow-sm outline-none transition focus:border-[#ff6b35] focus:shadow-[0_0_0_4px_rgba(255,107,53,0.15)]';
  const labelCls = 'mb-1.5 block text-xs font-extrabold uppercase tracking-wide tg-muted';

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Eyebrow>Your safety profile</Eyebrow>
      <h1 className="font-display mt-2 text-5xl font-bold tg-ink">Profile &amp; <span className="italic text-[#ff6b35]">food safety</span></h1>
      <p className="mt-1.5 text-sm font-medium tg-muted">{user.email}</p>

            {/* appearance + personalisation shortcuts */}
      <div className="mt-6 grid gap-5 lg:grid-cols-[1.25fr_1fr]">
        <section className="card-shadow rounded-[28px] border tg-border tg-surface p-6" aria-label="Appearance">
          <h2 className="inline-flex items-center gap-2 text-lg font-extrabold tg-ink">
            <Palette className="h-5 w-5 text-[#ff6b35]" /> Appearance
          </h2>
          <p className="mt-1 text-sm font-medium tg-muted">Choose Twiggy Genie's theme. It applies to every page and is remembered on this device.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Theme">
            {([
              { value: 'light', label: 'Light Premium', hint: 'Warm ivory & forest', icon: Sun, swatch: 'linear-gradient(135deg,#fff9f0 55%,#ff6b35 55%)' },
              { value: 'dark', label: 'Dark Premium', hint: 'Charcoal & warm glow', icon: Moon, swatch: 'linear-gradient(135deg,#221e1a 55%,#ff7d49 55%)' },
              { value: 'glass', label: 'Liquid Glass', hint: 'Frosted translucent', icon: Sparkles, swatch: 'linear-gradient(135deg,#fdf7ec 30%,#ffd9c2 60%,#b9d6c3 100%)' },
            ] as { value: ThemeName; label: string; hint: string; icon: typeof Sun; swatch: string }[]).map((o) => {
              const Icon = o.icon;
              const selected = theme === o.value;
              return (
                <button
                  key={o.value}
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setTheme(o.value)}
                  className={`rounded-2xl border-2 p-3.5 text-left transition ${selected ? 'border-[#ff6b35] shadow-md' : 'tg-border hover:border-[#ff6b35]/60'}`}
                >
                  <span className="block h-12 w-full rounded-xl border tg-border" style={{ background: o.swatch }} aria-hidden />
                  <span className="mt-2.5 flex items-center gap-1.5 text-sm font-extrabold tg-ink">
                    <Icon className="h-4 w-4 text-[#ff6b35]" /> {o.label}
                    {selected && <Check className="ml-auto h-4 w-4 text-[#ff6b35]" strokeWidth={3} />}
                  </span>
                  <span className="block text-xs font-semibold tg-muted">{o.hint}</span>
                </button>
              );
            })}
          </div>
        </section>
        <section className="card-shadow rounded-[28px] border tg-border tg-surface p-6" aria-label="Personalisation">
          <h2 className="inline-flex items-center gap-2 text-lg font-extrabold tg-ink">
            <WandSparkles className="h-5 w-5 text-[#ff6b35]" /> Personalisation flow
          </h2>
          <p className="mt-1 text-sm font-medium tg-muted">Revisit the guided setup to retune your city, diet, allergens and budget step by step.</p>
          <Link to="/onboarding?redo=1" className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#153c32] px-5 py-2.5 text-sm font-bold text-white shadow-md transition hover:bg-[#ff6b35]">
            <Sparkles className="h-4 w-4" /> Open guided setup
          </Link>
        </section>
      </div>

<div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.25fr_1fr]">
        <form onSubmit={save} className="card-shadow rounded-[28px] border tg-border tg-surface p-6 sm:p-7">
          <div className="flex items-start gap-3 rounded-2xl border border-[#153c32]/15 bg-[#eef5ef] px-4 py-3.5">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 tg-forestac" />
            <p className="text-[13px] font-medium leading-relaxed tg-ink2">
              These preferences are enforced by backend code on every search, recommendation, add-to-cart, preview and
              order placement — Genie cannot talk its way around them, and neither can a restaurant description.
            </p>
          </div>

          {message && <p className="mt-4 rounded-xl tg-bgsoft px-4 py-3 text-sm font-bold tg-ink">{message}</p>}

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="p-name">Name</label>
              <input id="p-name" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="p-city">City</label>
              <input id="p-city" value={city} onChange={(e) => setCity(e.target.value)} className={inputCls} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls} htmlFor="p-address">Delivery address</label>
              <input id="p-address" value={address} onChange={(e) => setAddress(e.target.value)} className={inputCls} placeholder="Flat, street, landmark" />
            </div>
            <div>
              <label className={labelCls} htmlFor="p-diet">Dietary preference</label>
              <select id="p-diet" value={diet} onChange={(e) => setDiet(e.target.value)} className={inputCls}>
                {DIET_OPTIONS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="p-budget">Default budget (₹)</label>
              <input id="p-budget" type="number" min={50} step={50} value={budget} onChange={(e) => setBudget(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls} htmlFor="p-allergens">Allergens to avoid (comma separated)</label>
              <input id="p-allergens" value={allergensText} onChange={(e) => setAllergensText(e.target.value)} className={inputCls} placeholder="peanut, dairy…" />
            </div>
            <div>
              <label className={labelCls} htmlFor="p-cuisine">Favourite cuisine (optional)</label>
              <input id="p-cuisine" value={cuisine} onChange={(e) => setCuisine(e.target.value)} className={inputCls} placeholder="South Indian" />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls} htmlFor="p-spice">Preferred spice (optional)</label>
              <select id="p-spice" value={spice} onChange={(e) => setSpice(e.target.value)} className={inputCls}>
                <option value="">No preference</option>
                <option value="mild">Mild</option>
                <option value="medium">Medium</option>
                <option value="spicy">Spicy</option>
                <option value="extra_spicy">Extra spicy</option>
              </select>
            </div>
          </div>

          <motion.button whileTap={{ scale: 0.98 }} type="submit" className="mt-6 w-full rounded-full bg-[#ff6b35] py-3.5 text-[15px] font-extrabold text-white shadow-lg shadow-[#ff6b35]/30 transition hover:bg-[#e4572e]">
            Save profile
          </motion.button>
        </form>

        <aside className="card-shadow rounded-[28px] border tg-border tg-surface p-6">
          <h2 className="text-lg font-extrabold tg-ink">Previous orders</h2>
          {orders.length === 0 ? (
            <p className="mt-3 text-sm font-medium tg-muted">
              No orders yet. Your first order will appear here, and Genie learns your favourite cuisines from it.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {orders.map((o) => (
                <li key={o.id} className="rounded-xl tg-bg px-4 py-3 ring-1 ring-[var(--border)]">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-extrabold tg-ink">{o.restaurant_name}</p>
                    <span className="shrink-0 text-xs font-bold tg-muted">{rs(o.total)}</span>
                  </div>
                  <p className="mt-0.5 truncate text-xs font-medium tg-muted">
                    {o.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}
                  </p>
                  <p className="mt-1 text-[11px] font-bold uppercase tracking-wide tg-faint">
                    #{o.id} · {o.status.replace('_', ' ')}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <Link to="/orders" className="mt-4 inline-block text-sm font-bold tg-brandink hover:underline">
            View all orders &amp; tracking
          </Link>
        </aside>
      </div>
    </div>
  );
}
