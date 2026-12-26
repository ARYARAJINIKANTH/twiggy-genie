import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Clock, Minus, Plus, ShieldCheck, ShoppingCart, Trash2, Wallet } from 'lucide-react';
import { api, ApiError, rs } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { VegMark } from '../components/Cards';
import { motion } from 'framer-motion';
import { Eyebrow } from '../components/ui';

interface Preview {
  confirmation_id: string;
  expires_at: string;
  restaurant_name: string;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  eta_minutes: number;
  min_order: number;
  min_order_met: boolean;
  min_order_shortfall: number;
  requires_additional_confirmation: boolean;
  budget_status: { budget: number | null; within_budget: boolean | null; over_by: number };
}

export default function CartPage() {
  const { user, cart, setCart, refreshCart } = useAuth();
  const navigate = useNavigate();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [additional, setAdditional] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [placedId, setPlacedId] = useState<number | null>(null);

  useEffect(() => {
    refreshCart();
  }, [refreshCart]);

  const invalidatePreview = () => setPreview(null);

  const changeQty = async (itemId: number, qty: number) => {
    setError('');
    invalidatePreview();
    try {
      setCart(await api.updateCartItem(itemId, qty));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update quantity.');
    }
  };

  const removeItem = async (itemId: number) => {
    setError('');
    invalidatePreview();
    try {
      setCart(await api.removeCartItem(itemId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove that item.');
    }
  };

  const clear = async () => {
    setError('');
    invalidatePreview();
    try {
      setCart(await api.clearCart());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not clear the cart.');
    }
  };

  const doPreview = async () => {
    setError('');
    setBusy(true);
    try {
      const p = (await api.previewOrder()) as unknown as Preview;
      setPreview(p);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not preview this order.');
    } finally {
      setBusy(false);
    }
  };

  const placingRef = useRef(false);
  const place = async () => {
    // Re-entry guard: busy state alone updates async, so a fast double-tap
    // could otherwise send two place requests. The ref blocks the second.
    if (!preview || placingRef.current) return;
    placingRef.current = true;
    setError('');
    setBusy(true);
    try {
      const order = await api.placeOrder(preview.confirmation_id, additional);
      setPlacedId(order.id);
      setPreview(null);
      setAdditional(false);
      await refreshCart();
    } catch (err) {
      const e = err instanceof ApiError ? err : null;
      const transient = !e || e.code === 'NETWORK_ERROR' || e.code === 'SERVER_WAKING' || e.status >= 502;
      if (transient) {
        // Cold start / flaky network: the confirmation is still valid —
        // keep the preview so the user can simply tap again.
        setError(
          (e?.message || 'Network error. ') +
          ' Your preview is still valid — please tap “Confirm & place order” again.');
      } else if (e?.code === 'CONFIRMATION_REUSED') {
        setError('This confirmation was already used, so the order may already be placed. Please check your Orders page before ordering again.');
        setPreview(null);
        await refreshCart();
      } else if (e?.status === 410 || e?.code === 'CONFIRMATION_EXPIRED') {
        setError('That preview had expired, so nothing was charged. Here is a fresh preview — review it and confirm again.');
        setPreview(null);
        try {
          setPreview((await api.previewOrder()) as unknown as Preview);
        } catch {
          /* cart may now be empty; the preview button will handle it */
        }
      } else {
        // Real backend rejection (invalid confirmation, safety, closed
        // restaurant…): show the server's actual message, drop the stale preview.
        setError(e?.message || 'Could not place the order.');
        setPreview(null);
      }
    } finally {
      placingRef.current = false;
      setBusy(false);
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
        <ShoppingCart className="mx-auto h-10 w-10 tg-faint" />
        <h1 className="font-display mt-4 text-3xl font-bold">Log in to see your cart</h1>
        <p className="mt-2 text-sm font-medium tg-muted">Every cart belongs to its owner — log in with your account to continue.</p>
        <Link to="/login" className="mt-5 inline-block rounded-full bg-[#e4572e] px-6 py-3 text-sm font-bold text-white hover:bg-[#c7431f]">
          Log in
        </Link>
      </div>
    );
  }

  const items = cart?.items ?? [];
  const budget = cart?.budget_status;
  const budgetPct = budget?.budget ? Math.min(100, Math.round((cart!.total / budget.budget) * 100)) : 0;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Eyebrow>Checkout</Eyebrow>
      <h1 className="font-display mt-2 text-5xl font-bold tg-ink">Your <span className="italic text-[#ff6b35]">cart</span></h1>
      <p className="mt-1 text-sm font-medium tg-muted">
        {cart?.restaurant_name
          ? <>From <span className="font-bold tg-ink">{cart.restaurant_name}</span> · one restaurant per cart, always.</>
          : 'Your cart is empty for now.'}
      </p>

      {error && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</p>}

      {placedId ? (
        <div className="mt-8 rounded-3xl border border-emerald-200 bg-emerald-50 px-6 py-10 text-center">
          <ShieldCheck className="mx-auto h-10 w-10 tg-forestac" />
          <h2 className="font-display mt-3 text-3xl font-bold tg-ink">Order #{placedId} placed</h2>
          <p className="mt-2 text-sm font-semibold tg-ink2">We’ll keep it moving: Placed → Accepted → Preparing → Out for delivery → Delivered.</p>
          <button onClick={() => navigate('/orders')} className="mt-5 rounded-full bg-[#1e5631] px-6 py-3 text-sm font-bold text-white hover:bg-[#143d23]">
            Track your order
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-dashed tg-borders tg-surface70 px-6 py-16 text-center">
          <ShoppingCart className="mx-auto h-10 w-10 tg-faint" />
          <p className="mt-3 text-lg font-extrabold tg-ink">Nothing here yet</p>
          <p className="mt-1 text-sm font-medium tg-muted">Browse a menu, or let Genie find something safe within your budget.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link to="/explore" className="rounded-full bg-[#ff6b35] px-5 py-2.5 text-sm font-bold text-white shadow transition hover:bg-[#e4572e]">Explore restaurants</Link>
            <Link to="/genie" className="rounded-full border tg-borders tg-surface px-5 py-2.5 text-sm font-bold tg-ink hover:border-[#e4572e]">Ask Genie</Link>
          </div>
        </div>
      ) : (
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_380px]">
          <section className="card-shadow overflow-hidden rounded-[28px] border tg-border tg-surface">
            <ul className="divide-y divide-[var(--border)]">
              {items.map((item) => (
                <li key={item.id} className="flex items-center gap-4 px-5 py-4">
                  {item.dish && <VegMark dish={item.dish} size={18} />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-extrabold tg-ink">{item.name}</p>
                    <p className="text-xs font-semibold tg-muted">
                      {rs(item.unit_price)} each
                      {item.dish?.allergens?.length ? ` · contains ${item.dish.allergens.join(', ')}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button onClick={() => changeQty(item.id, item.quantity - 1)} className="flex h-10 w-10 items-center justify-center rounded-full border tg-borders transition hover:border-[#ff6b35] hover:text-[var(--brand-dark)] active:scale-90" aria-label="Decrease">
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-7 text-center text-sm font-extrabold">{item.quantity}</span>
                    <button onClick={() => changeQty(item.id, item.quantity + 1)} className="flex h-10 w-10 items-center justify-center rounded-full border tg-borders transition hover:border-[#ff6b35] hover:text-[var(--brand-dark)] active:scale-90" aria-label="Increase">
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                  <span className="w-20 text-right text-[15px] font-extrabold tg-ink">{rs(item.line_total)}</span>
                  <button onClick={() => removeItem(item.id)} className="tg-faint hover:text-red-600" aria-label={`Remove ${item.name}`}>
                    <Trash2 className="h-4.5 w-4.5" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between border-t border-stone-100 tg-bgsoft px-5 py-3">
              <button onClick={clear} className="text-sm font-bold text-red-600 hover:underline">
                Clear cart
              </button>
              <span className="text-xs font-semibold tg-muted">Changing items invalidates any earlier preview — by design.</span>
            </div>
          </section>

          <aside className="card-shadow rounded-[28px] border tg-border tg-surface p-6 lg:sticky lg:top-28">
            <h2 className="inline-flex items-center gap-2 text-lg font-extrabold tg-ink">
              <Wallet className="h-5 w-5 tg-forestac" /> Bill summary
            </h2>
            <dl className="mt-4 space-y-2.5 text-sm font-semibold tg-ink2">
              <div className="flex justify-between"><dt>Subtotal</dt><dd className="tg-ink">{rs(cart!.subtotal)}</dd></div>
              <div className="flex justify-between">
                <dt>Delivery {cart!.subtotal >= 499 ? <span className="tg-forestac">(free over ₹499)</span> : ''}</dt>
                <dd className="tg-ink">{rs(cart!.delivery_fee)}</dd>
              </div>
              <div className="flex justify-between"><dt>Taxes (5%)</dt><dd className="tg-ink">{rs(cart!.tax)}</dd></div>
              <div className="flex justify-between border-t tg-border pt-3 text-base font-extrabold tg-ink">
                <dt>Total</dt><dd>{rs(cart!.total)}</dd>
              </div>
            </dl>

            {budget?.budget ? (
              <div className="mt-4">
                <div className="flex justify-between text-xs font-bold">
                  <span className="tg-muted">Default budget {rs(budget.budget)}</span>
                  <span className={budget.within_budget ? 'tg-forestac' : 'text-red-600'}>
                    {budget.within_budget ? 'Within budget' : `${rs(budget.over_by)} over`}
                  </span>
                </div>
                <div className="mt-1.5 h-2.5 overflow-hidden rounded-full tg-track">
                  <motion.div
                    className={`h-full rounded-full ${budget.within_budget ? 'bg-[#153c32]' : 'bg-red-500'}`}
                    initial={{ width: 0 }}
                    animate={{ width: `${budgetPct}%` }}
                    transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                  />
                </div>
              </div>
            ) : null}

            {preview ? (
              <div className="mt-5 rounded-[20px] border border-[#153c32]/25 bg-[#eef5ef] p-4">
                <p className="inline-flex items-center gap-1.5 text-sm font-extrabold tg-forestac">
                  <ShieldCheck className="h-4 w-4" /> Preview ready
                </p>
                <p className="mt-1.5 text-[13px] font-medium leading-relaxed tg-ink2">
                  Total <span className="font-extrabold tg-ink">{rs(preview.total)}</span> · about{' '}
                  <span className="inline-flex items-center gap-1 font-bold"><Clock className="h-3.5 w-3.5" />{preview.eta_minutes} min</span>
                  {preview.min_order > 0 && !preview.min_order_met && (
                    <> · note: {rs(preview.min_order_shortfall)} below this kitchen’s usual minimum</>
                  )}
                </p>
                {preview.requires_additional_confirmation && (
                  <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-xl tg-surface px-3 py-2.5 text-[13px] font-bold tg-ink">
                    <input type="checkbox" checked={additional} onChange={(e) => setAdditional(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#e4572e]" />
                    This order is over ₹2,000 — I confirm the extra amount explicitly.
                  </label>
                )}
                <button
                  onClick={place}
                  disabled={busy || (preview.requires_additional_confirmation && !additional)}
                  className="mt-4 w-full rounded-full bg-[#153c32] py-3.5 text-[15px] font-extrabold text-white shadow-lg shadow-[#153c32]/25 transition hover:bg-[#ff6b35] disabled:opacity-50"
                >
                  {busy ? 'Placing…' : 'Confirm & place order'}
                </button>
                <p className="mt-2 text-center text-[11px] font-semibold tg-faint">
                  Single-use confirmation · expires {new Date(preview.expires_at).toLocaleTimeString('en-IN')}
                </p>
              </div>
            ) : (
              <button
                onClick={doPreview}
                disabled={busy}
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#ff6b35] py-3.5 text-[15px] font-extrabold text-white shadow-lg shadow-[#ff6b35]/30 transition hover:bg-[#e4572e] disabled:opacity-60"
              >
                Preview order <ArrowRight className="h-4 w-4" />
              </button>
            )}
            <p className="mt-3 text-center text-xs font-medium leading-relaxed tg-muted">
              We re-check restaurant availability, your diet and allergens at preview <em>and</em> at placement.
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}
