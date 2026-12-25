import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Bike, Clock, MapPin, Search, ShieldCheck, Star } from 'lucide-react';
import { api, ApiError, rs, type Dish, type Restaurant } from '../services/api';
import { DishCard } from '../components/Cards';
import { DishSkeleton, Eyebrow, Reveal } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { imageFor } from '../components/images';

const SPICES: { value: string; label: string }[] = [
  { value: '', label: 'Any spice' },
  { value: '0', label: 'No spice' },
  { value: '1', label: 'Mild' },
  { value: '2', label: 'Medium' },
  { value: '3', label: 'Spicy' },
  { value: '4', label: 'Extra spicy' },
  { value: '5', label: 'Extra spicy +' },
];

export default function MenuPage() {
  const { id } = useParams();
  const restaurantId = id ?? '';
  const navigate = useNavigate();
  const { user, setCart } = useAuth();
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [spice, setSpice] = useState('');
  const [safeOnly, setSafeOnly] = useState(false);
  const [maxPrice, setMaxPrice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const menu = await api.menu(restaurantId, {
        safe_only: safeOnly || undefined,
        spice: spice || undefined,
        max_price: maxPrice || undefined,
        q: query || undefined,
      });
      setRestaurant(menu.restaurant);
      setDishes(menu.dishes);
    } catch {
      setError('Could not load this menu.');
    } finally {
      setLoading(false);
    }
  }, [restaurantId, safeOnly, spice, maxPrice, query]);

  useEffect(() => {
    load();
  }, [load]);

  const minEta = useMemo(() => {
    const etas = dishes.map((d) => d.eta_minutes).filter((x): x is number => !!x);
    return etas.length ? Math.min(...etas) : null;
  }, [dishes]);

  const addDish = async (dish: Dish) => {
    if (!user) {
      navigate('/login');
      return;
    }
    try {
      const cart = await api.addToCart(dish.id, 1);
      setCart(cart);
      setNotice(`${dish.name} added to your cart.`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not add that dish.';
      setNotice(msg);
      throw err;
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <Link to="/explore" className="inline-flex items-center gap-1.5 text-sm font-bold text-[#c7431f] hover:underline">
        <ArrowLeft className="h-4 w-4" /> All restaurants
      </Link>

      {restaurant && (
        <div className="card-shadow-lg mt-4 grid overflow-hidden rounded-[32px] border border-stone-200/80 bg-white lg:grid-cols-[1.2fr_1fr]">
          <div className="relative min-h-64">
            <img
              src={imageFor(restaurant.cuisine, restaurant.id, restaurant.image_url)}
              alt={restaurant.name}
              className="absolute inset-0 h-full w-full object-cover"
              onError={(e) => {
                (e.target as HTMLImageElement).src = imageFor(undefined, restaurant.id);
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />
            <div className="absolute bottom-4 left-4 flex flex-wrap gap-2">
              {restaurant.open_hours && (
                <span className="glass inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-extrabold text-stone-800 shadow">
                  <Clock className="h-3.5 w-3.5 text-[#e4572e]" /> {restaurant.open_hours}
                </span>
              )}
              {restaurant.price_band ? (
                <span className="glass rounded-full px-3 py-1.5 text-xs font-extrabold text-stone-800 shadow" title="Price band">
                  {'₹'.repeat(Math.min(3, Math.max(1, restaurant.price_band)))}
                  <span className="text-stone-400">{'₹'.repeat(3 - Math.min(3, Math.max(1, restaurant.price_band)))}</span>
                </span>
              ) : null}
            </div>
          </div>
          <div className="p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#f3ecdf] px-3 py-1 text-xs font-extrabold text-stone-700">{restaurant.cuisine}</span>
              <span
                className={`rounded-full px-3 py-1 text-xs font-extrabold text-white ${
                  restaurant.is_open ? 'bg-[#1e5631]' : 'bg-stone-500'
                }`}
              >
                {restaurant.is_open ? 'Open now' : 'Closed'}
              </span>
              {restaurant.tags?.slice(0, 2).map((t) => (
                <span key={t} className="rounded-full border border-stone-300 px-3 py-1 text-xs font-bold text-stone-600">
                  {t}
                </span>
              ))}
            </div>
            <h1 className="font-display mt-3 text-[42px] font-bold leading-tight text-stone-900">{restaurant.name}</h1>
            <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-stone-600">{restaurant.description}</p>
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-bold text-stone-700">
              <span className="inline-flex items-center gap-1.5">
                <Star className="h-4 w-4 text-amber-500" fill="currentColor" strokeWidth={0} />
                {Number(restaurant.rating).toFixed(1)}{restaurant.review_count > 0 ? ` (${restaurant.review_count.toLocaleString('en-IN')} reviews)` : ''}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-[#e4572e]" /> {restaurant.area && restaurant.area !== restaurant.city ? `${restaurant.area}, ` : ''}{restaurant.city}{restaurant.distance_km != null ? ` · ${restaurant.distance_km} km` : ''}
              </span>
              {minEta && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-[#e4572e]" /> ~{minEta} min delivery
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Bike className="h-4 w-4 text-[#1e5631]" />
                {restaurant.delivery_fee === 0 ? 'Free delivery' : `${rs(restaurant.delivery_fee)} delivery`}
                {restaurant.min_order > 0 && <span className="font-semibold text-stone-400">· min {rs(restaurant.min_order)}</span>}
              </span>
            </div>
            {!restaurant.is_open && (
              <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">
                This kitchen is currently closed and cannot accept orders. You can still browse the menu.
              </p>
            )}
            {user && (
              <p className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#f3ecdf] px-4 py-2.5 text-sm font-bold text-stone-700">
                <ShieldCheck className="h-4 w-4 text-[#1e5631]" />
                Your profile: <span className="capitalize">{user.diet}</span>
                {user.allergens.length ? ` · avoid ${user.allergens.join(', ')}` : ''}
                {' '}· dishes that conflict are flagged and blocked at add-to-cart.
              </p>
            )}
            <div className="mt-6 flex flex-wrap items-center gap-2 rounded-[20px] border border-stone-200/80 bg-[#fff9f0] p-3">
              <div className="relative min-w-52 flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-stone-400" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search this menu…"
                  className="w-full rounded-full border border-stone-300 bg-white py-2.5 pl-10 pr-4 text-sm font-medium shadow-sm outline-none transition focus:border-[#ff6b35] focus:shadow-[0_0_0_3px_rgba(255,107,53,0.15)]"
                />
              </div>
              <select
                value={spice}
                onChange={(e) => setSpice(e.target.value)}
                className="rounded-full border border-stone-300 bg-white px-3.5 py-2.5 text-sm font-bold outline-none focus:border-[#e4572e]"
              >
                {SPICES.map((s) => (
                  <option key={s.value || 'any'} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="Max ₹"
                className="w-24 rounded-full border border-stone-300 bg-white px-3.5 py-2.5 text-sm font-bold outline-none focus:border-[#e4572e]"
              />
              <button
                onClick={() => setSafeOnly((v) => !v)}
                className={`rounded-full px-4 py-2.5 text-sm font-bold transition ${
                  safeOnly ? 'bg-[#1e5631] text-white' : 'border border-stone-300 bg-white text-stone-700'
                }`}
              >
                Safe for me only
              </button>
            </div>
          </div>
        </div>
      )}

      {notice && (
        <p className="mt-5 rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-800">
          {notice}{' '}
          <Link to="/cart" className="font-bold text-[#c7431f] hover:underline">
            View cart
          </Link>
        </p>
      )}

      <div className="mt-12">
        <Eyebrow>The menu</Eyebrow>
        <h2 className="font-display mt-2 text-4xl font-bold text-stone-900">Dishes at {restaurant?.name ?? 'this kitchen'}</h2>
      </div>
      <p className="mt-1 text-sm font-medium text-stone-500">
        {loading ? 'Loading dishes…' : `${dishes.length} dishes`}
        {safeOnly && ' filtered to your dietary safety profile'}
      </p>
      {error && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</p>}

      <div className="mt-6 grid gap-5 pb-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {loading && dishes.length === 0
          ? Array.from({ length: 8 }).map((_, i) => <DishSkeleton key={i} />)
          : dishes.map((d, i) => (
              <Reveal key={d.id} delay={Math.min((i % 4) * 0.05, 0.2)} y={16}>
                <DishCard dish={d} onAdd={restaurant?.is_open ? addDish : undefined} />
              </Reveal>
            ))}
      </div>
      {!loading && dishes.length === 0 && !error && (
        <p className="rounded-2xl border border-dashed border-stone-300 bg-white/60 px-6 py-12 text-center text-sm font-semibold text-stone-500">
          No dishes match those filters.
        </p>
      )}
    </div>
  );
}
