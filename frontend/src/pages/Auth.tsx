import { Suspense, lazy, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Eye, EyeOff, Lock, Mail, ShieldCheck, Sparkles, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../services/api';
import ThemeSwitcher from '../components/ThemeSwitcher';
import { Logo } from '../components/Layout';
import { HERO_IMAGE } from '../components/images';

/* Left-panel 3D food illustration, code-split like the hero. */
const Hero3D = lazy(() => import('../components/Hero3D'));

function isSafeNext(next: string | null): string | null {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : null;
}

/** Signed-up users (no delivery address yet) complete personalisation first. */
function postAuthDestination(u: { id: number; address?: string }, next: string | null): string {
  if (next) return next;
  let onboarded = false;
  try {
    onboarded = localStorage.getItem(`twiggy_onboarded_${u.id}`) === '1';
  } catch {
    onboarded = false;
  }
  if (onboarded || (u.address && u.address.trim())) return '/app';
  return '/onboarding';
}

export default function AuthPage() {
  const { user, login, signup } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<'login' | 'signup'>(params.get('mode') === 'signup' ? 'signup' : 'login');
  const next = isSafeNext(params.get('next'));

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [errorTick, setErrorTick] = useState(0);

  if (user) return <Navigate to={next || '/app'} replace />;

  const fail = (msg: string) => {
    setError(msg);
    setErrorTick((t) => t + 1);
  };

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (mode === 'signup' && !name.trim()) errs.name = 'Please enter your full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errs.email = 'Please enter a valid email address.';
    if (password.length < 6) errs.password = 'Password must be at least 6 characters.';
    if (mode === 'signup' && confirmPassword !== password) errs.confirm = 'Passwords do not match.';
    setFieldError(errs);
    if (Object.keys(errs).length) {
      fail('Please fix the highlighted fields and try again.');
      return false;
    }
    return true;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!validate()) return;
    setBusy(true);
    try {
      if (mode === 'login') {
        const u = await login(email.trim(), password, remember);
        navigate(postAuthDestination(u, next), { replace: true });
      } else {
        await signup({ name: name.trim(), email: email.trim(), password }, remember);
        navigate(next ? `/onboarding?next=${encodeURIComponent(next)}` : '/onboarding', { replace: true });
      }
    } catch (err) {
      fail(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const switchMode = (m: 'login' | 'signup') => {
    setMode(m);
    setError('');
    setFieldError({});
  };

  const inputCls = (bad?: string) =>
    `tg-surface w-full rounded-xl border px-3.5 py-3 text-base sm:text-[15px] font-medium tg-ink shadow-sm outline-none transition focus:border-[#ff6b35] focus:shadow-[0_0_0_4px_rgba(255,107,53,0.15)] ${
      bad ? 'border-red-400' : 'tg-border'
    }`;
  const labelCls = 'mb-1.5 block text-xs font-extrabold uppercase tracking-wide tg-muted';

  const PasswordToggle = ({ show, setShow, label }: { show: boolean; setShow: (v: boolean) => void; label: string }) => (
    <button
      type="button"
      onClick={() => setShow(!show)}
      className="tg-faint absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 transition hover:text-[#e4572e]"
      aria-label={show ? `Hide ${label}` : `Show ${label}`}
    >
      {show ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
    </button>
  );

  return (
    <div className="tg-bg grid min-h-screen lg:grid-cols-2">
      {/* ---------- left: animated brand / 3D food panel ---------- */}
      <div className="texture-dots-light relative hidden overflow-hidden bg-[#0e2c25] lg:block">
        <div className="absolute inset-0">
          <Suspense
            fallback={
              <img src={HERO_IMAGE} alt="" className="h-full w-full object-cover opacity-70" aria-hidden />
            }
          >
            <Hero3D />
          </Suspense>
        </div>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0e2c25] via-[#0e2c25]/25 to-transparent" />
        <div className="absolute left-8 top-8">
          <Logo light />
        </div>
        <div className="absolute inset-x-8 bottom-10">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-widest text-amber-100 backdrop-blur">
            <Sparkles className="h-3.5 w-3.5 text-[#ff6b35]" /> Welcome to Twiggy Genie
          </p>
          <h1 className="font-display mt-4 max-w-md text-[40px] font-bold leading-tight text-white">
            Your preferences stay yours — <span className="italic text-[#ff6b35]">safety checks happen in the backend.</span>
          </h1>
          <ul className="mt-5 max-w-md space-y-3 text-[14.5px] font-medium leading-relaxed text-stone-200">
            <li className="flex gap-2.5">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" />
              Set your diet and allergens once. Genie, search, cart and checkout all enforce them in code.
            </li>
            <li className="flex gap-2.5">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" />
              Your cart and orders are private to your account. Passwords are salted and hashed; sessions use JWTs.
            </li>
            <li className="flex gap-2.5">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" />
              Nothing is ever ordered without a preview and your explicit confirmation.
            </li>
          </ul>
        </div>
      </div>

      {/* ---------- right: form ---------- */}
      <div className="relative flex items-center justify-center px-4 py-10 sm:px-6">
        <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
          <ThemeSwitcher />
        </div>
        <div className="w-full max-w-md">
          <div className="mb-6 lg:hidden">
            <Logo />
          </div>

          <motion.div
            key={errorTick}
            animate={errorTick ? { x: [0, -9, 9, -5, 5, 0] } : { x: 0 }}
            transition={{ duration: 0.4 }}
            className="tg-surface card-shadow-lg rounded-[32px] border tg-border p-6 sm:p-8"
          >
            {/* mode toggle with sliding pill */}
            <div className="tg-chip relative flex rounded-full p-1" role="tablist" aria-label="Authentication mode">
              {(['login', 'signup'] as const).map((m) => (
                <button
                  key={m}
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => switchMode(m)}
                  className={`relative flex-1 rounded-full py-2.5 text-sm font-extrabold capitalize transition ${
                    mode === m ? 'text-white' : 'tg-ink2 hover:text-[var(--brand-dark)]'
                  }`}
                >
                  {mode === m && (
                    <motion.span
                      layoutId="authModePill"
                      className="absolute inset-0 rounded-full bg-[#153c32] shadow-md"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    />
                  )}
                  <span className="relative z-10">{m === 'login' ? 'Log in' : 'Sign up'}</span>
                </button>
              ))}
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={mode}
                initial={{ opacity: 0, x: mode === 'login' ? -14 : 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: mode === 'login' ? 14 : -14 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              >
                <h2 className="font-display mt-6 text-3xl font-bold tg-ink">
                  {mode === 'login' ? 'Welcome back' : 'Create your account'}
                </h2>
                <p className="mt-1 text-sm font-medium tg-muted">
                  {mode === 'login'
                    ? 'Log in to order, track and let Genie remember your safety profile.'
                    : 'A calmer way to order — tell Genie how to keep you safe from day one.'}
                </p>
              </motion.div>
            </AnimatePresence>

            {error && (
              <p role="alert" className="mt-4 rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm font-bold text-red-600">
                {error}
              </p>
            )}

            <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
              {mode === 'signup' && (
                <div>
                  <label className={labelCls} htmlFor="auth-name">Full name</label>
                  <div className="relative">
                    <User className="tg-faint pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2" />
                    <input
                      id="auth-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      autoComplete="name"
                      className={`${inputCls(fieldError.name)} pl-11`}
                      placeholder="Asha Kumar"
                  />
                  </div>
                  {fieldError.name && <p className="mt-1.5 text-xs font-bold text-red-600">{fieldError.name}</p>}
                </div>
              )}

              <div>
                <label className={labelCls} htmlFor="auth-email">Email</label>
                <div className="relative">
                  <Mail className="tg-faint pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2" />
                  <input
                    id="auth-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete="email"
                    className={`${inputCls(fieldError.email)} pl-11`}
                    placeholder="you@example.com"
                />
                </div>
                {fieldError.email && <p className="mt-1.5 text-xs font-bold text-red-600">{fieldError.email}</p>}
              </div>

              <div>
                <label className={labelCls} htmlFor="auth-password">Password</label>
                <div className="relative">
                  <Lock className="tg-faint pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    className={`${inputCls(fieldError.password)} pl-11 pr-11`}
                    placeholder="At least 6 characters"
                />
                  <PasswordToggle show={showPassword} setShow={setShowPassword} label="password" />
                </div>
                {fieldError.password && <p className="mt-1.5 text-xs font-bold text-red-600">{fieldError.password}</p>}
              </div>

              {mode === 'signup' && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} transition={{ duration: 0.25 }}>
                  <label className={labelCls} htmlFor="auth-confirm">Confirm password</label>
                  <div className="relative">
                    <Lock className="tg-faint pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2" />
                    <input
                      id="auth-confirm"
                      type={showConfirm ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      autoComplete="new-password"
                      className={`${inputCls(fieldError.confirm)} pl-11 pr-11`}
                      placeholder="Repeat your password"
                  />
                    <PasswordToggle show={showConfirm} setShow={setShowConfirm} label="confirm password" />
                  </div>
                  {fieldError.confirm && <p className="mt-1.5 text-xs font-bold text-red-600">{fieldError.confirm}</p>}
                  <p className="mt-2 text-xs font-medium tg-faint">
                    Next, you'll set your city, diet, allergens and budget — Genie uses them on every order.
                  </p>
                </motion.div>
              )}

              {mode === 'login' && (
                <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold tg-ink2">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="h-4 w-4 accent-[#e4572e]"
                  />
                  Remember me on this device
                </label>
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

            <p className="mt-5 text-center text-sm font-medium tg-muted">
              {mode === 'login' ? (
                <>New to Twiggy Genie?{' '}
                  <button className="font-bold tg-brandink hover:underline" onClick={() => switchMode('signup')}>Create an account</button>
                </>
              ) : (
                <>Already have an account?{' '}
                  <button className="font-bold tg-brandink hover:underline" onClick={() => switchMode('login')}>Log in</button>
                </>
              )}
            </p>
            <p className="mt-3 text-center text-[11px] font-medium tg-faint">
              Passwords are hashed and salted by the backend. We never store plaintext passwords.
            </p>
          </motion.div>

          <p className="mt-5 text-center text-xs font-semibold tg-faint">
            <Link to="/" className="hover:underline">Back to the Twiggy Genie experience</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
