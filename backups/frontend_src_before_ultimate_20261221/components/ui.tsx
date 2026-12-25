import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';

/** True when the user asked their OS to minimise motion (WCAG-friendly). */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

/** Scroll-triggered entrance used across pages (one consistent motion language). */
export function Reveal({
  children,
  delay = 0,
  y = 24,
  className,
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
}) {
  const reduced = usePrefersReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Subtle pointer-driven 3D tilt. Sets transform directly on the element
 * (no React re-renders on mousemove) and eases back on leave.
 * Disabled entirely for reduced-motion users and touch pointers.
 */
export function Tilt({
  children,
  max = 6,
  className,
}: {
  children: ReactNode;
  max?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();

  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || reduced) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    el.style.transition = 'transform 90ms ease-out';
    el.style.transform = `rotateX(${(-py * max).toFixed(2)}deg) rotateY(${(px * max).toFixed(2)}deg)`;
  };
  const onLeave = () => {
    const el = ref.current;
    if (!el) return;
    el.style.transition = 'transform 450ms cubic-bezier(0.22,1,0.36,1)';
    el.style.transform = 'rotateX(0deg) rotateY(0deg)';
  };

  return (
    <div className={`tilt-scene ${className ?? 'h-full'}`}>
      <div ref={ref} onMouseMove={onMove} onMouseLeave={onLeave} className="tilt-card h-full">
        {children}
      </div>
    </div>
  );
}

/** Small uppercase section label used for editorial hierarchy. */
export function Eyebrow({ children, light = false }: { children: ReactNode; light?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.22em] ${
        light ? 'text-amber-200' : 'text-[#e4572e]'
      }`}
    >
      <span className={`h-px w-8 ${light ? 'bg-amber-200/70' : 'bg-[#ff6b35]'}`} />
      {children}
    </span>
  );
}

export function RestaurantSkeleton() {
  return (
    <div className="overflow-hidden rounded-[24px] border border-stone-200/80 bg-white" aria-hidden>
      <div className="skeleton h-48 w-full" />
      <div className="space-y-3 p-4">
        <div className="skeleton h-5 w-3/4 rounded-full" />
        <div className="skeleton h-4 w-1/2 rounded-full" />
        <div className="skeleton h-4 w-2/3 rounded-full" />
      </div>
    </div>
  );
}

export function DishSkeleton() {
  return (
    <div className="overflow-hidden rounded-[24px] border border-stone-200/80 bg-white" aria-hidden>
      <div className="skeleton h-40 w-full" />
      <div className="space-y-3 p-4">
        <div className="skeleton h-5 w-2/3 rounded-full" />
        <div className="skeleton h-4 w-full rounded-full" />
        <div className="skeleton h-4 w-1/3 rounded-full" />
      </div>
    </div>
  );
}

/** Three bouncing dots shown while Genie is thinking. */
export function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1" aria-label="Genie is thinking">
      {[0, 1, 2].map((i) => (
        <span key={i} className="typing-dot h-1.5 w-1.5 rounded-full bg-[#153c32]" />
      ))}
    </span>
  );
}
