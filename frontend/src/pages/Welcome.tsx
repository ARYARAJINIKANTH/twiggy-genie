import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, useScroll, useTransform } from 'framer-motion';
import {
  ArrowRight,
  Bike,
  Bot,
  ChevronDown,
  Leaf,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { api, type Dish, type Restaurant } from '../services/api';
import { DishCard, RestaurantCard } from '../components/Cards';
import { DishSkeleton, Eyebrow, RestaurantSkeleton, Reveal } from '../components/ui';
import ThemeSwitcher from '../components/ThemeSwitcher';
import { HERO_IMAGE, imageFor } from '../components/images';

/* The cinematic 3D scene is code-split: first paint never waits on WebGL. */
const Welcome3D = lazy(() => import('../components/Welcome3D'));

const EXAMPLE_PROMPTS = [
  'Find spicy vegetarian food under ₹300.',
  'Show me Jain-friendly restaurants.',
  'Find food without peanuts.',
  'Recommend something for dinner.',
  'Add two portions of paneer dosa.',
];

export default function Welcome() {
  const navigate = useNavigate();
  const heroRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ['start start', 'end start'] });
  const contentY = useTransform(scrollYProgress, [0, 1], [0, 90]);
  const contentOpacity = useTransform(scrollYProgress, [0, 0.75], [1, 0]);

  const [dishes, setDishes] = useState<Dish[]>([]);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [cuisineFilter, setCuisineFilter] = useState('All');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const [meta, rests, found] = await Promise.all([
          api.meta(),
          api.restaurants({ open_only: true, limit: 60 }),
          api.search({ limit: 12 }),
        ]);
        setCuisines(meta.cuisines.map((c) => c.name));
        setRestaurants([...rests.restaurants].sort((a, b) => b.rating - a.rating).slice(0, 4));
        setDishes(found.dishes.slice(0, 8));
      } catch {
        /* preview sections degrade to skeletons/empty states */
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const gotoSignup = () => navigate('/login?mode=signup');
  const visibleDishes =
    cuisineFilter === 'All' ? dishes : dishes.filter((d) => (d.cuisine || '').toLowerCase() === cuisineFilter.toLowerCase());
  const scrollToExperience = () => document.getElementById('experience')?.scrollIntoView({ behavior: 'smooth' });

  return (
    <div className="tg-bg tg-ink min-h-screen">
      {/* ---------- welcome top bar ---------- */}
      <header className="fixed inset-x-0 top-0 z-40 px-3 pt-3 sm:px-5">
        <div className="glass-dark mx-auto flex h-16 max-w-7xl items-center gap-3 rounded-[20px] border border-white/15 px-3 shadow-2xl sm:px-4">
          <Link to="/" className="flex items-center gap-2.5" aria-label="Twiggy Genie welcome">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#ff6b35] text-white shadow-lg">
              <Sparkles className="h-5 w-5" strokeWidth={2.2} />
            </span>
            <span className="leading-none">
              <span className="block text-[16px] font-extrabold tracking-tight text-white">
                Twiggy<span className="text-[#ff6b35]">Genie</span>
              </span>
              <span className="mt-0.5 block text-[8.5px] font-bold uppercase tracking-[0.2em] text-stone-300">
                Powered by intelligent food discovery
              </span>
            </span>
          </Link>

          <nav className="ml-auto hidden items-center gap-1 lg:flex" aria-label="Welcome sections">
            {[
              ['Experience', 'experience'],
              ['Meet Genie', 'genie'],
              ['Safety', 'safety'],
              ['Restaurants', 'restaurants'],
            ].map(([label, id]) => (
              <button
                key={id}
                onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })}
                className="rounded-full px-3.5 py-2 text-sm font-semibold text-stone-200 transition hover:bg-white/10 hover:text-white"
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2 lg:ml-3">
            <ThemeSwitcher light />
            <Link
              to="/login"
              className="hidden h-10 items-center rounded-full px-4 text-sm font-bold text-white transition hover:bg-white/10 sm:inline-flex"
            >
              Log in
            </Link>
            <motion.button
              whileTap={{ scale: 0.96 }}
              onClick={gotoSignup}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#ff6b35] px-4 text-sm font-bold text-white shadow-lg shadow-[#ff6b35]/40 transition hover:bg-[#e4572e]"
            >
              Get Started <ArrowRight className="h-4 w-4" />
            </motion.button>
          </div>
        </div>
      </header>

      {/* ---------- 1 · cinematic 3D hero ---------- */}
      <section ref={heroRef} className="texture-dots-light relative flex min-h-svh items-center overflow-hidden bg-[#0d2a22]">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(1000px_620px_at_70%_10%,rgba(255,107,53,0.22),transparent_60%),radial-gradient(800px_560px_at_10%_90%,rgba(21,60,50,0.55),transparent_60%)]" />
        <Suspense
          fallback={
            <div className="absolute inset-0">
              <img src={HERO_IMAGE} alt="" className="h-full w-full object-cover opacity-60" />
            </div>
          }
        >
          <Welcome3D className="absolute inset-0" />
        </Suspense>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#0d2a22] to-transparent" />

        <motion.div
          style={{ y: contentY, opacity: contentOpacity }}
          className="relative z-10 mx-auto w-full max-w-7xl px-4 pb-28 pt-36 text-center sm:px-6"
        >
          <motion.p
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.1 }}
            className="text-[11px] font-extrabold uppercase tracking-[0.34em] text-amber-200"
          >
            Twiggy Genie · Powered by intelligent food discovery
          </motion.p>
          <motion.h1
            initial={{ opacity: 0, y: 26 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.85, delay: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="font-display mx-auto mt-5 max-w-4xl text-[54px] font-bold leading-[1.02] tracking-tight text-white sm:text-7xl lg:text-[86px]"
          >
            Food, reimagined
            <br />
            with <span className="italic text-[#ff6b35]">intelligence.</span>
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.38 }}
            className="mx-auto mt-6 max-w-2xl text-[17px] leading-relaxed text-stone-200 sm:text-lg"
          >
            Your personal AI food companion. Discover delicious meals, explore restaurants and order smarter with
            Twiggy Genie.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.52 }}
            className="mt-9 flex flex-wrap items-center justify-center gap-3"
          >
            <motion.button
              whileTap={{ scale: 0.96 }}
              onClick={gotoSignup}
              className="inline-flex items-center gap-2 rounded-full bg-[#ff6b35] px-8 py-4 text-base font-extrabold text-white shadow-2xl shadow-[#ff6b35]/40 transition hover:bg-[#e4572e]"
            >
              Get Started <ArrowRight className="h-5 w-5" />
            </motion.button>
            <button
              onClick={scrollToExperience}
              className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-8 py-4 text-base font-bold text-white backdrop-blur transition hover:bg-white/20"
            >
              Explore the Experience <ChevronDown className="h-5 w-5" />
            </button>
          </motion.div>
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8, delay: 0.7 }}
            className="mt-8 text-xs font-bold uppercase tracking-[0.2em] text-stone-400"
          >
            120 real restaurants · 3,000 dishes · MCP-powered ordering
          </motion.p>
        </motion.div>

        <button
          onClick={scrollToExperience}
          className="absolute bottom-6 left-1/2 z-10 -translate-x-1/2 text-stone-300 transition hover:text-white"
          aria-label="Scroll to explore the experience"
        >
          <motion.span animate={{ y: [0, 8, 0] }} transition={{ repeat: Infinity, duration: 1.8, ease: 'easeInOut' }} className="block">
            <ChevronDown className="h-7 w-7" />
          </motion.span>
        </button>
      </section>

      {/* ---------- 2 · interactive discovery preview (real data) ---------- */}
      <section id="experience" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-16 sm:px-6">
        <Reveal className="text-center">
          <Eyebrow>Live preview</Eyebrow>
          <h2 className="font-display mt-2 text-4xl font-bold sm:text-5xl">
            Food discovery, <span className="italic text-[#ff6b35]">alive</span>
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed tg-muted">
            This is the real menu — 120 restaurants and 3,000 dishes from the live backend. Filter by cuisine, then
            create a free account to add dishes to your cart.
          </p>
        </Reveal>
        <Reveal delay={0.08}>
          <div className="no-scrollbar mt-7 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Filter dishes by cuisine">
            {['All', ...cuisines].map((c) => (
              <button
                key={c}
                role="tab"
                aria-selected={cuisineFilter === c}
                onClick={() => setCuisineFilter(c)}
                className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold shadow-sm transition ${
                  cuisineFilter === c
                    ? 'bg-[#153c32] text-white shadow-[#153c32]/25'
                    : 'tg-surface tg-border tg-ink2 border hover:border-[#ff6b35] hover:text-[#e4572e]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </Reveal>
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {loading
            ? Array.from({ length: 4 }).map((_, i) => <DishSkeleton key={i} />)
            : visibleDishes.slice(0, 4).map((d, i) => (
                <Reveal key={d.id} delay={Math.min(i * 0.06, 0.3)}>
                  <DishCard dish={d} onAdd={gotoSignup} />
                </Reveal>
              ))}
        </div>
        {!loading && visibleDishes.length === 0 && (
          <p className="tg-surface tg-border mt-6 rounded-2xl border px-5 py-8 text-center text-sm font-semibold tg-muted">
            No preview dishes for {cuisineFilter} in this sample —{' '}
            <button onClick={() => setCuisineFilter('All')} className="font-bold text-[#e4572e] hover:underline">
              show all
            </button>{' '}
            or create an account to search the full menu.
          </p>
        )}
      </section>

      {/* ---------- 3 · meet Genie ---------- */}
      <section id="genie" className="tg-bgsoft scroll-mt-24 border-y tg-border">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2">
          <Reveal>
            <div>
              <Eyebrow>Meet your AI food companion</Eyebrow>
              <h2 className="font-display mt-3 text-4xl font-bold leading-tight sm:text-5xl">
                Tell Genie what you crave. <span className="italic text-[#ff6b35]">It handles the rest — safely.</span>
              </h2>
              <p className="mt-4 max-w-lg text-[16px] leading-relaxed tg-ink2">
                Genie searches real restaurants, filters every dish through the backend Trust Engine for your diet,
                allergens and budget, previews your bill — and only ever orders after you say YES.
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                {EXAMPLE_PROMPTS.map((p) => (
                  <button
                    key={p}
                    onClick={gotoSignup}
                    className="tg-surface tg-border rounded-full border px-3.5 py-2 text-[13px] font-bold tg-ink2 shadow-sm transition hover:border-[#ff6b35] hover:text-[#e4572e]"
                  >
                    “{p}”
                  </button>
                ))}
              </div>
              <button
                onClick={gotoSignup}
                className="mt-7 inline-flex items-center gap-2 rounded-full bg-[#153c32] px-6 py-3.5 text-[15px] font-bold text-white shadow-lg shadow-[#153c32]/25 transition hover:bg-[#ff6b35]"
              >
                <Sparkles className="h-5 w-5 text-amber-300" /> Try Genie free
              </button>
            </div>
          </Reveal>

          <Reveal delay={0.12}>
            <div className="tg-surface card-shadow-lg relative overflow-hidden rounded-[28px] border tg-border p-5 sm:p-6">
              <div className="flex items-center gap-3 border-b tg-border pb-4">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#153c32] text-[#ff6b35]">
                  <Bot className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-[15px] font-extrabold tg-ink">Genie</p>
                  <p className="text-xs font-semibold tg-muted">AI food concierge · Trust Engine protected</p>
                </div>
                <span className="pulse-dot ml-auto h-2.5 w-2.5 rounded-full bg-emerald-500" aria-hidden />
              </div>
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.15, duration: 0.45 }}
                className="ml-auto mt-4 max-w-[85%] rounded-2xl rounded-br-md bg-[#153c32] px-4 py-3 text-sm font-semibold text-white"
              >
                “I want something spicy under ₹300, no peanuts — I'm vegetarian.”
              </motion.div>
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: 0.5, duration: 0.45 }}
                className="tg-bgsoft mt-3 max-w-[88%] rounded-2xl rounded-bl-md px-4 py-3 text-sm font-medium leading-relaxed tg-ink2"
              >
                Checking your vegetarian diet, peanut allergy and budget in backend code…
                <span className="mt-2 flex flex-wrap gap-1.5">
                  {['search_restaurants', 'trust_engine', 'preview_order'].map((tool) => (
                    <span key={tool} className="tg-surface rounded-full px-2 py-0.5 font-mono text-[10px] font-bold tg-forestac shadow-sm">
                      {tool}
                    </span>
                  ))}
                </span>
              </motion.div>
              {dishes[0] ? (
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: 0.85, duration: 0.45 }}
                  className="mt-4 flex items-center gap-3 rounded-2xl border tg-border tg-surface p-3 card-shadow"
                >
                  <img
                    src={imageFor(dishes[0].cuisine, dishes[0].id, dishes[0].image_url)}
                    alt={dishes[0].name}
                    className="h-14 w-14 rounded-xl object-cover"
                    loading="lazy"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-extrabold tg-ink">{dishes[0].name}</p>
                    <p className="truncate text-xs font-semibold tg-muted">
                      {dishes[0].restaurant_name} · ₹{dishes[0].price}
                    </p>
                  </div>
                  <button
                    onClick={gotoSignup}
                    className="shrink-0 rounded-full bg-[#ff6b35] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#e4572e]"
                  >
                    Ask Genie
                  </button>
                </motion.div>
              ) : (
                <div className="skeleton mt-4 h-20 rounded-2xl" aria-hidden />
              )}
              <p className="mt-3 text-[11px] font-medium tg-faint">
                Illustrative preview — the dish above is pulled live from the menu. Create an account to run Genie for real.
              </p>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ---------- 4 · dietary & allergen protection ---------- */}
      <section id="safety" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-16 sm:px-6">
        <Reveal className="text-center">
          <Eyebrow>Smart protection</Eyebrow>
          <h2 className="font-display mt-2 text-4xl font-bold sm:text-5xl">Safety enforced in code, not promises</h2>
        </Reveal>
        <div className="mt-9 grid gap-5 md:grid-cols-3">
          {[
            {
              icon: Leaf,
              title: 'Dietary-aware recommendations',
              body: 'Vegetarian, Jain, eggetarian and non-veg rules come from the dataset classification. Unknown classification is always treated as unsafe.',
            },
            {
              icon: ShieldAlert,
              title: 'Allergen protection',
              body: 'Your allergens are checked at search, recommendation, add-to-cart, preview and placement. Overlapping dishes never reach your cart.',
            },
            {
              icon: Lock,
              title: 'Explicit confirmation',
              body: 'Every order needs a backend-generated, single-use, expiring confirmation ID bound to your cart — and orders over ₹2,000 ask twice.',
            },
          ].map(({ icon: Icon, title, body }, i) => (
            <Reveal key={title} delay={i * 0.08}>
              <div className="tg-surface card-shadow h-full rounded-[24px] border tg-border p-6">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl tg-chip tg-forestac">
                  <Icon className="h-6 w-6" />
                </span>
                <h3 className="mt-4 text-lg font-extrabold tg-ink">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed tg-ink2">{body}</p>
              </div>
            </Reveal>
          ))}
        </div>
        <Reveal delay={0.1}>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-sm font-bold tg-muted">
            <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4.5 w-4.5 tg-forestac" /> Trust Engine hard filters</span>
            <span className="inline-flex items-center gap-2"><Wallet className="h-4.5 w-4.5 tg-forestac" /> Budget-aware Genie Match</span>
            <span className="inline-flex items-center gap-2"><Bike className="h-4.5 w-4.5 tg-forestac" /> Honest prep + travel ETAs</span>
          </div>
        </Reveal>
      </section>

      {/* ---------- 5 · intelligent recommendations (real data) ---------- */}
      <section id="restaurants" className="tg-bgsoft scroll-mt-24 border-y tg-border">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <Reveal>
            <div className="flex items-end justify-between gap-4">
              <div>
                <Eyebrow>Intelligent recommendations</Eyebrow>
                <h2 className="font-display mt-2 text-4xl font-bold sm:text-5xl">Top-rated kitchens, open now</h2>
              </div>
              <button onClick={gotoSignup} className="hidden shrink-0 items-center gap-1 text-sm font-bold tg-brandink hover:underline sm:inline-flex">
                Explore all after signup <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </Reveal>
          <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {loading
              ? Array.from({ length: 4 }).map((_, i) => <RestaurantSkeleton key={i} />)
              : restaurants.map((r, i) => (
                  <Reveal key={r.id} delay={Math.min(i * 0.06, 0.3)}>
                    <RestaurantCard restaurant={r} />
                  </Reveal>
                ))}
          </div>
          <p className="mt-4 text-xs font-semibold tg-faint">
            Restaurant cards open the real menu — you'll be asked to log in first, so your cart and safety profile stay private.
          </p>
        </div>
      </section>

      {/* ---------- 6 · final CTA ---------- */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <Reveal>
          <div className="texture-dots-light card-shadow-lg relative overflow-hidden rounded-[36px] bg-[#0e2c25] px-6 py-14 text-center text-white sm:px-12">
            <div className="pointer-events-none absolute -left-20 -top-20 h-64 w-64 rounded-full bg-[#ff6b35]/20 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 -right-16 h-64 w-64 rounded-full bg-amber-300/10 blur-3xl" />
            <p className="relative text-xs font-extrabold uppercase tracking-[0.25em] text-amber-200">Twiggy Genie</p>
            <h2 className="font-display relative mx-auto mt-3 max-w-2xl text-4xl font-bold leading-tight sm:text-5xl">
              Good food. <span className="italic text-[#ff6b35]">Great mood.</span>
            </h2>
            <p className="relative mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-stone-300">
              Create your free account, tell Genie your diet and budget once, and let intelligence do the ordering.
            </p>
            <div className="relative mt-7 flex flex-wrap items-center justify-center gap-3">
              <button
                onClick={gotoSignup}
                className="inline-flex items-center gap-2 rounded-full bg-[#ff6b35] px-7 py-3.5 text-[15px] font-bold text-white shadow-lg transition hover:bg-[#e4572e]"
              >
                <Sparkles className="h-5 w-5" /> Get Started
              </button>
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-7 py-3.5 text-[15px] font-bold text-white backdrop-blur transition hover:bg-white/20"
              >
                I already have an account
              </Link>
            </div>
          </div>
        </Reveal>
      </section>

      <footer className="bg-[#0a211a] text-stone-400">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-6 text-xs sm:px-6">
          <span className="font-bold text-stone-300">© 2026 Twiggy Genie — Powered by intelligent food discovery.</span>
          <span>FastAPI · MCP Streamable HTTP · Trust Engine</span>
        </div>
      </footer>
    </div>
  );
}
