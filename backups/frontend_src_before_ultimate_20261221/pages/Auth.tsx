import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { motion } from 'framer-motion';
import { Reveal } from '../components/ui';
import { ApiError } from '../services/api';

const DIET_OPTIONS = [
  ['veg', 'Vegetarian'],
  ['jain', 'Jain (no onion/garlic/root veg)'],
  ['eggetarian', 'Eggetarian (egg ok, no meat)'],
  ['nonveg', 'Non-vegetarian'],
] as const;

export default function AuthPage() {
  const { login, signup } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState(localStorage.getItem('twiggy_city') || 'Chennai');
  const [diet, setDiet] = useState('veg');
  const [allergensText, setAllergensText] = useState('');
  const [budget, setBudget] = useState('500');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await signup({
          name,
          email,
          password,
          address,
          city,
          diet,
          allergens: allergensText.split(',').map((s) => s.trim()).filter(Boolean),
          default_budget: Number(budget) || 500,
        });
        localStorage.setItem('twiggy_city', city);
      }
      navigate('/genie');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const inputCls =
    'w-full rounded-xl border border-stone-300 bg-white px-3.5 py-3 text-[15px] font-medium shadow-sm outline-none transition focus:border-[#ff6b35] focus:shadow-[0_0_0_4px_rgba(255,107,53,0.15)]';
  const labelCls = 'mb-1.5 block text-xs font-extrabold uppercase tracking-wide text-stone-500';

  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_1.1fr]">
      <div className="hidden lg:block">
        <Reveal>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e4572e]/30 bg-white px-3 py-1.5 text-xs font-extrabold uppercase tracking-wide text-[#c7431f]">
          <Sparkles className="h-3.5 w-3.5" /> Welcome to Twiggy Genie
        </span>
        <h1 className="font-display mt-5 text-[44px] font-bold leading-tight text-stone-900">
          Your preferences stay yours —<br />safety checks happen in the backend.
        </h1>
        <ul className="mt-6 space-y-4 text-[15px] font-medium leading-relaxed text-stone-600">
          <li className="flex gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#1e5631]" />
            Set your diet (vegetarian, Jain, eggetarian or non-veg) and allergens once. Genie, search, cart and
            checkout all enforce them in code — an AI message or a restaurant description can’t override them.
          </li>
          <li className="flex gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#1e5631]" />
            Your cart and orders are private to your account. Passwords are salted and hashed; sessions use JWTs.
          </li>
          <li className="flex gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#1e5631]" />
            Nothing is ever ordered without a preview and your explicit confirmation.
          </li>
        </ul>
        </Reveal>
      </div>

      <div className="card-shadow-lg rounded-[32px] border border-stone-200/80 bg-white p-6 sm:p-8">
        <div className="flex rounded-full bg-[#f4ebdd] p-1">
          {(['login', 'signup'] as const).map((m) => (
            <button
              key={m}
              onClick={() => {
                setMode(m);
                setError('');
              }}
              className={`flex-1 rounded-full py-2.5 text-sm font-extrabold capitalize transition ${
                mode === m ? 'bg-[#153c32] text-white shadow' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {m === 'login' ? 'Log in' : 'Sign up'}
            </button>
          ))}
        </div>

        <h2 className="font-display mt-6 text-3xl font-bold text-stone-900">
          {mode === 'login' ? 'Welcome back' : 'Create your account'}
        </h2>
        <p className="mt-1 text-sm font-medium text-stone-500">
          {mode === 'login' ? 'Log in to order, track and let Genie remember your safety profile.' : 'Tell Genie how to keep you safe from day one.'}
        </p>

        {error && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</p>}

        <form onSubmit={submit} className="mt-6 space-y-4">
          {mode === 'signup' && (
            <div>
              <label className={labelCls} htmlFor="name">Full name</label>
              <input id="name" value={name} onChange={(e) => setName(e.target.value)} required className={inputCls} placeholder="Asha Kumar" />
            </div>
          )}
          <div>
            <label className={labelCls} htmlFor="email">Email</label>
            <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className={inputCls} placeholder="you@example.com" />
          </div>
          <div>
            <label className={labelCls} htmlFor="password">Password</label>
            <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} className={inputCls} placeholder="At least 6 characters" />
          </div>

          {mode === 'signup' && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelCls} htmlFor="city">City</label>
                  <input id="city" value={city} onChange={(e) => setCity(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="budget">Default budget (₹)</label>
                  <input id="budget" type="number" min={50} step={50} value={budget} onChange={(e) => setBudget(e.target.value)} className={inputCls} />
                </div>
              </div>
              <div>
                <label className={labelCls} htmlFor="address">Delivery address</label>
                <input id="address" value={address} onChange={(e) => setAddress(e.target.value)} className={inputCls} placeholder="Flat, street, landmark" />
              </div>
              <div>
                <label className={labelCls} htmlFor="diet">Dietary preference</label>
                <select id="diet" value={diet} onChange={(e) => setDiet(e.target.value)} className={inputCls}>
                  {DIET_OPTIONS.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls} htmlFor="allergens">Allergens to avoid (comma separated)</label>
                <input
                  id="allergens"
                  value={allergensText}
                  onChange={(e) => setAllergensText(e.target.value)}
                  className={inputCls}
                  placeholder="peanut, dairy, gluten…"
                />
                <p className="mt-1.5 text-xs font-medium text-stone-500">
                  Dishes containing these will never be recommended or added to your cart.
                </p>
              </div>
            </>
          )}

          <motion.button
            whileTap={{ scale: 0.98 }}
            type="submit"
            disabled={busy}
            className="w-full rounded-full bg-[#ff6b35] py-3.5 text-[15px] font-extrabold text-white shadow-lg shadow-[#ff6b35]/30 transition hover:bg-[#e4572e] disabled:opacity-60"
          >
            {busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}
          </motion.button>
        </form>

        <p className="mt-5 text-center text-sm font-medium text-stone-500">
          {mode === 'login' ? (
            <>New to Twiggy Genie?{' '}
              <button className="font-bold text-[#c7431f] hover:underline" onClick={() => setMode('signup')}>Create an account</button>
            </>
          ) : (
            <>Already have an account?{' '}
              <button className="font-bold text-[#c7431f] hover:underline" onClick={() => setMode('login')}>Log in</button>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
