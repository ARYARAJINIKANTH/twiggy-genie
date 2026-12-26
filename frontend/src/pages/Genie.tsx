import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bot,
  CheckCircle2,
  ChevronDown,
  Clock,
  Loader2,
  Send,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  User,
  Wrench,
  Zap,
} from 'lucide-react';
import { api, ApiError, rs, type Cart, type ChatResponse, type Dish, type ToolTraceEntry } from '../services/api';
import { motion } from 'framer-motion';
import { TypingDots } from '../components/ui';
import { DishCard } from '../components/Cards';
import { useAuth } from '../context/AuthContext';

interface Msg {
  role: 'user' | 'assistant' | 'system';
  text: string;
  trace?: ToolTraceEntry[];
  orderId?: number;
}

const QUICK_PROMPTS = [
  'Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I’m vegetarian.',
  'I want a Jain lunch under ₹400.',
  'Find me a chicken biryani under ₹350 with rating above 4.0.',
  'Two masala dosas please.',
  'Show my cart.',
  'Track my order.',
];

export default function GeniePage() {
  const { user, setCart, refreshCart } = useAuth();
  const [messages, setMessages] = useState<Msg[]>([
    {
      role: 'assistant',
      text: 'Hi, I’m Genie. Tell me what you’re craving — a cuisine, a budget, a spice level, “no peanuts”, “arrives in 30 minutes” — and I’ll search safe matches, build your cart, preview it, and only order after you say YES.',
    },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [sessionId, setSessionId] = useState<number | null>(() => {
    const s = localStorage.getItem('twiggy_genie_session');
    return s ? Number(s) : null;
  });
  const [recommendations, setRecommendations] = useState<Dish[]>([]);
  const [cart, setLocalCart] = useState<Cart | null>(null);
  const [pending, setPending] = useState(false);
  const [lastTrace, setLastTrace] = useState<ToolTraceEntry[]>([]);
  const [constraints, setConstraints] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState('');
  const [showTrace, setShowTrace] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);

  useEffect(() => {
    if (user) refreshCart().then(() => undefined);
    if (user) {
      api.cart().then(setLocalCart).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    if (sessionId) localStorage.setItem('twiggy_genie_session', String(sessionId));
  }, [sessionId]);

  const applyResponse = (res: ChatResponse, sentText: string) => {
    setSessionId(res.session_id);
    setMessages((m) => [...m, { role: 'assistant', text: res.reply, trace: res.trace, orderId: res.order?.id }]);
    if (res.recommendations?.length) setRecommendations(res.recommendations);
    if (res.cart) {
      setLocalCart(res.cart);
      setCart(res.cart);
    }
    setPending(res.pending_confirmation);
    setLastTrace(res.trace || []);
    setConstraints(res.constraints || null);
    void sentText;
  };

  const send = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setError('');
    setMessages((m) => [...m, { role: 'user', text: trimmed }]);
    setInput('');
    setBusy(true);
    try {
      const res = await api.chat(trimmed, sessionId);
      applyResponse(res, trimmed);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Genie could not reach the kitchen. Please try again.');
      setMessages((m) => [...m, { role: 'system', text: 'That message didn’t go through — your cart is unchanged.' }]);
    } finally {
      setBusy(false);
    }
  };

  const addDish = async (dish: Dish) => {
    try {
      const updated = await api.addToCart(dish.id, 1);
      setLocalCart(updated);
      setCart(updated);
      setPending(false);
      setMessages((m) => [...m, { role: 'system', text: `Added ${dish.name} (${rs(dish.price)}) from ${dish.restaurant_name} to your cart. Ask me to preview it, or say “show my cart”.` }]);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not add that dish.';
      setError(msg);
      setMessages((m) => [...m, { role: 'system', text: msg }]);
      throw err;
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-[20px] bg-[#153c32] text-[#ff6b35] shadow-lg shadow-[#153c32]/25">
          <Sparkles className="h-8 w-8" />
        </span>
        <h1 className="font-display mt-5 text-4xl font-bold">Ask Genie</h1>
        <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed tg-ink2">
          Genie orders against <strong>your</strong> account — your diet, allergens, budget and cart. Log in (or create a
          free account) and it will remember your safety profile on every request.
        </p>
        <Link to="/login" className="mt-6 inline-block rounded-full bg-[#ff6b35] px-7 py-3.5 text-[15px] font-extrabold text-white shadow-lg shadow-[#ff6b35]/30 transition hover:bg-[#e4572e]">
          Log in to use Genie
        </Link>
        <p className="mt-4 text-xs font-semibold tg-faint">Example once you’re in: “Order something spicy under ₹300, no peanuts, I’m vegetarian.”</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display inline-flex items-center gap-2.5 text-4xl font-bold tg-ink">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#153c32] text-[#ff6b35] shadow-md shadow-[#153c32]/25">
              <Sparkles className="h-5 w-5" />
            </span>
            Ask Genie
          </h1>
          <p className="mt-1.5 text-sm font-medium tg-muted">
            Signed in as <span className="font-bold tg-ink">{user.name}</span> ·{' '}
            <span className="font-bold capitalize tg-forestac">{user.diet}</span>
            {user.allergens.length ? ` · avoiding ${user.allergens.join(', ')}` : ''} · budget {rs(user.default_budget)}
          </p>
        </div>
        <Link to="/lab" className="inline-flex items-center gap-1.5 rounded-full border tg-borders tg-surface px-4 py-2.5 text-sm font-bold tg-ink hover:border-[#e4572e]">
          <Wrench className="h-4 w-4 text-[var(--brand-dark)]" /> See the tool trace in Genie Lab
        </Link>
      </div>

      {error && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</p>}

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[1.05fr_1fr]">
        {/* ---------------- left: recommendations + cart ---------------- */}
        <section className="space-y-5 lg:sticky lg:top-28">
          <div className="card-shadow rounded-[28px] border tg-border tg-surface p-5">
            <h2 className="inline-flex items-center gap-2 text-base font-extrabold tg-ink">
              <Sparkles className="h-4.5 w-4.5 text-[var(--brand-dark)]" /> Genie’s picks
            </h2>
            <p className="mt-1 text-xs font-medium tg-muted">
              Ranked by Genie Match after hard safety filters — unsafe dishes never appear here.
            </p>
            {recommendations.length ? (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {recommendations.slice(0, 4).map((d) => (
                  <DishCard key={d.id} dish={d} onAdd={addDish} compact />
                ))}
              </div>
            ) : (
              <p className="mt-3 rounded-xl tg-bgsoft px-4 py-5 text-sm font-semibold tg-muted">
                Ask for something on the right — for example “Jain lunch under ₹400” — and safe picks with prices,
                ETAs and reasons will appear here.
              </p>
            )}
          </div>

          <div className="card-shadow rounded-[28px] border tg-border tg-surface p-5">
            <div className="flex items-center justify-between">
              <h2 className="inline-flex items-center gap-2 text-base font-extrabold tg-ink">
                <ShoppingCart className="h-4.5 w-4.5 tg-forestac" /> Your cart
              </h2>
              <Link to="/cart" className="text-xs font-bold tg-brandink hover:underline">Open cart page</Link>
            </div>
            {cart && cart.items.length ? (
              <>
                <p className="mt-1 text-xs font-bold tg-muted">{cart.restaurant_name}</p>
                <ul className="mt-3 space-y-1.5 text-sm font-semibold tg-ink2">
                  {cart.items.map((i) => (
                    <li key={i.id} className="flex justify-between gap-3">
                      <span className="truncate">{i.quantity} × {i.name}</span>
                      <span className="shrink-0">{rs(i.line_total)}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex justify-between border-t border-stone-100 pt-3 text-sm font-extrabold tg-ink">
                  <span>Total (incl. delivery &amp; tax)</span>
                  <span>{rs(cart.total)}</span>
                </div>
                {cart.budget_status?.budget ? (
                  <p className={`mt-1 text-xs font-bold ${cart.budget_status.within_budget ? 'tg-forestac' : 'text-red-600'}`}>
                    {cart.budget_status.within_budget
                      ? `Within your ${rs(cart.budget_status.budget)} default budget`
                      : `${rs(cart.budget_status.over_by)} over your ${rs(cart.budget_status.budget)} default budget — check before confirming`}
                  </p>
                ) : null}
              </>
            ) : (
              <p className="mt-2 text-sm font-medium tg-muted">Cart is empty. Genie’s picks you add (or Genie itself) will land here.</p>
            )}
          </div>

          {constraints && (
            <div className="rounded-[24px] border tg-border tg-bgsoft80 p-4">
              <p className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide tg-ink2">
                <ShieldCheck className="h-4 w-4 tg-forestac" /> Constraints Genie is applying
              </p>
              <p className="mt-2 text-[13px] font-semibold leading-relaxed tg-ink2">
                Diet: <span className="capitalize">{String(constraints.diet ?? '—')}</span>
                {Array.isArray(constraints.allergens) && (constraints.allergens as string[]).length
                  ? ` · avoiding ${(constraints.allergens as string[]).join(', ')}`
                  : ''}
                {constraints.budget ? ` · budget ${rs(Number(constraints.budget))}` : ''}
                {constraints.spice ? ` · ${String(constraints.spice).replace('_', ' ')}` : ''}
                {constraints.cuisine ? ` · ${String(constraints.cuisine)}` : ''}
                {constraints.max_eta_min ? ` · within ${String(constraints.max_eta_min)} min` : ''}
              </p>
            </div>
          )}
        </section>

        {/* ---------------- right: conversation ---------------- */}
        <section className="card-shadow-lg order-first flex min-h-[560px] flex-col overflow-hidden rounded-[28px] border tg-border tg-surface lg:order-none lg:h-[calc(100vh-180px)] lg:min-h-0">
          <div className="texture-dots-light flex items-center gap-3 bg-[#153c32] px-5 py-4 text-white">
            <span className="float-soft flex h-10 w-10 items-center justify-center rounded-2xl bg-[#ff6b35] text-white shadow-lg">
              <Bot className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-extrabold">Genie</p>
              <p className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-100/80">
                <span className="h-2 w-2 rounded-full bg-emerald-500" /> searches, safety-checks, previews — never auto-orders
              </p>
            </div>
            {pending && (
              <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-extrabold text-amber-800">
                <Clock className="h-3.5 w-3.5" /> Awaiting your YES
              </span>
            )}
          </div>

          <div ref={scrollRef} className="texture-dots thin-scroll flex-1 space-y-4 overflow-y-auto tg-bg px-4 py-5 sm:px-5">
            {messages.map((m, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                className={`flex gap-2.5 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                    m.role === 'user' ? 'bg-[#ff6b35] text-white' : m.role === 'system' ? 'tg-track tg-ink2' : 'bg-[#153c32] text-white'
                  }`}
                >
                  {m.role === 'user' ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                </span>
                <div
                  className={`max-w-[82%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-[14.5px] font-medium leading-relaxed ${
                    m.role === 'user'
                      ? 'rounded-tr-md bg-[#153c32] text-white shadow-md shadow-[#153c32]/20'
                      : m.role === 'system'
                        ? 'rounded-tl-md border tg-border tg-surface tg-ink2'
                        : 'rounded-tl-md border tg-border tg-surface tg-ink'
                  }`}
                >
                  {m.text}
                  {m.orderId && (
                    <span className="mt-2 block">
                      <Link to="/orders" className="font-bold tg-brandink hover:underline">Track order #{m.orderId}</Link>
                    </span>
                  )}
                  {m.trace && m.trace.length > 0 && (
                    <span className="mt-2.5 flex flex-wrap gap-1.5">
                      {m.trace.map((t, j) => (
                        <span
                          key={j}
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10.5px] font-bold ${
                            t.status === 'success' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'
                          }`}
                        >
                          <Wrench className="h-3 w-3" /> {t.tool}
                          {t.via_mcp && (
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-extrabold uppercase tracking-wide opacity-80">
                              <Zap className="h-2.5 w-2.5" /> MCP
                            </span>
                          )}
                        </span>
                      ))}
                    </span>
                  )}
                </div>
              </motion.div>
            ))}
            {busy && (
              <div className="flex items-center gap-2.5 text-sm font-semibold tg-muted">
                <TypingDots /> Genie is checking safe options…
              </div>
            )}
          </div>

          {pending && (
            <div className="flex flex-wrap items-center gap-2.5 border-t border-amber-200 bg-amber-50 px-4 py-3">
              <p className="flex-1 text-[13px] font-bold text-amber-900">Genie has a preview ready. Nothing is ordered until you confirm.</p>
              <button
                onClick={() => send('yes')}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1e5631] px-4 py-2 text-sm font-extrabold text-white hover:bg-[#143d23] disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" /> Yes, place it
              </button>
              <button
                onClick={() => send('no')}
                disabled={busy}
                className="rounded-full border tg-borders tg-surface px-4 py-2 text-sm font-bold tg-ink2 hover:border-red-400"
              >
                Not yet
              </button>
            </div>
          )}

          <div className="border-t border-stone-100 px-4 pb-2 pt-3">
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {QUICK_PROMPTS.map((p) => (
                <button
                  key={p}
                  onClick={() => send(p)}
                  disabled={busy}
                  className="inline-flex min-h-[40px] shrink-0 items-center rounded-full border tg-borders tg-surface px-3.5 py-1.5 text-xs font-bold tg-ink2 shadow-sm transition hover:border-[#ff6b35] hover:text-[var(--brand-dark)] active:scale-95 disabled:opacity-50"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="flex items-center gap-2 px-4 pb-4"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={pending ? 'Reply YES to confirm, or ask for a change…' : 'Tell Genie what you’re craving…'}
              className="flex-1 rounded-full border tg-borders tg-surface px-4.5 py-3 text-base font-medium sm:text-[15px] shadow-sm outline-none transition focus:border-[#ff6b35] focus:shadow-[0_0_0_4px_rgba(255,107,53,0.15)]"
              maxLength={2000}
            />
            <motion.button
              whileTap={{ scale: 0.9 }}
              type="submit"
              disabled={busy || !input.trim()}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#ff6b35] text-white shadow-lg shadow-[#ff6b35]/35 transition hover:bg-[#e4572e] disabled:opacity-40"
              aria-label="Send"
            >
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
            </motion.button>
          </form>

          {lastTrace.length > 0 && (
            <div className="border-t border-stone-100 px-4 py-2.5">
              <button onClick={() => setShowTrace((v) => !v)} className="inline-flex items-center gap-1.5 text-xs font-extrabold tg-ink2 hover:text-[var(--brand-ink)]">
                <ChevronDown className={`h-4 w-4 transition ${showTrace ? 'rotate-180' : ''}`} />
                Last turn: {lastTrace.length} tool calls · {lastTrace.filter((t) => t.via_mcp).length} via MCP · {lastTrace.reduce((a, t) => a + (t.latency_ms || 0), 0)}ms total (full trace in Genie Lab)
              </button>
              {showTrace && (
                <ul className="mt-2 space-y-1 font-mono text-[11.5px] tg-ink2">
                  {lastTrace.map((t, i) => (
                    <li key={i} className="flex flex-wrap gap-x-2">
                      <span className="font-bold tg-ink">{t.tool}</span>
                      <span className={t.status === 'success' ? 'text-emerald-700' : 'text-red-600'}>{t.status}</span>
                      <span className={`font-bold ${t.via_mcp ? 'text-[var(--brand-dark)]' : 'tg-faint'}`}>
                        {t.via_mcp ? `MCP · ${t.transport ?? 'mcp'}` : 'internal'}
                      </span>
                      <span className="tg-faint">{t.latency_ms}ms</span>
                      <span className="truncate tg-faint">{JSON.stringify(t.arguments)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
