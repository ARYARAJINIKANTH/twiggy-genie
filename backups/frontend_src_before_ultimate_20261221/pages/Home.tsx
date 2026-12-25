import { Suspense, lazy, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Bike,
  Bot,
  ChefHat,
  Clock,
  Leaf,
  Lock,
  MapPin,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Wallet,
} from 'lucide-react';
import { api, rs, type Dish, type Restaurant } from '../services/api';
import { DishCard, RestaurantCard } from '../components/Cards';
import { DishSkeleton, Eyebrow, RestaurantSkeleton, Reveal, Tilt } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { GENIE_IMAGE, HERO_IMAGE, imageFor } from '../components/images';
import { ApiError } from '../services/api';

/* The 3D hero is code-split: Three.js only downloads after first paint. */
const Hero3D = lazy(() => import('../components/Hero3D'));

const CUISINE_IMAGES: Record<string, string> = {
  Biryani: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?q=80&w=700&auto=format&fit=crop',
  'South Indian': 'https://images.unsplash.com/photo-1630383249896-424e482df921?q=80&w=700&auto=format&fit=crop',
  Chinese: 'https://images.unsplash.com/photo-1585032226651-759b368d7246?q=80&w=700&auto=format&fit=crop',
  'North Indian': 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?q=80&w=700&auto=format&fit=crop',
  Healthy: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?q=80&w=700&auto=format&fit=crop',
  Seafood: 'https://images.unsplash.com/photo-1615141982883-c7ad0e69fd62?q=80&w=700&auto=format&fit=crop',
  'Street Food': 'https://images.unsplash.com/photo-1601050690597-df0568f70950?q=80&w=700&auto=format&fit=crop',
  Desserts: 'https://images.unsplash.com/photo-1551024506-0bccd828d307?q=80&w=700&auto=format&fit=crop',
};

