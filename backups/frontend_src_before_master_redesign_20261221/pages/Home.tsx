import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bike,
  ChefHat,
  Clock,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Wallet,
} from 'lucide-react';
import { api, rs, type Dish, type Restaurant } from '../services/api';
import { DishCard, RestaurantCard } from '../components/Cards';
import { useAuth } from '../context/AuthContext';
import { GENIE_IMAGE, HERO_IMAGE } from '../components/images';
import { ApiError } from '../services/api';

const CUISINE_IMAGES: Record<string, string> = {
  Biryani: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?q=80&w=700&auto=format&fit=crop',
  Pizza: 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?q=80&w=700&auto=format&fit=crop',
  'South Indian': 'https://images.unsplash.com/photo-1630383249896-424e482df921?q=80&w=700&auto=format&fit=crop',
  Chinese: 'https://images.unsplash.com/photo-1585032226651-759b368d7246?q=80&w=700&auto=format&fit=crop',
  Burger: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?q=80&w=700&auto=format&fit=crop',
  Bakery: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?q=80&w=700&auto=format&fit=crop',
  'North Indian': 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?q=80&w=700&auto=format&fit=crop',
  Healthy: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?q=80&w=700&auto=format&fit=crop',
};

export default function Home() {
  const navigate = useNavigate();
  const { user, refreshCart, setCart } = useAuth();
  const [query, setQuery] = useState('');
  const [city, setCity] = useState(() => localStorage.getItem('twiggy_city') || 'Chennai');
  const [cities, setCities] = useState<string[]>([]);
  const [cuisines, setCuisines] = useState<{ name: string; restaurant_count: number }[]>([]);
  const [featured, setFeatured] = useState<Restaurant[]>([]);
  const [trending, setTrending] = useState<Dish[]>([]);
  const [freeDelivery, setFreeDelivery] = useState<Restaurant[]>([]);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const [meta, rests, dishes] = await Promise.all([
          api.meta(),
          api.restaurants({ open_only: true, limit: 60 }),
          api.search({ limit: 8 }),
        ]);
        setCities(meta.cities);
        setCuisines(meta.cuisines);
        const open = rests.restaurants;
        setFeatured([...open].sort((a, b) => b.rating - a.rating).slice(0, 8));
        setFreeDelivery(open.filter((r) => r.delivery_fee === 0).slice(0, 4));
        setTrending(dishes.dishes.slice(0, 4));
      } catch {
        setNotice('Could not reach the kitchen right now. Please try again shortly.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const pickCity = (c: string) => {
    setCity(c);
    localStorage.setItem('twiggy_city', c);
  };

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(`/explore?q=${encodeURIComponent(query)}&city=${encodeURIComponent(city)}`);
  };

  const addDish = async (dish: Dish) => {
    if (!user) {
      navigate('/login');
      return;
    }
    try {
      const cart = await api.addToCart(dish.id, 1);
      setCart(cart);
      await refreshCart();
      setNotice(`${dish.name} added from ${dish.restaurant_name}.`);
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Could not add that dish.');
      throw err;
    }
  };

  return (
    <div>
      {/* ---------------- hero ---------------- */}
      <section className="texture-dots border-b border-stone-200/70">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 pb-14 pt-10 sm:px-6 lg:grid-cols-2 lg:pt-16">
          <div className="rise">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e4572e]/30 bg-white px-3 py-1.5 text-xs font-extrabold uppercase tracking-wide text-[#c7431f]">
              <Sparkles className="h-3.5 w-3.5" /> Genie-powered food ordering
            </span>
            <h1 className="font-display mt-5 text-5xl font-bold leading-[1.05] text-stone-900 sm:text-6xl">
              Good food.
              <br />
              <span className="text-[#e4572e]">Great mood.</span>
            </h1>
            <p className="mt-4 max-w-lg text-[17px] leading-relaxed text-stone-600">
              Browse 120 real restaurants and 3,000 dishes — or just tell Genie what you crave. It searches,
              checks your diet, allergens and budget in backend code, and asks before anything is ordered.
            </p>

            <form onSubmit={submitSearch} className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
              <label className="relative shrink-0">
                <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-[#e4572e]" />
                <select
                  value={city}
                  onChange={(e) => pickCity(e.target.value)}
                  className="w-full rounded-full border border-stone-300 bg-white py-3.5 pl-11 pr-4 text-[15px] font-bold text-stone-800 outline-none focus:border-[#e4572e] sm:w-44"
                  aria-label="City"
                >
                  {(cities.length ? cities : ['Chennai', 'Coimbatore', 'Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad']).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-400" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search biryani, dosa, paneer…"
                  className="w-full rounded-full border border-stone-300 bg-white py-3.5 pl-12 pr-28 text-[15px] font-medium outline-none focus:border-[#e4572e]"
                />
                <button
                  type="submit"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full bg-[#e4572e] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#c7431f]"
                >
                  Find food
                </button>
              </div>
            </form>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Link
                to="/genie"
                className="inline-flex items-center gap-2 rounded-full bg-stone-900 px-6 py-3.5 text-[15px] font-bold text-white transition hover:bg-[#1e5631]"
              >
                <Sparkles className="h-5 w-5 text-amber-300" /> Ask Genie to order
              </Link>
              <Link to="/explore" className="inline-flex items-center gap-1.5 text-[15px] font-bold text-[#c7431f] hover:underline">
                Browse restaurants <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-8 grid max-w-lg grid-cols-3 gap-3 text-center">
              {[
                { icon: ShieldCheck, label: 'Diet & allergen safety', sub: 'checked in backend' },
                { icon: Wallet, label: 'Budget-aware picks', sub: 'Genie Match ranking' },
                { icon: Bike, label: 'Honest ETAs', sub: 'prep + travel model' },
              ].map(({ icon: Icon, label, sub }) => (
                <div key={label} className="rounded-2xl border border-stone-200 bg-white px-3 py-3.5">
                  <Icon className="mx-auto h-5 w-5 text-[#1e5631]" />
                  <p className="mt-1.5 text-xs font-extrabold leading-tight text-stone-800">{label}</p>
                  <p className="text-[11px] font-medium text-stone-500">{sub}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="relative">
            <img
              src={HERO_IMAGE}
              alt="A table of freshly prepared food"
              className="h-[420px] w-full rounded-[28px] object-cover shadow-xl lg:h-[520px]"
            />
            <div className="absolute -bottom-5 left-5 right-5 flex items-center gap-4 rounded-2xl border border-stone-200 bg-white/97 p-4 shadow-xl backdrop-blur sm:right-auto">
              <img src={GENIE_IMAGE} alt="" className="h-14 w-14 rounded-xl object-cover" />
              <div>
                <p className="text-sm font-extrabold text-stone-900">“Something spicy under ₹300, no peanuts — I’m vegetarian.”</p>
                <p className="text-xs font-semibold text-stone-500">
                  Genie finds safe matches, previews your cart, and waits for your YES.
                </p>
              </div>
              <Link
                to="/genie"
                className="ml-1 hidden shrink-0 rounded-full bg-[#e4572e] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#c7431f] sm:block"
              >
                Try it
              </Link>
            </div>
          </div>
        </div>
      </section>

      {notice && (
        <div className="mx-auto mt-6 max-w-7xl px-4 sm:px-6">
          <p className="rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-800">{notice}</p>
        </div>
      )}

      {/* ---------------- cuisines ---------------- */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl font-bold text-stone-900">What are you craving?</h2>
            <p className="mt-1 text-sm font-medium text-stone-500">Popular cuisines near you</p>
          </div>
          <Link to="/explore" className="hidden items-center gap-1 text-sm font-bold text-[#c7431f] hover:underline sm:inline-flex">
            All restaurants <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="no-scrollbar mt-6 flex gap-4 overflow-x-auto pb-2">
          {cuisines.map((c) => (
            <Link
              key={c.name}
              to={`/explore?cuisine=${encodeURIComponent(c.name)}&city=${encodeURIComponent(city)}`}
              className="group w-40 shrink-0"
            >
              <img
                src={CUISINE_IMAGES[c.name] || HERO_IMAGE}
                alt={c.name}
                className="h-28 w-40 rounded-2xl object-cover shadow transition group-hover:scale-[1.02]"
                loading="lazy"
              />
              <p className="mt-2 text-sm font-extrabold text-stone-900">{c.name}</p>
              <p className="text-xs font-semibold text-stone-500">{c.restaurant_count} places</p>
            </Link>
          ))}
          {loading && <p className="text-sm font-semibold text-stone-400">Loading cuisines…</p>}
        </div>
      </section>

      {/* ---------------- featured ---------------- */}
      <section className="border-y border-stone-200/70 bg-white/60">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-3xl font-bold text-stone-900">Featured restaurants</h2>
              <p className="mt-1 text-sm font-medium text-stone-500">Top-rated and open now in {city}</p>
            </div>
            <Link to="/explore" className="inline-flex items-center gap-1 text-sm font-bold text-[#c7431f] hover:underline">
              See all <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {featured.map((r) => (
              <RestaurantCard key={r.id} restaurant={r} />
            ))}
          </div>
          {!loading && featured.length === 0 && <p className="mt-6 text-sm font-semibold text-stone-500">No restaurants found.</p>}
        </div>
      </section>

      {/* ---------------- trending + offers ---------------- */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="flex items-center gap-2">
          <ChefHat className="h-6 w-6 text-[#e4572e]" />
          <h2 className="font-display text-3xl font-bold text-stone-900">Trending dishes</h2>
        </div>
        <p className="mt-1 text-sm font-medium text-stone-500">Loved right now — add straight to your cart.</p>
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {trending.map((d) => (
            <DishCard key={d.id} dish={d} onAdd={addDish} />
          ))}
        </div>

        <div className="mt-14 grid gap-5 lg:grid-cols-3">
          <div className="rounded-3xl bg-[#1e5631] p-6 text-white">
            <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-200">Every day</p>
            <h3 className="font-display mt-2 text-2xl font-bold">Free delivery over ₹499</h3>
            <p className="mt-2 text-sm leading-relaxed text-emerald-50/90">
              No code needed. The 5% tax and delivery fee are calculated transparently at preview — before you confirm.
            </p>
          </div>
          <div className="rounded-3xl bg-[#e4572e] p-6 text-white">
            <p className="text-xs font-extrabold uppercase tracking-widest text-orange-100">Zero-fee kitchens</p>
            <h3 className="font-display mt-2 text-2xl font-bold">Restaurants with ₹0 delivery</h3>
            <div className="mt-3 space-y-1.5">
              {freeDelivery.map((r) => (
                <Link key={r.id} to={`/restaurant/${r.id}`} className="flex items-center justify-between rounded-xl bg-white/15 px-3 py-2 text-sm font-bold hover:bg-white/25">
                  <span className="truncate">{r.name}</span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs">
                    <Star className="h-3.5 w-3.5" fill="currentColor" strokeWidth={0} /> {Number(r.rating).toFixed(1)}
                  </span>
                </Link>
              ))}
              {!loading && freeDelivery.length === 0 && <p className="text-sm text-orange-50">Check Explore for offers near you.</p>}
            </div>
          </div>
          <div className="rounded-3xl border border-stone-200 bg-white p-6">
            <p className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-widest text-[#c7431f]">
              <Clock className="h-4 w-4" /> Honest ETAs
            </p>
            <h3 className="font-display mt-2 text-2xl font-bold text-stone-900">Prep time + travel time</h3>
            <p className="mt-2 text-sm leading-relaxed text-stone-600">
              Every ETA on Twiggy Genie is computed the same documented way — dish prep plus a distance-based
              travel estimate. No invented delivery times.
            </p>
            <p className="mt-3 text-sm font-bold text-stone-800">
              Try: <span className="text-[#c7431f]">“arrives in 30 minutes”</span> with Genie.
            </p>
          </div>
        </div>

        {user && (
          <p className="mt-8 text-sm font-semibold text-stone-500">
            Welcome back, {user.name}. Your Genie remembers your <span className="text-stone-800">{user.diet}</span> preference
            {user.allergens.length ? <> and allergens ({user.allergens.join(', ')})</> : null}, and a default budget of {rs(user.default_budget)}.
          </p>
        )}
      </section>
    </div>
  );
}
