import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Moon, Sparkles, Sun } from 'lucide-react';
import { useTheme, type ThemeName } from '../context/ThemeContext';

const OPTIONS: { value: ThemeName; label: string; hint: string; icon: typeof Sun; swatch: string }[] = [
  { value: 'light', label: 'Light Premium', hint: 'Warm ivory & forest', icon: Sun, swatch: 'linear-gradient(135deg,#fff9f0 55%,#ff6b35 55%)' },
  { value: 'dark', label: 'Dark Premium', hint: 'Charcoal & warm glow', icon: Moon, swatch: 'linear-gradient(135deg,#221e1a 55%,#ff7d49 55%)' },
  { value: 'glass', label: 'Liquid Glass', hint: 'Frosted translucent', icon: Sparkles, swatch: 'linear-gradient(135deg,#fdf7ec 30%,#ffd9c2 60%,#b9d6c3 100%)' },
];

/**
 * Theme selector with live preview swatches and a selected-state indicator.
 * Persists via ThemeContext (localStorage `twiggy_theme`) and reapplies on
 * every page because it drives <html data-theme> CSS variables.
 */
export default function ThemeSwitcher({ compact = false, light = false }: { compact?: boolean; light?: boolean }) {
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const active = OPTIONS.find((o) => o.value === theme) ?? OPTIONS[0];
  const ActiveIcon = active.icon;

  return (
    <div ref={ref} className="relative">
      <motion.button
        whileTap={{ scale: 0.95 }}
        onClick={() => setOpen((v) => !v)}
        className={`flex h-10 items-center gap-1.5 rounded-full border px-3 text-sm font-bold shadow-sm transition ${
          light
            ? 'border-white/25 bg-white/10 text-white backdrop-blur hover:bg-white/20'
            : 'tg-surface tg-border tg-ink2 hover:border-[#ff6b35]/60'
        }`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Theme: ${active.label}. Change theme`}
        title={`Theme: ${active.label}`}
      >
        <ActiveIcon className="h-4 w-4 text-[#ff6b35]" />
        {!compact && <span className="hidden xl:block">{active.label}</span>}
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="tg-surface card-shadow-lg absolute right-0 top-12 z-50 w-64 rounded-3xl border tg-border p-2"
            role="menu"
            aria-label="Select theme"
          >
            <p className="px-3 pb-1.5 pt-1.5 text-[11px] font-extrabold uppercase tracking-widest tg-faint">Appearance</p>
            {OPTIONS.map((o) => {
              const Icon = o.icon;
              const selected = o.value === theme;
              return (
                <button
                  key={o.value}
                  role="menuitemradio"
                  aria-checked={selected}
                  onClick={() => {
                    setTheme(o.value);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                    selected ? 'bg-[#ff6b35]/12 ring-1 ring-[#ff6b35]/50' : 'hover:bg-[#ff6b35]/8'
                  }`}
                >
                  <span
                    className="h-9 w-9 shrink-0 rounded-xl border tg-border shadow-inner"
                    style={{ background: o.swatch }}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-sm font-extrabold tg-ink">
                      <Icon className="h-3.5 w-3.5 text-[#ff6b35]" /> {o.label}
                    </span>
                    <span className="block truncate text-xs font-semibold tg-muted">{o.hint}</span>
                  </span>
                  {selected && <Check className="h-4 w-4 shrink-0 text-[#ff6b35]" strokeWidth={3} />}
                </button>
              );
            })}
            <p className="px-3 pb-1.5 pt-2 text-[11px] font-semibold tg-faint">
              Applies instantly to every page and is remembered on this device.
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
