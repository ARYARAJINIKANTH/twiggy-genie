import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal } from 'lucide-react';
import { api, type Restaurant } from '../services/api';
import { RestaurantCard } from '../components/Cards';
import { Eyebrow, RestaurantSkeleton, Reveal } from '../components/ui';
import { useAuth } from '../context/AuthContext';

const DIETS = [
  ['veg', 'Vegetarian'],
  ['jain', 'Jain'],
  ['eggetarian', 'Eggetarian'],
  ['nonveg', 'Non-veg'],
] as const;

export default function Explore() {
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const [results, setResults] = useState<Restaurant[]>([]);
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const q = params.get('q') || '';
  const cuisine = params.get('cuisine') || '';
  const city = params.get('city') || localStorage.getItem('twiggy_city') || user?.city || '';
  const diet = params.get('diet') || '';
  const maxPrice = params.get('max_price') || '';
  const minRating = params.get('min_rating') || '';
  const maxEta = params.get('max_eta') || '';
  const openOnly = params.get('open_only') !== 'false';

  useEffect(() => {
    api.meta().then((m) => {
      setCuisines(m.cuisines.map((c) => c.name));
      setCities(m.cities);
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    api
      .restaurants({
        q: q || undefined,
        cuisine: cuisine || undefined,
        city: city || undefined,
        diet: diet || undefined,
        max_price: maxPrice || undefined,
        min_rating: minRating || undefined,
        max_eta_min: maxEta || undefined,
        open_only: openOnly,
        limit: 120,
      })
      .then((r) => {
        if (alive) setResults(r.restaurants);
      })
      .catch(() => {
        if (alive) setError('Could not load restaurants. Is the backend running?');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [q, cuisine, city, diet, maxPrice, minRating, maxEta, openOnly]);

  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const clearAll = () => setParams({}, { replace: true });

  const activeCount = useMemo(
    () => [q, cuisine, city, diet, maxPrice, minRating, maxEta].filter(Boolean).length,
    [q, cuisine, city, diet, maxPrice, minRating, maxEta],
  );

  const inputCls =
    'w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-stone-800 outline-none focus:border-[#e4572e]';
  const labelCls = 'mb-1.5 block text-xs font-extrabold uppercase tracking-wide text-stone-500';

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow>Discover</Eyebrow>
          <h1 className="font-display mt-2 text-5xl font-bold text-stone-900">Explore <span className="italic text-[#ff6b35]">restaurants</span></h1>
          <p className="mt-1 text-sm font-medium text-stone-500">
            {loading ? 'Finding kitchens…' : `${results.length} restaurant${results.length === 1 ? '' : 's'} found`}
            {user ? (
              <>
                {' '}· your profile (<span className="font-bold capitalize text-[#1e5631]">{user.diet}</span>
                {user.allergens.length ? `, no ${user.allergens.join(', ')}` : ''}) is respected in search
              </>
            ) : null}
          </p>
        </div>
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-400" />
          <input
            value={q}
            onChange={(e) => update('q', e.target.value)}
            placeholder="Search restaurants or cuisines…"
            className="w-full rounded-full border border-stone-300 bg-white py-3 pl-11 pr-4 text-[15px] font-medium shadow-sm outline-none transition focus:border-[#ff6b35] focus:shadow-[0_0_0_4px_rgba(255,107,53,0.15)]"
          />
        </div>
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[260px_1fr]">
        <aside className="card-shadow h-fit rounded-[24px] border border-stone-200/80 bg-white p-5 lg:sticky lg:top-28">
          <div className="flex items-center justify-between">
            <h2 className="inline-flex items-center gap-2 text-sm font-extrabold text-stone-900">
              <SlidersHorizontal className="h-4 w-4 text-[#e4572e]" /> Filters
              {activeCount > 0 && (
                <span className="rounded-full bg-[#e4572e] px-2 py-0.5 text-[11px] font-bold text-white">{activeCount}</span>
              )}
            </h2>
            <button onClick={clearAll} className="text-xs font-bold text-[#c7431f] hover:underline">
              Clear all
            </button>
          </div>

          <label className={`${labelCls} mt-5`}>City</label>
          <select value={city} onChange={(e) => update('city', e.target.value)} className={inputCls}>
            <option value="">All cities</option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <label className={`${labelCls} mt-4`}>Cuisine</label>
          <select value={cuisine} onChange={(e) => update('cuisine', e.target.value)} className={inputCls}>
            <option value="">All cuisines</option>
            {cuisines.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <label className={`${labelCls} mt-4`}>Dietary compatibility</label>
          <select value={diet} onChange={(e) => update('diet', e.target.value)} className={inputCls}>
            <option value="">Any (profile respected)</option>
            {DIETS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>

          <label className={`${labelCls} mt-4`}>Max dish price (₹)</label>
          <input
            type="number"
            min={0}
            step={50}
            value={maxPrice}
            onChange={(e) => update('max_price', e.target.value)}
            placeholder="e.g. 300"
            className={inputCls}
          />

          <label className={`${labelCls} mt-4`}>Minimum rating</label>
          <div className="flex gap-2">
            {['4.0', '4.5'].map((v) => (
              <button
                key={v}
                onClick={() => update('min_rating', minRating === v ? '' : v)}
                className={`flex-1 rounded-xl border py-2 text-sm font-bold ${
                  minRating === v ? 'border-[#1e5631] bg-[#1e5631] text-white' : 'border-stone-300 bg-white text-stone-700'
                }`}
              >
                {v}★+
              </button>
            ))}
          </div>

          <label className={`${labelCls} mt-4`}>Delivery within (min)</label>
          <div className="flex gap-2">
            {['20', '30', '45'].map((v) => (
              <button
                key={v}
                onClick={() => update('max_eta', maxEta === v ? '' : v)}
                className={`flex-1 rounded-xl border py-2 text-sm font-bold ${
                  maxEta === v ? 'border-[#e4572e] bg-[#e4572e] text-white' : 'border-stone-300 bg-white text-stone-700'
                }`}
              >
                {v}m
              </button>
            ))}
          </div>

          <label className="mt-5 flex cursor-pointer items-center gap-2.5 text-sm font-bold text-stone-800">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => update('open_only', e.target.checked ? 'true' : 'false')}
              className="h-4 w-4 accent-[#e4572e]"
            />
            Open now only
          </label>
          <p className="mt-2 text-xs leading-relaxed text-stone-500">
            Closed restaurants are shown when this is off, but they can never accept orders.
          </p>
        </aside>

        <section>
          {error && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p>
          )}
          {loading ? (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <RestaurantSkeleton key={i} />
              ))}
            </div>
          ) : results.length ? (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {results.map((r, i) => (
                <Reveal key={r.id} delay={Math.min((i % 6) * 0.04, 0.2)} y={16}>
                  <RestaurantCard restaurant={r} />
                </Reveal>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 px-6 py-16 text-center">
              <p className="text-lg font-extrabold text-stone-800">No restaurants match those filters</p>
              <p className="mt-1 text-sm font-medium text-stone-500">Try widening the budget or removing the ETA limit.</p>
              <button onClick={clearAll} className="mt-4 rounded-full bg-[#ff6b35] px-5 py-2.5 text-sm font-bold text-white shadow transition hover:bg-[#e4572e]">
                Clear filters
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