const QUICK_CHIPS = ['Chicken biryani', 'Masala dosa', 'Paneer under ₹300', 'Healthy lunch'];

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

  const searchChip = (term: string) => {
    setQuery(term);
    navigate(`/explore?q=${encodeURIComponent(term)}&city=${encodeURIComponent(city)}`);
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

  const heroPick = featured[0];
  const marqueeCuisines = (cuisines.length ? cuisines.map((c) => c.name) : Object.keys(CUISINE_IMAGES));

  return (
    <div>
      {/* ---------------- cinematic 3D hero ---------------- */}
      <section className="texture-dots relative overflow-hidden border-b border-stone-200/70">
        <div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-[#ff6b35]/10 blur-3xl" />
        <div className="pointer-events-none absolute -left-40 bottom-0 h-80 w-80 rounded-full bg-[#153c32]/10 blur-3xl" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 pb-16 pt-10 sm:px-6 lg:grid-cols-2 lg:pt-16">
          <motion.div initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#ff6b35]/40 bg-white px-3 py-1.5 text-xs font-extrabold uppercase tracking-wide text-[#c7431f] shadow-sm">
              <Sparkles className="h-3.5 w-3.5" /> Genie-powered food ordering
            </span>
            <h1 className="mt-6 text-[52px] font-extrabold leading-[0.98] tracking-tight text-stone-900 sm:text-7xl">
              Your cravings.
              <br />
              <span className="font-display font-semibold italic text-[#ff6b35]">Our intelligence.</span>
            </h1>
            <p className="mt-5 max-w-lg text-[17px] leading-relaxed text-stone-600">
              Discover incredible food, personalised by Genie and delivered with a little magic. Browse 120 real
              restaurants and 3,000 dishes — or just tell Genie what you crave. It checks your diet, allergens and
              budget in backend code, and asks before anything is ordered.
            </p>

            <form onSubmit={submitSearch} className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
              <label className="relative shrink-0">
                <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-[#ff6b35]" />
                <select
                  value={city}
                  onChange={(e) => pickCity(e.target.value)}
                  className="w-full rounded-full border border-stone-300 bg-white py-3.5 pl-11 pr-4 text-[15px] font-bold text-stone-800 shadow-sm outline-none transition focus:border-[#ff6b35] sm:w-44"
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
                  placeholder="What are you craving today?"
                  className="w-full rounded-full border border-stone-300 bg-white py-3.5 pl-12 pr-28 text-[15px] font-medium shadow-sm outline-none transition focus:border-[#ff6b35] focus:shadow-[0_0_0_4px_rgba(255,107,53,0.15)]"
                />
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  type="submit"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full bg-[#ff6b35] px-5 py-2.5 text-sm font-bold text-white shadow transition hover:bg-[#e4572e]"
                >
                  Find food
                </motion.button>
              </div>
            </form>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {QUICK_CHIPS.map((chip) => (
                <button
                  key={chip}
                  onClick={() => searchChip(chip)}
                  className="rounded-full border border-stone-300 bg-white/80 px-3.5 py-1.5 text-[13px] font-bold text-stone-700 shadow-sm transition hover:border-[#ff6b35] hover:text-[#e4572e]"
                >
                  {chip}
                </button>
              ))}
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <motion.span whileTap={{ scale: 0.97 }} className="inline-block">
                <Link
                  to="/genie"
                  className="inline-flex items-center gap-2 rounded-full bg-[#153c32] px-6 py-3.5 text-[15px] font-bold text-white shadow-lg shadow-[#153c32]/25 transition hover:bg-[#ff6b35]"
                >
                  <Sparkles className="h-5 w-5 text-amber-300" /> Ask Genie to find your perfect meal
                </Link>
              </motion.span>
              <Link to="/explore" className="inline-flex items-center gap-1.5 text-[15px] font-bold text-[#c7431f] hover:underline">
                Browse restaurants <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-9 grid max-w-lg grid-cols-3 gap-3 text-center">
              {[
                { icon: ShieldCheck, label: 'Diet & allergen safety', sub: 'checked in backend' },
                { icon: Wallet, label: 'Budget-aware picks', sub: 'Genie Match ranking' },
                { icon: Bike, label: 'Honest ETAs', sub: 'prep + travel model' },
              ].map(({ icon: Icon, label, sub }) => (
                <div key={label} className="rounded-2xl border border-stone-200/80 bg-white/85 px-3 py-3.5 card-shadow">
                  <Icon className="mx-auto h-5 w-5 text-[#153c32]" />
                  <p className="mt-1.5 text-xs font-extrabold leading-tight text-stone-800">{label}</p>
                  <p className="text-[11px] font-medium text-stone-500">{sub}</p>
                </div>
              ))}
            </div>
          </motion.div>

          {/* 3D centrepiece */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.8, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className="relative"
          >
            <div className="texture-dots card-shadow-lg relative h-[420px] overflow-hidden rounded-[36px] border border-white bg-[#f4ebdd] lg:h-[540px]">
              <Suspense
                fallback={<img src={HERO_IMAGE} alt="A table of freshly prepared food" className="h-full w-full object-cover" />}
              >
                <Hero3D />
              </Suspense>

              <span className="glass absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-extrabold text-[#153c32] shadow">
                <ShieldCheck className="h-3.5 w-3.5 text-[#1e5631]" /> Backend-checked safety
              </span>

              {heroPick && (
                <Link
                  to={`/restaurant/${heroPick.id}`}
                  className="glass float-soft absolute right-4 top-4 hidden items-center gap-2 rounded-2xl px-3 py-2 text-left shadow sm:inline-flex"
                >
                  <Star className="h-4 w-4 text-amber-500" fill="currentColor" strokeWidth={0} />
                  <span>
                    <span className="block max-w-36 truncate text-xs font-extrabold text-stone-900">{heroPick.name}</span>
                    <span className="block text-[11px] font-semibold text-stone-500">
                      {Number(heroPick.rating).toFixed(1)}★ · {heroPick.cuisine}
                    </span>
                  </span>
                </Link>
              )}

              <div className="glass absolute inset-x-4 bottom-4 flex items-center gap-3 rounded-[20px] border border-white/70 p-3.5 shadow-xl sm:inset-x-5 sm:bottom-5">
                <img src={GENIE_IMAGE} alt="" className="h-12 w-12 shrink-0 rounded-2xl object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-extrabold text-stone-900">“Something spicy under ₹300, no peanuts — I'm vegetarian.”</p>
                  <p className="truncate text-xs font-semibold text-stone-500">
                    Genie finds safe matches, previews your cart, and waits for your YES.
                  </p>
                </div>
                <Link
                  to="/genie"
                  className="shrink-0 rounded-full bg-[#ff6b35] px-4 py-2.5 text-sm font-bold text-white shadow transition hover:bg-[#e4572e]"
                >
                  Try it
                </Link>
              </div>
            </div>
            <p className="mt-3 text-center text-[11px] font-semibold text-stone-400">
              Move your cursor over the burger — real-time 3D, rendered in your browser.
            </p>
          </motion.div>
        </div>
      </section>

      {/* ---------------- cuisine marquee ---------------- */}
      <div className="overflow-hidden bg-[#153c32] py-3" aria-hidden>
        <div className="marquee-track flex w-max items-center gap-8 pr-8">
          {[...marqueeCuisines, ...marqueeCuisines].map((name, i) => (
            <span key={`${name}-${i}`} className="inline-flex items-center gap-8 text-sm font-extrabold uppercase tracking-[0.2em] text-amber-50/90">
              {name} <Sparkles className="h-3.5 w-3.5 text-[#ff6b35]" />
            </span>
          ))}
        </div>
      </div>

      {notice && (
        <div className="mx-auto mt-6 max-w-7xl px-4 sm:px-6">
          <p className="rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-800">{notice}</p>
        </div>
      )}

      {/* ---------------- cuisines ---------------- */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <Reveal>
          <div className="flex items-end justify-between gap-4">
            <div>
              <Eyebrow>Explore cuisines</Eyebrow>
              <h2 className="font-display mt-2 text-4xl font-bold text-stone-900">What are you craving?</h2>
              <p className="mt-1 text-sm font-medium text-stone-500">Popular cuisines near you</p>
            </div>
            <Link to="/explore" className="hidden items-center gap-1 text-sm font-bold text-[#c7431f] hover:underline sm:inline-flex">
              All restaurants <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </Reveal>
        <div className="mt-7 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {cuisines.map((c, i) => (
            <Reveal key={c.name} delay={Math.min(i * 0.05, 0.3)}>
              <Tilt max={7}>
                <Link
                  to={`/explore?cuisine=${encodeURIComponent(c.name)}&city=${encodeURIComponent(city)}`}
                  className="card-shadow group block overflow-hidden rounded-[24px] border border-stone-200/80 bg-white"
                >
                  <div className="relative h-28 overflow-hidden">
                    <img
                      src={CUISINE_IMAGES[c.name] || HERO_IMAGE}
                      alt={c.name}
                      className="h-full w-full object-cover transition duration-700 group-hover:scale-107"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/35 to-transparent" />
                    <span className="glass absolute bottom-2.5 left-2.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold text-[#153c32]">
                      {c.restaurant_count} places
                    </span>
                  </div>
                  <p className="px-4 py-3 text-[15px] font-extrabold text-stone-900 transition group-hover:text-[#e4572e]">{c.name}</p>
                </Link>
              </Tilt>
            </Reveal>
          ))}
          {loading &&
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="skeleton h-40 rounded-[24px]" aria-hidden />
            ))}
        </div>
      </section>

      {/* ---------------- featured ---------------- */}
      <section className="border-y border-stone-200/70 bg-white/60">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
          <Reveal>
            <div className="flex items-end justify-between gap-4">
              <div>
                <Eyebrow>Trending restaurants</Eyebrow>
                <h2 className="font-display mt-2 text-4xl font-bold text-stone-900">Featured kitchens</h2>
                <p className="mt-1 text-sm font-medium text-stone-500">Top-rated and open now in {city}</p>
              </div>
              <Link to="/explore" className="inline-flex items-center gap-1 text-sm font-bold text-[#c7431f] hover:underline">
                See all <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </Reveal>
          <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {loading
              ? Array.from({ length: 4 }).map((_, i) => <RestaurantSkeleton key={i} />)
              : featured.map((r, i) => (
                  <Reveal key={r.id} delay={Math.min(i * 0.06, 0.35)}>
                    <RestaurantCard restaurant={r} />
                  </Reveal>
                ))}
          </div>
          {!loading && featured.length === 0 && <p className="mt-6 text-sm font-semibold text-stone-500">No restaurants found.</p>}
        </div>
      </section>

      {/* ---------------- trending dishes ---------------- */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <Reveal>
          <div className="flex items-center gap-2.5">
            <ChefHat className="h-7 w-7 text-[#ff6b35]" />
            <div>
              <h2 className="font-display text-4xl font-bold text-stone-900">Trending dishes</h2>
              <p className="mt-0.5 text-sm font-medium text-stone-500">Loved right now — add straight to your cart.</p>
            </div>
          </div>
        </Reveal>
        <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {loading
            ? Array.from({ length: 4 }).map((_, i) => <DishSkeleton key={i} />)
            : trending.map((d, i) => (
                <Reveal key={d.id} delay={Math.min(i * 0.06, 0.35)}>
                  <DishCard dish={d} onAdd={addDish} />
                </Reveal>
              ))}
        </div>

        <div className="mt-12 grid gap-5 lg:grid-cols-3">
          <Reveal>
            <div className="texture-dots-light h-full rounded-[28px] bg-[#153c32] p-6 text-white card-shadow-lg">
              <p className="text-xs font-extrabold uppercase tracking-widest text-amber-200">Every day</p>
              <h3 className="font-display mt-2 text-[26px] font-bold">Free delivery over ₹499</h3>
              <p className="mt-2 text-sm leading-relaxed text-emerald-50/90">
                No code needed. The 5% tax and delivery fee are calculated transparently at preview — before you confirm.
              </p>
            </div>
          </Reveal>
          <Reveal delay={0.08}>
            <div className="h-full rounded-[28px] bg-[#ff6b35] p-6 text-white card-shadow-lg">
              <p className="text-xs font-extrabold uppercase tracking-widest text-orange-100">Zero-fee kitchens</p>
              <h3 className="font-display mt-2 text-[26px] font-bold">Restaurants with ₹0 delivery</h3>
              <div className="mt-3 space-y-1.5">
                {freeDelivery.map((r) => (
                  <Link
                    key={r.id}
                    to={`/restaurant/${r.id}`}
                    className="flex items-center justify-between rounded-xl bg-white/15 px-3 py-2 text-sm font-bold transition hover:bg-white/25"
                  >
                    <span className="truncate">{r.name}</span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs">
                      <Star className="h-3.5 w-3.5" fill="currentColor" strokeWidth={0} /> {Number(r.rating).toFixed(1)}
                    </span>
                  </Link>
                ))}
                {!loading && freeDelivery.length === 0 && <p className="text-sm text-orange-50">Check Explore for offers near you.</p>}
              </div>
            </div>
          </Reveal>
          <Reveal delay={0.16}>
            <div className="card-shadow h-full rounded-[28px] border border-stone-200/80 bg-white p-6">
              <p className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-widest text-[#c7431f]">
                <Clock className="h-4 w-4" /> Honest ETAs
              </p>
              <h3 className="font-display mt-2 text-[26px] font-bold text-stone-900">Prep time + travel time</h3>
              <p className="mt-2 text-sm leading-relaxed text-stone-600">
                Every ETA on Twiggy Genie is computed the same documented way — dish prep plus a distance-based
                travel estimate. No invented delivery times.
              </p>
              <p className="mt-3 text-sm font-bold text-stone-800">
                Try: <span className="text-[#c7431f]">“arrives in 30 minutes”</span> with Genie.
              </p>
            </div>
          </Reveal>
        </div>

        {user && (
          <p className="mt-8 text-sm font-semibold text-stone-500">
            Welcome back, {user.name}. Your Genie remembers your <span className="text-stone-800">{user.diet}</span> preference
            {user.allergens.length ? <> and allergens ({user.allergens.join(', ')})</> : null}, and a default budget of {rs(user.default_budget)}.
          </p>
        )}
      </section>

      {/* ---------------- meet Genie ---------------- */}
      <section className="border-y border-stone-200/70 bg-[#f4ebdd]/70">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2">
          <Reveal>
            <div>
              <Eyebrow>Meet Genie</Eyebrow>
              <h2 className="font-display mt-3 text-4xl font-bold leading-tight text-stone-900 sm:text-5xl">
                Not sure what to eat? <span className="italic text-[#ff6b35]">Let Genie decide.</span>
              </h2>
              <p className="mt-4 max-w-lg text-[16px] leading-relaxed text-stone-600">
                Genie searches real restaurants, filters every dish through the backend Trust Engine for your diet,
                allergens and budget, and only ever asks you to confirm — it never orders on its own.
              </p>
              <ul className="mt-6 space-y-3 text-[15px] font-semibold text-stone-700">
                {[
                  'Understands “spicy, in 30 minutes, no peanuts” in plain words',
                  'Checks safety again at cart, preview and placement',
                  'A preview with totals first — you reply YES to place',
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2.5">
                    <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#153c32]" /> {line}
                  </li>
                ))}
              </ul>
              <Link
                to="/genie"
                className="mt-7 inline-flex items-center gap-2 rounded-full bg-[#153c32] px-6 py-3.5 text-[15px] font-bold text-white shadow-lg shadow-[#153c32]/25 transition hover:bg-[#ff6b35]"
              >
                <Sparkles className="h-5 w-5 text-amber-300" /> Meet Genie AI
              </Link>
            </div>
          </Reveal>

          <Reveal delay={0.12}>
            <div className="relative">
              <img
                src={imageFor('Biryani', 'genie-orbit-1')}
                alt=""
                className="float-soft absolute -left-4 -top-6 z-10 hidden h-16 w-16 rounded-full border-4 border-white object-cover shadow-xl sm:block"
                loading="lazy"
              />
              <img
                src={imageFor('South Indian', 'genie-orbit-2')}
                alt=""
                className="float-soft-slow absolute -right-3 top-16 z-10 hidden h-20 w-20 rounded-full border-4 border-white object-cover shadow-xl sm:block"
                loading="lazy"
              />
              <img
                src={imageFor('Desserts', 'genie-orbit-3')}
                alt=""
                className="float-soft absolute -bottom-6 right-10 z-10 hidden h-14 w-14 rounded-full border-4 border-white object-cover shadow-xl sm:block"
                loading="lazy"
                style={{ animationDelay: '1.2s' }}
              />

              <div className="card-shadow-lg relative overflow-hidden rounded-[28px] border border-stone-200/80 bg-white p-5 sm:p-6">
                <div className="flex items-center gap-3 border-b border-stone-100 pb-4">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#153c32] text-[#ff6b35]">
                    <Sparkles className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-[15px] font-extrabold text-stone-900">Genie</p>
                    <p className="text-xs font-semibold text-stone-500">AI food concierge · Trust Engine protected</p>
                  </div>
                  <span className="pulse-dot ml-auto h-2.5 w-2.5 rounded-full bg-emerald-500" aria-hidden />
                </div>

                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: 0.15, duration: 0.45 }}
                  className="mt-4 ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-[#153c32] px-4 py-3 text-sm font-semibold text-white"
                >
                  “I want something spicy under ₹300, no peanuts.”
                </motion.div>
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: 0.5, duration: 0.45 }}
                  className="mt-3 max-w-[88%] rounded-2xl rounded-bl-md bg-[#f4ebdd] px-4 py-3 text-sm font-medium leading-relaxed text-stone-700"
                >
                  Checking your vegetarian diet, peanut allergy and budget…
                  <span className="mt-2 flex flex-wrap gap-1.5">
                    {['search_restaurants', 'trust_engine', 'preview_order'].map((tool) => (
                      <span key={tool} className="rounded-full bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-[#153c32] shadow-sm">
                        {tool}
                      </span>
                    ))}
                  </span>
                </motion.div>

                {trending[0] ? (
                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: 0.85, duration: 0.45 }}
                    className="mt-4 flex items-center gap-3 rounded-2xl border border-stone-200/80 bg-white p-3 card-shadow"
                  >
                    <img
                      src={imageFor(trending[0].cuisine, trending[0].id, trending[0].image_url)}
                      alt={trending[0].name}
                      className="h-14 w-14 rounded-xl object-cover"
                      loading="lazy"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-extrabold text-stone-900">{trending[0].name}</p>
                      <p className="truncate text-xs font-semibold text-stone-500">
                        {trending[0].restaurant_name} · {rs(trending[0].price)}
                      </p>
                    </div>
                    <Link
                      to="/genie"
                      className="shrink-0 rounded-full bg-[#ff6b35] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#e4572e]"
                    >
                      Ask Genie
                    </Link>
                  </motion.div>
                ) : (
                  <div className="skeleton mt-4 h-20 rounded-2xl" aria-hidden />
                )}
                <p className="mt-3 text-[11px] font-medium text-stone-400">
                  Illustrative preview — the dish above is pulled live from the menu. Open Genie to run it for real.
                </p>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ---------------- why Twiggy Genie ---------------- */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <Reveal className="text-center">
          <Eyebrow>Why Twiggy Genie</Eyebrow>
          <h2 className="font-display mt-2 text-4xl font-bold text-stone-900">Intelligence behind every order</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm font-medium text-stone-500">
            Real advantages, enforced in backend code — not marketing claims.
          </p>
        </Reveal>
        <div className="mt-9 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: Sparkles,
              title: 'Personalised discovery',
              body: 'Genie Match ranks safe dishes by your budget, spice, ETA target and ratings — deterministically, with an explanation for every pick.',
            },
            {
              icon: Leaf,
              title: 'Dietary-aware recommendations',
              body: 'Vegetarian, Jain, eggetarian and non-veg rules come from the dataset classification. Unknown classification is treated as unsafe.',
            },
            {
              icon: ShieldAlert,
              title: 'Allergen protection',
              body: 'Your allergens are checked at search, recommendation, add-to-cart, preview and placement. Overlapping dishes simply never reach your cart.',
            },
            {
              icon: Wallet,
              title: 'Smart budget control',
              body: 'Explicit budgets filter recommendations; totals are shown at preview, and orders over ₹2,000 demand a second explicit confirmation.',
            },
            {
              icon: Bot,
              title: 'MCP-powered ordering',
              body: 'External AI clients can order through the same eight authenticated MCP tools — search, menu, cart, preview, place, track — over Streamable HTTP.',
            },
            {
              icon: Lock,
              title: 'Secure order confirmation',
              body: 'Every order needs a backend-generated, single-use, expiring confirmation ID bound to your cart. Nothing is ever auto-placed.',
            },
          ].map(({ icon: Icon, title, body }, i) => (
            <Reveal key={title} delay={Math.min(i * 0.06, 0.3)}>
              <Tilt max={5} className="h-full">
                <div className="card-shadow group h-full rounded-[24px] border border-stone-200/80 bg-white p-6 transition group-hover:border-[#ff6b35]/40">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f4ebdd] text-[#153c32] transition group-hover:bg-[#153c32] group-hover:text-[#ff6b35]">
                    <Icon className="h-6 w-6" />
                  </span>
                  <h3 className="mt-4 text-lg font-extrabold text-stone-900">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-stone-600">{body}</p>
                </div>
              </Tilt>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ---------------- final CTA ---------------- */}
      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
        <Reveal>
          <div className="texture-dots-light card-shadow-lg relative overflow-hidden rounded-[36px] bg-[#153c32] px-6 py-14 text-center text-white sm:px-12">
            <div className="pointer-events-none absolute -left-20 -top-20 h-64 w-64 rounded-full bg-[#ff6b35]/20 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 -right-16 h-64 w-64 rounded-full bg-amber-300/10 blur-3xl" />
            <p className="relative text-xs font-extrabold uppercase tracking-[0.25em] text-amber-200">Twiggy Genie</p>
            <h2 className="font-display relative mx-auto mt-3 max-w-2xl text-4xl font-bold leading-tight sm:text-5xl">
              Good food. <span className="italic text-[#ff6b35]">Great mood.</span>
            </h2>
            <p className="relative mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-emerald-50/85">
              Tell Genie what you crave. It will find something delicious that is safe for you, preview the bill,
              and wait for your YES.
            </p>
            <div className="relative mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/genie"
                className="inline-flex items-center gap-2 rounded-full bg-[#ff6b35] px-7 py-3.5 text-[15px] font-bold text-white shadow-lg transition hover:bg-[#e4572e]"
              >
                <Sparkles className="h-5 w-5" /> Ask Genie
              </Link>
              <Link
                to="/explore"
                className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-7 py-3.5 text-[15px] font-bold text-white backdrop-blur transition hover:bg-white/20"
              >
                Explore restaurants <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
}
