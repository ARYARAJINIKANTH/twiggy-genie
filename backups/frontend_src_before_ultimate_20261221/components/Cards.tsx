import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Check, Clock, Flame, Leaf, Plus, Star, WheatOff } from 'lucide-react';
import { rs, type Dish, type Restaurant } from '../services/api';
import { imageFor } from './images';
import { Tilt } from './ui';
import { useAuth } from '../context/AuthContext';
import { useState } from 'react';

export function VegMark({ dish, size = 16 }: { dish: Dish; size?: number }) {
  const title = dish.is_jain
    ? 'Jain compatible'
    : dish.is_veg
      ? 'Vegetarian'
      : dish.is_eggetarian
        ? 'Eggetarian'
        : 'Non-vegetarian';
  const border = dish.is_veg || dish.is_jain ? '#1e5631' : dish.is_eggetarian ? '#b45309' : '#b91c1c';
  const dot = dish.is_veg || dish.is_jain ? '#1e5631' : dish.is_eggetarian ? '#b45309' : '#b91c1c';
  return (
    <span
      title={title}
      className="inline-flex shrink-0 items-center justify-center rounded-[3px] bg-white"
      style={{ width: size, height: size, border: `1.8px solid ${border}` }}
    >
      <span
        className={dish.is_eggetarian && !dish.is_veg ? 'rounded-full' : 'rounded-[1px]'}
        style={{ width: size * 0.42, height: size * (dish.is_eggetarian && !dish.is_veg ? 0.42 : 0.42), background: dot }}
      />
    </span>
  );
}

const SPICE_TEXT: Record<number, string> = { 0: 'No spice', 1: 'Mild', 2: 'Medium', 3: 'Spicy', 4: 'Extra spicy', 5: 'Extra spicy' };

export function SpiceLabel({ level, label }: { level: number; label?: string }) {
  const count = Math.max(0, Math.min(5, Math.round(level) || 0));
  const text = label ? label.replace('_', ' ') : SPICE_TEXT[count] ?? 'Mild';
  return (
    <span className="inline-flex items-center gap-0.5 text-orange-700" title={text}>
      {Array.from({ length: count }).map((_, i) => (
        <Flame key={i} className="h-3.5 w-3.5" fill="currentColor" strokeWidth={0} />
      ))}
      <span className="ml-1 text-xs font-semibold capitalize">{text}</span>
    </span>
  );
}

export function RatingBadge({ value }: { value: number }) {
  return (
    <span className="glass-dark inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold text-white shadow">
      {Number(value).toFixed(1)} <Star className="h-3 w-3 text-amber-300" fill="currentColor" strokeWidth={0} />
    </span>
  );
}

function PriceBandDots({ band }: { band?: number }) {
  if (!band) return null;
  return (
    <span className="inline-flex items-center gap-1" title={`Price band ${band} of 3`} aria-label={`Price band ${band} of 3`}>
      {[1, 2, 3].map((n) => (
        <span key={n} className={`h-1.5 w-1.5 rounded-full ${n <= band ? 'bg-[#ff6b35]' : 'bg-stone-300'}`} />
      ))}
    </span>
  );
}

