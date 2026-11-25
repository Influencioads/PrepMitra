import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { AnimatePresence, motion, useScroll, useSpring } from '@/components/motion/landing';
import { cn } from '@/utils/cn';

/** Shared pieces of the marketing pages (home, NEET and banking landing pages). */

/** Filled-bubble call to action: the first OMR bubble a student fills. */
const MotionLink = motion.create(Link);

export function BubbleCta({ to, children, tone = 'saffron', className }: { to: string; children: string; tone?: 'saffron' | 'marigold'; className?: string }) {
  return (
    <MotionLink
      whileTap={{ scale: 0.97, y: 2 }}
      to={to}
      className={cn(
        'group relative inline-flex min-h-16 items-center gap-3 overflow-hidden rounded-[20px] py-2.5 pl-2.5 pr-6 text-base font-extrabold transition-transform hover:-translate-y-0.5 sm:text-lg',
        tone === 'saffron' ? 'bg-primary text-white shadow-[0_6px_0_#8A2E07]' : 'bg-accent text-chalk-deep shadow-[0_6px_0_#A6370A]',
        className,
      )}
    >
      <motion.span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/4 skew-x-[-20deg] bg-white/25"
        animate={{ x: ['0%', '600%'] }}
        transition={{ duration: 1.1, repeat: Infinity, repeatDelay: 3.2, ease: 'easeInOut' }}
      />
      <span className={cn('relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-[3px]', tone === 'saffron' ? 'border-white' : 'border-chalk-deep')} aria-hidden>
        <span className={cn('h-6 w-6 scale-75 rounded-full transition-transform group-hover:scale-100', tone === 'saffron' ? 'bg-white' : 'bg-chalk-deep')} />
      </span>
      <span className="relative">{children}</span>
    </MotionLink>
  );
}

/** Thin saffron bar at the top that fills as you scroll the page. */
export function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 140, damping: 30, mass: 0.3 });
  return <motion.div className="fixed inset-x-0 top-0 z-[60] h-[3px] origin-left bg-primary" style={{ scaleX }} aria-hidden />;
}

export const HERO = (delay: number) => ({ initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] as const, delay } });

/** FAQ row that opens and closes smoothly (button + region, keyboard friendly). The open row gets a saffron margin bar. */
export function FaqItem({ q, a, open, onToggle, id, index }: { q: string; a: string; open: boolean; onToggle: () => void; id: string; index: number }) {
  return (
    <div className={cn('relative rounded-2xl transition-colors duration-300', open ? 'bg-card shadow-hard-sm ring-[1.5px] ring-ink' : 'hover:bg-card/60')}>
      {open && <motion.span layoutId="faq-bar" className="absolute inset-y-4 left-0 w-1 rounded-full bg-primary" transition={{ type: 'spring', stiffness: 400, damping: 34 }} aria-hidden />}
      <h3>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={`${id}-a`}
          className="flex w-full items-center gap-4 px-5 py-5 text-left font-display text-lg font-bold sm:text-xl"
        >
          <span className={cn('font-hand text-base tabular-nums transition-colors', open ? 'text-primary' : 'text-subtle')} aria-hidden>{String(index + 1).padStart(2, '0')}</span>
          <span className="flex-1">{q}</span>
          <motion.span
            animate={{ rotate: open ? 45 : 0, backgroundColor: open ? 'var(--color-primary)' : 'rgba(0,0,0,0)', color: open ? '#fff' : 'var(--color-ink)' }}
            transition={{ duration: 0.2 }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink"
            aria-hidden
          >
            <Plus className="h-4 w-4" />
          </motion.span>
        </button>
      </h3>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={`${id}-a`}
            role="region"
            key="a"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <p className="px-5 pb-5 pl-[3.6rem] font-hand text-lg leading-relaxed text-ink/80">{a}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
