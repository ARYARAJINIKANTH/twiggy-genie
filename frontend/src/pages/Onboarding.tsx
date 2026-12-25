import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Leaf,
  MapPin,
  Plus,
  ShieldAlert,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { api, ApiError, rs } from '../services/api';
import { useAuth } from '../context/AuthContext';
import ThemeSwitcher from '../components/ThemeSwitcher';
import { Logo } from '../components/Layout';

const DIETS = [
  { value: 'veg', label: 'Vegetarian', hint: 'No meat, fish or egg' },
  { value: 'jain', label: 'Jain', hint: 'Vegetarian, no onion, garlic or root veg' },
  { value: 'eggetarian', label: 'Eggetarian', hint: 'Egg is fine, no meat' },
  { value: 'nonveg', label: 'Non-vegetarian', hint: 'Everything is allowed' },
] as const;

const PRESET_ALLERGENS = ['peanut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish', 'tree_nut', 'sesame'];

const FALLBACK_CITIES = ['Chennai', 'Coimbatore', 'Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune'];

const STEPS = [
  { label: 'Location', icon: MapPin },
  { label: 'Diet', icon: Leaf },
  { label: 'Allergens', icon: ShieldAlert },
  { label: 'Budget', icon: Wallet },
];

export default function OnboardingPage() {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const nextRaw = params.get('next');
  const next = nextRaw && nextRaw.startsWith('/') && !nextRaw.startsWith('//') ? nextRaw : '/app';
  const redo = params.get('redo') === '1';

  const [step, setStep] = useState(0);
  const [cities, setCities] = useState<string[]>(FALLBACK_CITIES);
  const [city, setCity] = useState('Chennai');
  const [address, setAddress] = useState('');
  const [diet, setDiet] = useState('veg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [customAllergen, setCustomAllergen] = useState('');
  const [budget, setBudget] = useState(500);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    api.meta().then((m) => setCities(m.cities)).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!user || hydrated) return;
    setCity(user.city || 'Chennai');
    setAddress(user.address || '');
    setDiet(user.diet || 'veg');
    setAllergens(user.allergens || []);
    setBudget(Number(user.default_budget) || 500);
    setHydrated(true);
  }, [user, hydrated]);

  if (!user) return <Navigate to={`/login?next=${encodeURIComponent('/onboarding')}`} replace />;
  const alreadyDone =
    !redo &&
    (() => {
      try {
        return localStorage.getItem(`twiggy_onboarded_${user.id}`) === '1';
      } catch {
        return false;
      }
    })();
  if (alreadyDone) return <Navigate to={next} replace />;

  const finish = async (save: boolean) => {
    setError('');
    try {
      if (save) {
        setBusy(true);
        await api.updateMe({
          city,
          address: address.trim(),
          diet,
          allergens,
          default_budget: budget,
        });
        await refreshUser();
        try {
          localStorage.setItem('twiggy_city', city);
        } catch {
          /* ignore */
        }
      }
      try {
        localStorage.setItem(`twiggy_onboarded_${user.id}`, '1');
      } catch {
        /* ignore */
      }
      navigate(next, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save your preferences. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const toggleAllergen = (a: string) =>
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));

  const addCustom = () => {
    const v = customAllergen.trim().toLowerCase();
    if (v && !allergens.includes(v)) setAllergens((p) => [...p, v]);
    setCustomAllergen('');
  };

  const dietLabel = DIETS.find((d) => d.value === diet)?.label ?? diet;
  const inputCls =
    'tg-surface w-full rounded-xl border tg-border px-3.5 py-3 text-[15px] font-medium tg-ink shadow-sm outline-none transition focus:border-[#ff6b35] focus:shadow-[0_0_0_4px_rgba(255,107,53,0.15)]';
  const labelCls = 'mb-1.5 block text-xs font-extrabold uppercase tracking-wide tg-muted';

  return (
    <div className="tg-bg min-h-screen">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 pt-5 sm:px-6">
        <Logo />
        <ThemeSwitcher />
      </header>

      <main className="mx-auto max-w-2xl px-4 pb-16 pt-8 sm:px-6">
        <div className="text-center">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-[#ff6b35]/40 tg-surface px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-widest tg-brandink shadow-sm">
            <Sparkles className="h-3.5 w-3.5" /> Personalise Genie
          </p>
          <h1 className="font-display mt-4 text-4xl font-bold tg-ink sm:text-5xl">
            {redo ? 'Update your' : 'Welcome,'} <span className="italic text-[#ff6b35]">{user.name?.split(' ')[0] || 'friend'}</span>
          </h1>
          <p className="mx-auto mt-2 max-w-md text-sm font-medium tg-muted">
            Four quick steps. These preferences are enforced by backend code on every search, cart and order — you can
            change them anytime in your profile.
          </p>
        </div>

        {/* progress indicator */}
        <div className="mt-8" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
          <div className="flex items-center justify-between">
            {STEPS.map((s, i) => {
              const Icon = s.icon;
              const done = i < step;
              const current = i === step;
              return (
                <div key={s.label} className="flex flex-col items-center gap-1.5">
                  <motion.span
                    animate={{ scale: current ? 1.08 : 1 }}
                    className={`flex h-11 w-11 items-center justify-center rounded-full border-2 shadow-sm transition-colors ${
                      done
                        ? 'border-[#ff6b35] bg-[#ff6b35] text-white'
                        : current
                          ? 'border-[#ff6b35] bg-[#153c32] text-white'
                          : 'tg-surface tg-borders tg-faint'
                    }`}
                  >
                    {done ? <Check className="h-5 w-5" strokeWidth={3} /> : <Icon className="h-5 w-5" />}
                  </motion.span>
                  <span className={`text-[11px] font-extrabold uppercase tracking-wide ${current ? 'tg-brandink' : 'tg-faint'}`}>
                    {s.label}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="tg-track mt-3 h-2 overflow-hidden rounded-full">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-[#153c32] to-[#ff6b35]"
              animate={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
            {error}
          </p>
        )}

        <div className="tg-surface card-shadow-lg mt-6 rounded-[28px] border tg-border p-6 sm:p-8">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={step}
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            >
              {step === 0 && (
                <div>
                  <h2 className="text-xl font-extrabold tg-ink">Where should food reach you?</h2>
                  <p className="mt-1 text-sm font-medium tg-muted">Genie uses your city for restaurant discovery and honest ETAs.</p>
                  <label className={`${labelCls} mt-6`} htmlFor="ob-city">City</label>
                  <select id="ob-city" value={city} onChange={(e) => setCity(e.target.value)} className={inputCls}>
                    {cities.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <label className={`${labelCls} mt-5`} htmlFor="ob-address">Delivery address</label>
                  <input
                    id="ob-address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className={inputCls}
                    placeholder="Flat, street, landmark"
                  />
                  <p className="mt-2 text-xs font-medium tg-faint">Only used for delivery estimates — never shared with restaurants beyond your order.</p>
                </div>
              )}

              {step === 1 && (
                <div>
                  <h2 className="text-xl font-extrabold tg-ink">How do you eat?</h2>
                  <p className="mt-1 text-sm font-medium tg-muted">Genie will only ever recommend dishes that match this preference.</p>
                  <div className="mt-6 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Dietary preference">
                    {DIETS.map((d) => {
                      const selected = diet === d.value;
                      return (
                        <button
                          key={d.value}
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setDiet(d.value)}
                          className={`rounded-2xl border-2 p-4 text-left transition ${
                            selected
                              ? 'border-[#ff6b35] bg-[#ff6b35]/10 shadow-md'
                              : 'tg-border tg-surface hover:border-[#ff6b35]/60'
                          }`}
                        >
                          <span className="flex items-center justify-between">
                            <span className="text-[15px] font-extrabold tg-ink">{d.label}</span>
                            {selected && <Check className="h-5 w-5 text-[#ff6b35]" strokeWidth={3} />}
                          </span>
                          <span className="mt-0.5 block text-[13px] font-semibold tg-muted">{d.hint}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {step === 2 && (
                <div>
                  <h2 className="text-xl font-extrabold tg-ink">Anything you must avoid?</h2>
                  <p className="mt-1 text-sm font-medium tg-muted">
                    Tap your allergens — Genie and checkout block matching dishes everywhere.
                  </p>
                  <div className="mt-6 flex flex-wrap gap-2">
                    {PRESET_ALLERGENS.map((a) => {
                      const on = allergens.includes(a);
                      return (
                        <button
                          key={a}
                          onClick={() => toggleAllergen(a)}
                          aria-pressed={on}
                          className={`rounded-full px-4 py-2 text-sm font-bold shadow-sm transition active:scale-95 ${
                            on ? 'bg-[#153c32] text-white shadow-[#153c32]/25' : 'tg-surface tg-borders border tg-ink2 hover:border-[#ff6b35]'
                          }`}
                        >
                          {on ? '✓ ' : '+ '}{a}
                        </button>
                      );
                    })}
                    {allergens.filter((a) => !PRESET_ALLERGENS.includes(a)).map((a) => (
                      <span key={a} className="inline-flex items-center gap-1 rounded-full bg-[#153c32] px-3.5 py-2 text-sm font-bold text-white shadow-sm">
                        {a}
                        <button onClick={() => toggleAllergen(a)} aria-label={`Remove ${a}`} className="rounded-full p-0.5 hover:bg-white/20">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="mt-5 flex gap-2">
                    <input
                      value={customAllergen}
                      onChange={(e) => setCustomAllergen(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addCustom())}
                      className={inputCls}
                      placeholder="Add another allergen, e.g. mustard"
                      aria-label="Custom allergen"
                    />
                    <button
                      onClick={addCustom}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#ff6b35] px-4 text-sm font-bold text-white shadow transition hover:bg-[#e4572e]"
                    >
                      <Plus className="h-4 w-4" /> Add
                    </button>
                  </div>
                  <p className="mt-3 text-xs font-medium tg-faint">None of these? Just continue — you can add allergens later in Profile.</p>
                </div>
              )}

              {step === 3 && (
                <div>
                  <h2 className="text-xl font-extrabold tg-ink">Your usual food budget</h2>
                  <p className="mt-1 text-sm font-medium tg-muted">Genie prefers dishes within this per-order budget and warns before you go over.</p>
                  <p className="font-display mt-6 text-center text-5xl font-bold tg-ink">{rs(budget)}</p>
                  <input
                    type="range"
                    min={100}
                    max={3000}
                    step={50}
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="mt-4 w-full accent-[#e4572e]"
                    aria-label="Default budget in rupees"
                  />
                  <div className="flex justify-between text-xs font-bold tg-faint">
                    <span>₹100</span><span>₹3,000</span>
                  </div>
                  <div className="tg-bgsoft mt-6 space-y-2 rounded-2xl p-4 text-sm font-semibold tg-ink2">
                    <p className="flex justify-between"><span>City</span><span className="tg-ink">{city}</span></p>
                    <p className="flex justify-between"><span>Diet</span><span className="tg-ink">{dietLabel}</span></p>
                    <p className="flex justify-between"><span>Allergens to avoid</span><span className="tg-ink">{allergens.length ? allergens.join(', ') : 'None'}</span></p>
                    <p className="flex justify-between"><span>Usual budget</span><span className="tg-ink">{rs(budget)}</span></p>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          <div className="mt-8 flex items-center gap-3">
            {step > 0 ? (
              <button
                onClick={() => setStep((s) => s - 1)}
                className="tg-surface tg-borders inline-flex items-center gap-1.5 rounded-full border px-5 py-3 text-sm font-bold tg-ink2 shadow-sm transition hover:border-[#ff6b35]"
              >
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
            ) : (
              <button
                onClick={() => finish(false)}
                className="text-sm font-bold tg-muted transition hover:text-[var(--brand-dark)]"
              >
                Skip for now
              </button>
            )}
            <div className="ml-auto flex items-center gap-3">
              {step < 3 && (
                <button onClick={() => finish(false)} className="hidden text-sm font-bold tg-muted hover:underline sm:block">
                  Skip
                </button>
              )}
              {step < 3 ? (
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  onClick={() => setStep((s) => s + 1)}
                  className="inline-flex items-center gap-2 rounded-full bg-[#153c32] px-6 py-3 text-sm font-bold text-white shadow-lg shadow-[#153c32]/25 transition hover:bg-[#ff6b35]"
                >
                  Continue <ArrowRight className="h-4 w-4" />
                </motion.button>
              ) : (
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  onClick={() => finish(true)}
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-full bg-[#ff6b35] px-6 py-3 text-sm font-extrabold text-white shadow-lg shadow-[#ff6b35]/30 transition hover:bg-[#e4572e] disabled:opacity-60"
                >
                  <Sparkles className="h-4 w-4" /> {busy ? 'Saving…' : 'Start with Genie'}
                </motion.button>
              )}
            </div>
          </div>
        </div>

        <p className="mt-5 text-center text-xs font-medium tg-faint">
          Preferences are editable anytime under Profile. Skipping is fine — defaults (vegetarian, ₹500) apply until you update them.
        </p>
        <p className="mt-2 text-center text-xs font-semibold">
          <Link to="/profile" className="tg-brandink hover:underline">Open profile settings instead</Link>
        </p>
      </main>
    </div>
  );
}