export function RestaurantCard({ restaurant }: { restaurant: Restaurant }) {
  const eta = restaurant.min_eta_minutes ?? restaurant.eta_minutes;
  return (
    <Tilt max={5} className="h-full">
      <Link
        to={`/restaurant/${restaurant.id}`}
        className="card-shadow group flex h-full flex-col overflow-hidden rounded-[24px] border border-stone-200/80 bg-white transition-shadow duration-300 hover:shadow-[0_24px_50px_-18px_rgba(21,60,50,0.35)]"
      >
        <div className="relative h-48 overflow-hidden">
          <img
            src={imageFor(restaurant.cuisine, restaurant.id, restaurant.image_url)}
            alt={restaurant.name}
            className="h-full w-full object-cover transition duration-700 ease-out group-hover:scale-105"
            loading="lazy"
            onError={(e) => {
              (e.target as HTMLImageElement).src = imageFor(undefined, restaurant.id);
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent opacity-80" />
          {!restaurant.is_open ? (
            <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-[#0e2c25]/70 text-center backdrop-blur-[2px]">
              <span className="text-sm font-extrabold uppercase tracking-widest text-white">Closed</span>
              {restaurant.open_hours && <span className="text-xs font-semibold text-stone-200">{restaurant.open_hours}</span>}
            </span>
          ) : (
            restaurant.delivery_fee === 0 && (
              <span className="absolute left-3 top-3 rounded-full bg-[#153c32] px-2.5 py-1 text-[11px] font-bold text-white shadow">
                Free delivery
              </span>
            )
          )}
          <span className="absolute bottom-3 left-3">
            <RatingBadge value={restaurant.rating} />
          </span>
          <span className="absolute bottom-3 right-3">
            <PriceBandDots band={restaurant.price_band} />
          </span>
        </div>
        <div className="flex flex-1 flex-col p-4">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-display line-clamp-1 text-[19px] font-bold text-stone-900">{restaurant.name}</h3>
          </div>
          <p className="mt-0.5 text-sm font-medium text-stone-500">
            {restaurant.cuisine} · {restaurant.area && restaurant.area !== restaurant.city ? `${restaurant.area}, ` : ''}
            {restaurant.city}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-semibold text-stone-600">
            {eta ? (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-[#ff6b35]" /> {eta} min
              </span>
            ) : null}
            {restaurant.distance_km != null && <span>{restaurant.distance_km} km</span>}
            {restaurant.min_price ? <span>from {rs(restaurant.min_price)}</span> : null}
            {restaurant.delivery_fee > 0 ? <span>delivery {rs(restaurant.delivery_fee)}</span> : null}
          </div>
          {restaurant.tags?.length ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {restaurant.tags.slice(0, 3).map((t) => (
                <span key={t} className="rounded-full bg-[#f4ebdd] px-2 py-0.5 text-[11px] font-bold text-stone-600">
                  {t}
                </span>
              ))}
            </div>
          ) : null}
          <span className="mt-auto inline-flex items-center gap-1 pt-3 text-[13px] font-extrabold text-[#e4572e] opacity-0 transition-all duration-300 group-hover:opacity-100">
            View menu <span aria-hidden>→</span>
          </span>
        </div>
      </Link>
    </Tilt>
  );
}

export function DishCard({
  dish,
  onAdd,
  compact = false,
}: {
  dish: Dish;
  onAdd?: (dish: Dish) => Promise<void> | void;
  compact?: boolean;
}) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);
  const unsafeForUser =
    user &&
    ((user.diet === 'veg' && !dish.is_veg) ||
      (user.diet === 'jain' && !dish.is_jain) ||
      (user.diet === 'eggetarian' && !dish.is_eggetarian) ||
      dish.allergens.some((a) => user.allergens.includes(a)));

  const handleAdd = async () => {
    if (!onAdd || busy) return;
    setBusy(true);
    try {
      await onAdd(dish);
      setAdded(true);
      setTimeout(() => setAdded(false), 1600);
    } catch {
      /* parent surfaces the error */
    } finally {
      setBusy(false);
    }
  };

  return (
    <Tilt max={compact ? 3 : 5} className="h-full">
      <article className="card-shadow group flex h-full flex-col overflow-hidden rounded-[24px] border border-stone-200/80 bg-white transition-shadow duration-300 hover:shadow-[0_24px_50px_-18px_rgba(21,60,50,0.35)]">
        {!compact && (
          <div className="relative h-44 overflow-hidden">
            <img
              src={imageFor(dish.cuisine, dish.id, dish.image_url)}
              alt={dish.name}
              className="h-full w-full object-cover transition duration-700 ease-out group-hover:scale-105"
              loading="lazy"
              onError={(e) => {
                (e.target as HTMLImageElement).src = imageFor(undefined, dish.id);
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent" />
            {dish.is_bestseller && (
              <span className="absolute left-3 top-3 rounded-full bg-[#ff6b35] px-2.5 py-1 text-[11px] font-bold text-white shadow">
                Bestseller
              </span>
            )}
            {dish.score !== undefined && (
              <span className="glass absolute right-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-extrabold text-[#153c32] shadow">
                Genie Match {Math.round(dish.score)}
              </span>
            )}
            <span className="absolute bottom-3 right-3">
              <RatingBadge value={dish.rating} />
            </span>
          </div>
        )}
        <div className="flex flex-1 flex-col p-4">
          <div className="flex items-start gap-2">
            <VegMark dish={dish} />
            <h4 className="flex-1 text-[15px] font-extrabold leading-snug text-stone-900">{dish.name}</h4>
            <span className="text-[15px] font-extrabold text-stone-900">{rs(dish.price)}</span>
          </div>
          {dish.restaurant_name && <p className="mt-0.5 pl-6 text-xs font-semibold text-stone-500">{dish.restaurant_name}</p>}
          {dish.description && <p className="mt-1.5 line-clamp-2 pl-6 text-[13px] leading-relaxed text-stone-500">{dish.description}</p>}

          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 pl-6 text-xs font-semibold text-stone-600">
            <SpiceLabel level={dish.spice_level} label={dish.spice_label} />
            <span className="inline-flex items-center gap-1">
              <Star className="h-3.5 w-3.5 text-amber-500" fill="currentColor" strokeWidth={0} /> {Number(dish.rating).toFixed(1)}
            </span>
            {dish.eta_minutes ? (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-[#ff6b35]" /> {dish.eta_minutes} min
              </span>
            ) : null}
            {dish.is_jain && (
              <span className="inline-flex items-center gap-1 text-[#153c32]">
                <Leaf className="h-3.5 w-3.5" /> Jain
              </span>
            )}
          </div>

          {dish.allergens?.length > 0 && (
            <p className="mt-1.5 inline-flex items-center gap-1 pl-6 text-[11px] font-semibold text-amber-700">
              <WheatOff className="h-3.5 w-3.5" /> Contains: {dish.allergens.join(', ')}
            </p>
          )}
          {dish.explanation && (
            <p className="mt-2 rounded-xl bg-[#f4ebdd] px-2.5 py-1.5 text-[11.5px] font-medium leading-snug text-stone-600">
              {dish.explanation}
            </p>
          )}
          {unsafeForUser && dish.compatible !== true && (
            <p className="mt-2 rounded-xl bg-red-50 px-2.5 py-1.5 text-[11.5px] font-bold text-red-700">
              Not safe for your profile ({user?.diet}
              {user && user.allergens.length ? `, allergens: ${user.allergens.join(', ')}` : ''})
            </p>
          )}

          <div className="mt-auto flex items-center justify-between pt-3">
            <span className="text-xs font-semibold text-stone-400">{dish.prep_minutes ?? dish.prep_time_min} min prep</span>
            {onAdd && (
              <motion.button
                whileTap={{ scale: 0.93 }}
                onClick={handleAdd}
                disabled={busy}
                className={`inline-flex items-center gap-1 rounded-full px-3.5 py-2 text-sm font-bold text-white shadow transition-colors ${
                  added ? 'bg-[#153c32]' : 'bg-[#ff6b35] hover:bg-[#e4572e]'
                } disabled:opacity-60`}
              >
                {added ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                {busy ? 'Adding…' : added ? 'Added' : 'Add'}
              </motion.button>
            )}
          </div>
        </div>
      </article>
    </Tilt>
  );
}
