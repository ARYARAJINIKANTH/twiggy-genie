import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bike, CheckCircle2, ChefHat, ClipboardCheck, Home, PackageCheck, XCircle } from 'lucide-react';
import { api, ApiError, rs, type Order } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { motion } from 'framer-motion';
import { Eyebrow, Reveal } from '../components/ui';

const FLOW = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
const STEP_META: Record<string, { label: string; icon: typeof ClipboardCheck; hint: string }> = {
  PLACED: { label: 'Placed', icon: ClipboardCheck, hint: 'We received your order' },
  ACCEPTED: { label: 'Accepted', icon: CheckCircle2, hint: 'The kitchen confirmed it' },
  PREPARING: { label: 'Preparing', icon: ChefHat, hint: 'Fresh off the stove soon' },
  OUT_FOR_DELIVERY: { label: 'On the way', icon: Bike, hint: 'Your rider is nearby' },
  DELIVERED: { label: 'Delivered', icon: PackageCheck, hint: 'Enjoy your meal' },
};

function Timeline({ order }: { order: Order }) {
  if (order.status === 'CANCELLED') {
    return (
      <p className="inline-flex items-center gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-bold text-red-700">
        <XCircle className="h-4 w-4" /> This order was cancelled.
      </p>
    );
  }
  const currentIdx = FLOW.indexOf(order.status);
  return (
    <ol className="mt-4 grid grid-cols-5">
      {FLOW.map((step, i) => {
        const meta = STEP_META[step];
        const Icon = meta.icon;
        const done = i <= currentIdx;
        const entry = order.timeline.find((t) => t.status === step);
        return (
          <li key={step} className="relative text-center">
            {i > 0 && (
              <span className="absolute right-1/2 top-5 h-[3px] w-full overflow-hidden rounded-full bg-stone-200">
                {i <= currentIdx && (
                  <motion.span
                    className="block h-full rounded-full bg-gradient-to-r from-[#153c32] to-[#ff6b35]"
                    initial={{ width: '0%' }}
                    animate={{ width: '100%' }}
                    transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                  />
                )}
              </span>
            )}
            <span
              className={`relative z-10 mx-auto flex h-10 w-10 items-center justify-center rounded-full border-2 ${
                done ? 'border-[#153c32] bg-[#153c32] text-white shadow-md shadow-[#153c32]/30' : 'border-stone-300 bg-white text-stone-400'
              } ${step === order.status ? 'pulse-dot' : ''}`}
            >
              <Icon className="h-5 w-5" />
            </span>
            <p className={`mt-2 text-xs font-extrabold sm:text-[13px] ${done ? 'text-stone-900' : 'text-stone-400'}`}>{meta.label}</p>
            <p className="hidden px-1 text-[11px] font-medium text-stone-400 sm:block">{meta.hint}</p>
            {entry?.at && <p className="text-[10px] font-semibold text-stone-400">{new Date(entry.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</p>}
          </li>
        );
      })}
    </ol>
  );
}

export default function OrdersPage() {
  const { user } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await api.orders();
      setOrders(r.orders);
      setError('');
    } catch {
      setError('Could not load your orders.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    load();
    const t = setInterval(load, 5000); // live-ish lifecycle updates from the backend simulator
    return () => clearInterval(t);
  }, [user, load]);

  const cancel = async (id: number) => {
    try {
      await api.cancelOrder(id);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not cancel that order.');
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
        <Home className="mx-auto h-10 w-10 text-stone-400" />
        <h1 className="font-display mt-4 text-3xl font-bold">Log in to track orders</h1>
        <Link to="/login" className="mt-5 inline-block rounded-full bg-[#e4572e] px-6 py-3 text-sm font-bold text-white hover:bg-[#c7431f]">
          Log in
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Eyebrow>OrderPulse</Eyebrow>
      <h1 className="font-display mt-2 text-5xl font-bold text-stone-900">Your <span className="italic text-[#ff6b35]">orders</span></h1>
      <p className="mt-1 text-sm font-medium text-stone-500">
        Status advances automatically (backend simulator) — this page refreshes every few seconds.
      </p>

      {error && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</p>}

      {loading ? (
        <div className="mt-6 space-y-4">
          {[0, 1].map((i) => (
            <div key={i} className="skeleton h-52 rounded-[28px]" aria-hidden />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-dashed border-stone-300 bg-white/70 px-6 py-16 text-center">
          <p className="text-lg font-extrabold text-stone-800">No orders yet</p>
          <p className="mt-1 text-sm font-medium text-stone-500">When you order, it will show up here with a live timeline.</p>
          <Link to="/explore" className="mt-5 inline-block rounded-full bg-[#ff6b35] px-5 py-2.5 text-sm font-bold text-white shadow transition hover:bg-[#e4572e]">
            Find something tasty
          </Link>
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          {orders.map((order, oi) => (
            <Reveal key={order.id} delay={Math.min(oi * 0.08, 0.3)} y={18}>
            <article className="card-shadow rounded-[28px] border border-stone-200/80 bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold text-stone-900">
                    {order.restaurant_name}
                    <span className="ml-2 text-sm font-bold text-stone-400">#{order.id}</span>
                  </h2>
                  <p className="mt-0.5 text-sm font-medium text-stone-500">
                    {order.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-stone-400">
                    {order.created_at ? new Date(order.created_at).toLocaleString('en-IN') : ''} · ETA ~{order.eta_minutes} min · total {rs(order.total)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-3 py-1.5 text-xs font-extrabold ${
                      order.status === 'CANCELLED'
                        ? 'bg-red-100 text-red-700'
                        : order.status === 'DELIVERED'
                          ? 'bg-[#153c32] text-white'
                          : 'bg-[#f3ecdf] text-stone-700'
                    }`}
                  >
                    {order.status.replace('_', ' ')}
                  </span>
                  {(order.status === 'PLACED' || order.status === 'ACCEPTED') && (
                    <button
                      onClick={() => cancel(order.id)}
                      className="rounded-full border border-red-300 bg-white px-3.5 py-1.5 text-xs font-extrabold text-red-600 hover:bg-red-50"
                    >
                      Cancel order
                    </button>
                  )}
                </div>
              </div>
              <Timeline order={order} />
            </article>
            </Reveal>
          ))}
        </div>
      )}
    </div>
  );
}
