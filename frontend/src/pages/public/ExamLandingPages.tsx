import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, ArrowUp, Atom, BarChart3, BookOpenCheck, Briefcase, Calculator, Check, ClipboardCheck, ExternalLink, FlaskConical, Gift, Globe,
  GraduationCap, Landmark, Languages, Layers, Leaf, MessageCircleQuestion, Scale, ShieldCheck, Sparkles, Target, Timer, TrainFront,
  TrendingUp, type LucideIcon,
} from 'lucide-react';
import type { ExamCategory } from '@prepmitra/shared';
import { isCategoryOpen } from '@/config/launch';
import { HandEyebrow, StickyNote } from '@/components/ui';
import { ExamCard } from '@/components/exam/ExamCard';
import { BubbleCta, FaqItem, HERO, ScrollProgress } from '@/components/marketing/LandingKit';
import { FloatingBubbles, Magnetic, WordsReveal } from '@/components/marketing/HomeFx';
import { CountUp, Reveal, motion } from '@/components/motion/landing';
import { useAsync } from '@/hooks/useAsync';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { examService } from '@/services';
import { useAuthStore } from '@/store';
import { useT } from '@/i18n';
import { examLandingMessages } from '@/i18n/messages/examLanding';
import { layoutMessages } from '@/i18n/messages/layout';
import { catalogMessages } from '@/i18n/messages/catalog';
import { cn } from '@/utils/cn';

type Key = keyof typeof examLandingMessages.en;
type T = (k: Key, v?: Record<string, string | number>) => string;

const NEET_SOURCE = 'https://nta.ac.in/Download/Notice/Notice_20260108180635.pdf';
const signupThen = (next: string) => `/signup?next=${encodeURIComponent(next)}`;

/* ------------------------------------------------------------------ shared sections */

function Facts({ items, label }: { items: { to: number; label: string; suffix?: string }[]; label: string }) {
  return (
    <section aria-label={label} className="container-page">
      <dl className="grid grid-cols-2 gap-y-6 rounded-2xl border-[1.5px] border-ink bg-card px-5 py-5 shadow-hard-sm lg:grid-cols-4 lg:divide-x-[1.5px] lg:divide-dashed lg:divide-line-strong lg:py-6">
        {items.map((f) => (
          <div key={f.label} className="flex flex-col-reverse px-2 lg:items-center lg:px-4">
            <dt className="text-xs leading-snug text-muted sm:text-sm lg:text-center">{f.label}</dt>
            <dd className="font-display text-2xl font-extrabold tabular-nums tracking-tight text-primary sm:text-3xl">
              <CountUp to={f.to} suffix={f.suffix} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const NOTE_COLORS = ['yellow', 'saffron', 'green', 'purple'] as const;
const TILTS = [-2, 1.5, -1, 2];

function Steps({ id, eyebrow, title, steps }: { id: string; eyebrow: string; title: string; steps: { title: string; body: string }[] }) {
  return (
    <section id={id} className="container-page scroll-mt-20 py-16 lg:py-24">
      <Reveal><HandEyebrow>{eyebrow}</HandEyebrow></Reveal>
      <h2 className="mt-1 text-4xl font-extrabold sm:text-5xl"><WordsReveal text={title} inView /></h2>
      <ol className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
        {steps.map((s, i) => (
          <motion.li
            key={s.title}
            initial={{ opacity: 0, y: 28, rotate: 0 }}
            whileInView={{ opacity: 1, y: 0, rotate: TILTS[i] }}
            whileHover={{ rotate: 0, y: -6, transition: { duration: 0.2 } }}
            viewport={{ once: true, amount: 0.4 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1], delay: i * 0.1 }}
          >
            <StickyNote color={NOTE_COLORS[i % 4]} className="relative h-full">
              <span className="absolute -top-3 left-1/2 h-6 w-20 -translate-x-1/2 -rotate-2 bg-white/60 shadow-sm" aria-hidden />
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-ink font-display text-lg font-extrabold text-white" aria-hidden>{i + 1}</span>
              <h3 className="mt-3 text-xl font-bold sm:text-2xl">{s.title}</h3>
              <p className="mt-2 leading-relaxed text-ink/80">{s.body}</p>
            </StickyNote>
          </motion.li>
        ))}
      </ol>
    </section>
  );
}

function Faq({ items, idPrefix }: { items: { q: string; a: string }[]; idPrefix: string }) {
  const tl = useT(layoutMessages);
  const [open, setOpen] = useState(0);
  return (
    <section id="faq" className="container-page grid scroll-mt-20 gap-10 pb-16 lg:grid-cols-[0.75fr_1.25fr] lg:pb-24">
      <div className="lg:sticky lg:top-24 lg:self-start">
        <h2 className="text-4xl font-extrabold leading-tight sm:text-5xl"><WordsReveal text={tl('faqs')} inView /></h2>
      </div>
      <div className="space-y-2">
        {items.map((f, i) => (
          <FaqItem key={f.q} index={i} id={`${idPrefix}-faq-${i}`} q={f.q} a={f.a} open={open === i} onToggle={() => setOpen((o) => (o === i ? -1 : i))} />
        ))}
      </div>
    </section>
  );
}

function EndCta({ title1, title2, body, cta, href }: { title1: string; title2: string; body: string; cta: string; href: string }) {
  const tl = useT(layoutMessages);
  return (
    <section className="container-page pb-16 lg:pb-20">
      <motion.div
        className="relative flex flex-col items-start justify-between gap-8 overflow-hidden rounded-[28px] bg-chalkboard px-6 py-12 shadow-[0_12px_0_var(--color-wood)] sm:px-12 sm:py-16 lg:flex-row lg:items-center"
        initial={{ opacity: 0, scale: 0.97, y: 20 }}
        whileInView={{ opacity: 1, scale: 1, y: 0 }}
        viewport={{ once: true, amount: 0.4 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      >
        <FloatingBubbles />
        <div className="relative min-w-0">
          <h2 className="font-hand text-4xl font-bold leading-tight text-chalk-text sm:text-5xl">
            <span className="block">{title1}</span>
            <span className="block text-marigold">{title2}</span>
          </h2>
          <p className="mt-3 text-lg text-white/80">{body}</p>
        </div>
        <div className="relative shrink-0"><Magnetic><BubbleCta to={href} tone="marigold">{cta}</BubbleCta></Magnetic></div>
      </motion.div>
      <p className="mt-6 text-center text-xs text-muted">{tl('affiliation')}</p>
    </section>
  );
}

function SampleTag({ t }: { t: T }) {
  return <span className="rounded-full bg-sticky-yellow px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#92400E]">{t('sample')}</span>;
}

/* ------------------------------------------------------------------ NEET */

/** NEET specifics kept from the original page: syllabus facts, subjects, test types and the official-syllabus promise. */
function NeetDetails({ t }: { t: T }) {
  const subjects = [
    { name: t('neetPhysics'), chapters: 20, topics: 103, Icon: Atom, tone: 'bg-primary-soft text-primary' },
    { name: t('neetChemistry'), chapters: 20, topics: 88, Icon: FlaskConical, tone: 'bg-sticky-purple text-[#7E22CE]', extra: t('neetChemBranches') },
    { name: t('neetBotany'), chapters: 16, topics: 82, Icon: Leaf, tone: 'bg-sticky-green text-[#3F6212]' },
    { name: t('neetZoology'), chapters: 15, topics: 70, Icon: Sparkles, tone: 'bg-secondary-soft text-secondary' },
  ];
  const types = [
    { title: t('neetTypePractice'), body: t('neetTypePracticeBody'), price: t('free'), Icon: Target },
    { title: t('neetTypeChapter'), body: t('neetTypeChapterBody'), price: t('free'), Icon: BookOpenCheck },
    { title: t('neetTypeMock'), body: t('neetTypeMockBody'), price: t('oneCredit'), Icon: Timer },
  ];
  return (
    <div className="bg-notebook">
      <div className="pt-4" />
      <Facts
        label={t('neetSubjectsTitle')}
        items={[
          { to: 10000, label: t('neetFactQuestions') },
          { to: 71, label: t('neetFactChapters') },
          { to: 343, label: t('neetFactTopics') },
          { to: 180, label: t('neetFactMock') },
        ]}
      />
      <div className="h-14 lg:h-20" aria-hidden />
      {/* Subjects */}
      <section className="container-page pb-16 lg:pb-24">
        <Reveal><HandEyebrow tone="green">{t('neetSubjectsEyebrow')}</HandEyebrow></Reveal>
        <h2 className="mt-1 text-4xl font-extrabold sm:text-5xl"><WordsReveal text={t('neetSubjectsTitle')} inView /></h2>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {subjects.map((s, i) => (
            <Reveal key={s.name} delay={i * 0.06}>
              <article className="h-full rounded-[4px_16px_16px_16px] border-[1.5px] border-ink bg-ruled p-6 shadow-hard-sm">
                <span className={cn('flex h-12 w-12 items-center justify-center rounded-2xl', s.tone)}><s.Icon className="h-6 w-6" aria-hidden /></span>
                <h3 className="mt-4 text-xl font-bold">{s.name}</h3>
                <p className="mt-1 font-hand text-lg text-ink">{t('neetChapTopics', { chapters: s.chapters, topics: s.topics })}</p>
                {s.extra && <p className="mt-1 text-sm text-muted">{s.extra}</p>}
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Test types */}
      <section className="container-page pb-16 lg:pb-24">
        <Reveal><HandEyebrow>{t('neetTypesEyebrow')}</HandEyebrow></Reveal>
        <h2 className="mt-1 text-4xl font-extrabold sm:text-5xl"><WordsReveal text={t('neetTypesTitle')} inView /></h2>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {types.map((x, i) => (
            <Reveal key={x.title} delay={i * 0.08}>
              <article className="flex h-full flex-col rounded-3xl border-2 border-ink bg-card p-6 shadow-hard-sm">
                <div className="flex items-center justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-soft text-primary"><x.Icon className="h-5 w-5" aria-hidden /></span>
                  <span className={cn('rounded-full px-3 py-1 text-sm font-bold', x.price === t('free') ? 'bg-success-soft text-success' : 'bg-sticky-yellow text-[#92400E]')}>{x.price}</span>
                </div>
                <h3 className="mt-4 text-xl font-bold">{x.title}</h3>
                <p className="mt-2 leading-relaxed text-muted">{x.body}</p>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Promise + official syllabus + question formats */}
      <section className="container-page pb-16 lg:pb-24">
        <Reveal className="grid gap-8 rounded-[28px] border-2 border-ink bg-card p-6 shadow-hard sm:p-10 lg:grid-cols-[1.1fr_1fr] lg:gap-12">
          <div className="min-w-0">
            <ShieldCheck className="h-10 w-10 text-secondary" aria-hidden />
            <h2 className="mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">{t('neetPromiseTitle')}</h2>
            <p className="mt-4 text-lg leading-relaxed text-muted">{t('neetPromiseBody')}</p>
            <p className="mt-5 text-sm leading-relaxed text-muted">{t('neetSyllabusNote')}</p>
            <a href={NEET_SOURCE} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-secondary underline">
              {t('officialSource')} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </a>
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-xl font-bold">{t('neetFormatsTitle')}</h3>
            <ul className="mt-4 grid grid-cols-2 gap-2.5">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <li key={n} className="flex items-center gap-2 rounded-xl border border-line bg-paper px-3 py-2.5 text-sm font-semibold">
                  <Check className="h-4 w-4 shrink-0 text-secondary" aria-hidden />{t(`neetFormat${n}` as Key)}
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
      </section>

    </div>
  );
}

/* ------------------------------------------------------------------ Banking */

/* ------------------------------------------------------------------ SSC, RRB, UPSC, CAT/GATE, placements */

/** One sample question with its answer marked, like the banking DI card. */
/**
 * Banner hero (wide card): headline on the left, a checklist and the main button in the middle,
 * and the photo on the right cut by a big curve with a saffron crescent band along the edge.
 */
function BannerHero({ t, family, eyebrow, title1, title2, lead, bullets, label, cta, ctaHref, note, alt }: {
  t: T; family: Family; eyebrow: string; title1: string; title2: string; lead: string; bullets: string[]; label: string;
  cta: string; ctaHref: string; note: string; alt: string;
}) {
  const Icon = family.orbitIcon;
  const { photo } = family;
  return (
    <section className="mb-14 lg:mb-20">
      {/* Full-screen banner: edge to edge, filling the window under the slim landing header. */}
      <motion.div
        {...HERO(0)}
        className="relative grid overflow-hidden border-b-2 border-ink bg-card lg:min-h-[30rem] lg:grid-cols-[1.15fr_0.75fr_1.1fr] xl:min-h-[32rem]"
      >
        {/* Photo: full width on top for phones; on desktop the right column, cut by a curve with a saffron band. */}
        <div className="relative order-first h-52 sm:h-64 lg:order-last lg:h-auto">
          <span
            className="absolute inset-0 hidden bg-primary lg:block"
            style={{ clipPath: 'ellipse(100% 125% at 100% 50%)' }}
            aria-hidden
          />
          <span
            className="absolute inset-0 hidden bg-accent/70 lg:block"
            style={{ clipPath: 'ellipse(93% 118% at 100% 50%)' }}
            aria-hidden
          />
          <div className="absolute inset-0 [clip-path:ellipse(120%_92%_at_50%_0%)] lg:[clip-path:ellipse(86%_112%_at_100%_50%)]">
            <img
              src={photo.src}
              alt={alt}
              width={1400}
              height={900}
              loading="eager"
              decoding="async"
              className="h-full w-full object-cover"
              style={{ objectPosition: photo.position ?? 'center' }}
            />
            <span className="pointer-events-none absolute inset-0 bg-gradient-to-l from-transparent via-transparent to-primary/25" aria-hidden />
          </div>
          <p className="absolute bottom-3 right-3 rounded-full bg-ink/60 px-2.5 py-1 text-[11px] text-white/90 backdrop-blur-sm">
            {t('photoBy')}{' '}
            <a href={`${photo.byUrl}?utm_source=prepmithra&utm_medium=referral`} target="_blank" rel="noreferrer" className="underline underline-offset-2">{photo.by}</a>
            {' / '}
            <a href="https://unsplash.com/?utm_source=prepmithra&utm_medium=referral" target="_blank" rel="noreferrer" className="underline underline-offset-2">Unsplash</a>
          </p>
        </div>

        {/* Left: script eyebrow, two-tone headline, lead, secondary link */}
        <div className="relative flex flex-col justify-center px-6 pb-2 pt-6 sm:px-10 lg:py-10 lg:pl-[max(3rem,calc((100vw-80rem)/2+3rem))] lg:pr-4">
          <motion.p {...HERO(0.1)} className="-rotate-2 font-hand text-3xl leading-none text-primary sm:text-4xl">{eyebrow}</motion.p>
          <h1 className="mt-3 font-display text-[2.4rem] font-extrabold uppercase leading-[0.95] tracking-tight text-ink sm:text-6xl lg:text-[3.6rem] xl:text-[4.2rem]">
            <WordsReveal text={title1} delay={0.15} />{' '}
            <span className="text-primary"><WordsReveal text={title2} delay={0.35} /></span>
          </h1>
          <motion.p {...HERO(0.45)} className="mt-5 max-w-md leading-relaxed text-muted">{lead}</motion.p>
          <motion.div {...HERO(0.55)} className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold">
            <a href="#exams" className="group inline-flex items-center gap-1.5 text-ink underline-offset-4 hover:underline">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-white"><ArrowRight className="h-3.5 w-3.5" aria-hidden /></span>
              {t('bankCtaExams')}
            </a>
            <span className="inline-flex items-center gap-1.5 text-muted">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-white"><Languages className="h-3.5 w-3.5" aria-hidden /></span>
              English · हिंदी
            </span>
          </motion.div>
        </div>

        {/* Middle: exam badge, checklist, main button */}
        <div className="relative flex flex-col justify-center gap-5 px-6 pb-8 pt-4 sm:px-10 lg:px-4 lg:py-12">
          <motion.div {...HERO(0.3)} className="flex items-center gap-3">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-ink bg-primary-soft text-primary"><Icon className="h-7 w-7" aria-hidden /></span>
            <span className="text-xs font-bold uppercase leading-tight tracking-wide text-primary">{label}</span>
          </motion.div>
          <ul className="space-y-2.5">
            {bullets.map((b, i) => (
              <motion.li key={b} {...HERO(0.4 + i * 0.08)} className="flex items-start gap-2.5 text-[15px] font-medium text-ink/85">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-primary text-primary"><Check className="h-3 w-3 stroke-[3]" aria-hidden /></span>
                {b}
              </motion.li>
            ))}
          </ul>
          <motion.div {...HERO(0.75)}>
            <Link
              to={ctaHref}
              className="group inline-flex items-center gap-2 rounded-full bg-ink px-5 py-3 text-sm font-bold text-white shadow-[0_4px_0_#000] transition-transform hover:-translate-y-0.5"
            >
              {cta}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden />
            </Link>
            <p className="mt-2 font-hand text-base text-muted">{note}</p>
          </motion.div>
        </div>
      </motion.div>
    </section>
  );
}

type FamilyPrefix = 'bank' | 'neet' | 'ssc' | 'rrb' | 'upsc' | 'cat' | 'place';

interface Family {
  prefix: FamilyPrefix;
  category: ExamCategory;
  /** Narrows the category when the page covers part of it (SSC inside "government"). */
  match?: RegExp;
  answer: number;
  featIcons: [LucideIcon, LucideIcon];
  /** Bento illustrations: the icon in the orbit, three floating chips, and section codes for the accuracy rings. */
  orbitIcon: LucideIcon;
  chips: [string, string, string];
  sections: { code: string; pct: number }[];
  /** Hero banner photo (Unsplash License) in public/banners, with the photographer for the credit line. */
  photo: { src: string; by: string; byUrl: string; position?: string };
  /** Where the main button leads after sign-up (default: this category in the catalog). */
  startPath?: string;
  /** Which of the page's own FAQs to show, and whether to add the shared "How much does it cost?". */
  faqNs?: number[];
  costFaq?: boolean;
  /** Extra sections shown after the exam list (NEET's syllabus facts and subjects). */
  Details?: (props: { t: T }) => ReactNode;
}

/** Dark tile: bars climbing mock by mock with a trend line through their tops and a "+44 marks" badge (sample numbers). */
function ClimbTile({ t }: { t: T }) {
  const bars = [34, 46, 41, 58, 66, 78];
  const n = bars.length;
  const points = bars.map((h, i) => `${((i + 0.5) / n) * 100},${100 - h}`).join(' ');
  return (
    <article className="relative flex h-full min-h-[25rem] flex-col overflow-hidden rounded-[28px] bg-secondary-hover p-7 text-white shadow-hard">
      {/* faint graph-paper grid */}
      <span className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.05)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.05)_1px,transparent_1px)] [background-size:28px_28px]" aria-hidden />
      <div className="relative flex items-start justify-between gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10"><TrendingUp className="h-6 w-6 text-marigold" aria-hidden /></span>
        <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide">{t('sample')}</span>
      </div>
      <h3 className="relative mt-5 text-3xl font-extrabold leading-tight text-white">{t('climbTitle')}</h3>
      <p className="relative mt-2 max-w-xs text-white/75">{t('climbBody')}</p>

      <div className="relative mt-auto pt-14">
        <div className="relative h-44">
          <div className="absolute inset-0 flex items-end justify-between gap-3">
            {bars.map((h, i) => (
              <motion.span
                key={i}
                className={cn('w-full rounded-t-lg', i === n - 1 ? 'bg-marigold' : 'bg-white/20')}
                initial={{ height: 0 }}
                whileInView={{ height: `${h}%` }}
                viewport={{ once: true, amount: 0.5 }}
                transition={{ duration: 0.6, delay: 0.1 + i * 0.08, ease: [0.22, 1, 0.36, 1] }}
              />
            ))}
          </div>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
            <motion.polyline
              points={points}
              fill="none"
              stroke="#FFD27A"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, delay: 0.7 }}
            />
          </svg>
          <motion.span
            className="absolute right-0 inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 font-display text-base font-extrabold text-secondary-hover shadow-[0_4px_0_rgba(0,0,0,0.2)]"
            style={{ bottom: `calc(${bars[n - 1]}% + 14px)` }}
            initial={{ opacity: 0, y: 10, scale: 0.9 }}
            whileInView={{ opacity: 1, y: 0, scale: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.4, delay: 1.1 }}
          >
            <ArrowUp className="h-4 w-4" aria-hidden />{t('climbGain')}
          </motion.span>
        </div>
        <p className="mt-3 flex justify-between border-t border-white/15 pt-2 text-xs text-white/60"><span>{t('climbFrom')}</span><span>{t('climbTo')}</span></p>
      </div>
    </article>
  );
}

/** Wide tile: the exam's icon in the middle of rings, with exam-specific chips floating around it. */
function OrbitTile({ title, body, Icon, chips }: { title: string; body: string; Icon: LucideIcon; chips: [string, string, string] }) {
  const spots = ['left-[5%] bottom-[16%]', 'right-[5%] top-[36%]', 'right-[4%] bottom-[8%]'];
  return (
    <article className="relative h-full min-h-[25rem] overflow-hidden rounded-[28px] border-2 border-ink bg-secondary-soft p-7 shadow-hard-sm">
      <h3 className="relative z-10 max-w-md text-3xl font-extrabold leading-tight text-secondary-hover">{title}</h3>
      <p className="relative z-10 mt-2 max-w-sm text-ink/75">{body}</p>
      <div className="pointer-events-none absolute inset-x-0 bottom-[-40%] mx-auto aspect-square w-[78%] max-w-[30rem]" aria-hidden>
        {[1, 0.76, 0.52].map((r, i) => (
          <motion.span
            key={r}
            className="absolute inset-0 m-auto rounded-full border border-dashed border-secondary/35"
            style={{ width: `${r * 100}%`, height: `${r * 100}%` }}
            animate={{ rotate: i % 2 ? -360 : 360 }}
            transition={{ duration: 60 + i * 20, repeat: Infinity, ease: 'linear' }}
          />
        ))}
        <span className="absolute inset-0 m-auto flex h-24 w-24 items-center justify-center rounded-full border-2 border-ink bg-card shadow-hard-sm">
          <Icon className="h-11 w-11 text-secondary-hover" />
        </span>
      </div>
      {chips.map((c, i) => (
        <motion.span
          key={c}
          className={cn('absolute z-10 hidden rounded-2xl border-2 border-ink px-3.5 py-2 font-display text-lg font-extrabold shadow-hard-sm sm:block', spots[i], i === 1 ? 'bg-secondary-hover text-white' : 'bg-card')}
          animate={{ y: [0, -6, 0] }}
          transition={{ duration: 3 + i, repeat: Infinity, ease: 'easeInOut' }}
          aria-hidden
        >
          {c}
        </motion.span>
      ))}
    </article>
  );
}

/** Report tile: section-wise accuracy rings; weak sections in pen red (sample numbers). */
function ReportTile({ t, sections }: { t: T; sections: { code: string; pct: number }[] }) {
  return (
    <article className="flex h-full min-h-[22rem] flex-col rounded-[28px] border-2 border-ink bg-card p-6 shadow-hard-sm">
      <div className="flex items-start justify-between gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary-soft text-primary"><BarChart3 className="h-6 w-6" aria-hidden /></span>
        <SampleTag t={t} />
      </div>
      <h3 className="mt-4 text-xl font-bold leading-snug">{t('bankFeat3Title')}</h3>
      <div className={cn('mt-5 grid gap-3', sections.length === 4 ? 'grid-cols-4' : 'grid-cols-3')}>
        {sections.map((s, i) => (
          <div key={s.code} className="flex flex-col items-center gap-1">
            <div className="relative h-14 w-14">
              <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90" aria-hidden>
                <circle cx="18" cy="18" r="15.5" fill="none" className="stroke-line" strokeWidth="4" />
                <motion.circle
                  cx="18" cy="18" r="15.5" fill="none" strokeWidth="4" strokeLinecap="round"
                  className={s.pct < 60 ? 'stroke-pen' : 'stroke-secondary'}
                  strokeDasharray="97.4"
                  initial={{ strokeDashoffset: 97.4 }}
                  whileInView={{ strokeDashoffset: 97.4 * (1 - s.pct / 100) }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.8, delay: 0.1 + i * 0.1 }}
                />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-[11px] font-extrabold tabular-nums">{s.pct}</span>
            </div>
            <span className="text-xs font-bold text-muted">{s.code}</span>
          </div>
        ))}
      </div>
      <p className="mt-auto pt-5 text-sm leading-relaxed text-muted">{t('bankFeat3Body')}</p>
    </article>
  );
}

/** Feature tile: the exam's second feature, with a sticker-style icon. */
function FeatureTile({ title, body, Icon }: { title: string; body: string; Icon: LucideIcon }) {
  return (
    <article className="relative flex h-full min-h-[22rem] flex-col overflow-hidden rounded-[28px] border-2 border-ink bg-sticky-yellow p-6 shadow-hard-sm">
      <span className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full border-2 border-dashed border-[#92400E]/25" aria-hidden />
      <span className="pointer-events-none absolute -right-2 -top-2 h-24 w-24 rounded-full bg-white/40" aria-hidden />
      <motion.span
        className="relative flex h-20 w-20 items-center justify-center rounded-[22px] border-2 border-ink bg-card text-[#92400E] shadow-hard-sm"
        initial={{ rotate: -8 }}
        whileInView={{ rotate: -4 }}
        whileHover={{ rotate: 0 }}
        viewport={{ once: true }}
      >
        <Icon className="h-10 w-10" aria-hidden />
      </motion.span>
      <h3 className="relative mt-auto pt-6 text-xl font-bold leading-snug">{title}</h3>
      <p className="relative mt-2 text-sm leading-relaxed text-ink/80">{body}</p>
    </article>
  );
}

/** Notebook tile: a taped, ruled page with a crossed-out mistake, the fix in pen and a tick. */
function NotebookTile({ t }: { t: T }) {
  return (
    <article className="flex h-full min-h-[22rem] flex-col rounded-[28px] border-2 border-ink bg-card p-6 shadow-hard-sm">
      <div className="relative mx-1 -rotate-2 rounded-lg border border-line-strong bg-ruled px-4 pb-4 pl-8 pt-5 shadow-sm">
        <span className="absolute -top-2.5 left-1/2 h-5 w-16 -translate-x-1/2 rotate-2 bg-sticky-yellow/90 shadow-sm" aria-hidden />
        <span className="absolute inset-y-0 left-5 w-px bg-pen/40" aria-hidden />
        <ul className="space-y-1.5 font-hand text-base leading-snug">
          <li className="text-muted line-through decoration-pen decoration-2">{t('noteWrong')}</li>
          <li className="text-pen">→ {t('noteFix')}</li>
          <li className="flex items-center gap-1.5 text-secondary"><Check className="h-4 w-4 shrink-0" aria-hidden />{t('noteRevised')}</li>
        </ul>
      </div>
      <h3 className="mt-auto pt-6 text-xl font-bold leading-snug">{t('bankFeat4Title')}</h3>
      <p className="mt-2 text-sm leading-relaxed text-muted">{t('bankFeat4Body')}</p>
    </article>
  );
}

/** "What you can do": four things a student can do here, each with a square icon badge. */
function WhatYouCanDo({ t }: { t: T }) {
  const items = [
    { Icon: ClipboardCheck, n: 1 }, { Icon: Layers, n: 2 }, { Icon: MessageCircleQuestion, n: 3 }, { Icon: TrendingUp, n: 4 },
  ];
  return (
    <section className="container-page pb-16 lg:pb-24">
      <Reveal><HandEyebrow tone="green">{t('canEyebrow')}</HandEyebrow></Reveal>
      <h2 className="mt-1 text-4xl font-extrabold sm:text-5xl"><WordsReveal text={t('canTitle')} inView /></h2>
      <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {items.map(({ Icon, n }, i) => (
          <motion.li
            key={n}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.4 }}
            transition={{ duration: 0.4, delay: i * 0.08 }}
            className="group rounded-3xl border-2 border-ink bg-card p-6 text-center shadow-hard-sm transition-transform hover:-translate-y-1"
          >
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-white shadow-[0_4px_0_#8A2E07] transition-transform group-hover:-rotate-6">
              <Icon className="h-7 w-7" aria-hidden />
            </span>
            <h3 className="mt-4 text-lg font-bold">{t(`can${n}Title` as Key)}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">{t(`can${n}Body` as Key)}</p>
          </motion.li>
        ))}
      </ul>
    </section>
  );
}

/** "Why choose PrepMithra": four reasons with round icon badges on a soft band. */
function WhyChooseUs({ t }: { t: T }) {
  const items = [
    { Icon: ShieldCheck, n: 1 }, { Icon: Languages, n: 2 }, { Icon: Target, n: 3 }, { Icon: Gift, n: 4 },
  ];
  return (
    <section className="container-page pb-16 lg:pb-24">
      <Reveal className="rounded-[32px] border-2 border-ink bg-secondary-soft px-6 py-10 shadow-hard sm:px-10 lg:py-14">
        <div className="text-center">
          <HandEyebrow tone="green">{t('whyEyebrow')}</HandEyebrow>
          <h2 className="mt-1 text-4xl font-extrabold text-secondary-hover sm:text-5xl"><WordsReveal text={t('whyTitle')} inView /></h2>
        </div>
        <ul className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {items.map(({ Icon, n }, i) => (
            <motion.li
              key={n}
              initial={{ opacity: 0, scale: 0.9 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true, amount: 0.5 }}
              transition={{ duration: 0.35, delay: i * 0.08 }}
              className="flex flex-col items-center text-center"
            >
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary-hover text-white ring-8 ring-white/70">
                <Icon className="h-7 w-7" aria-hidden />
              </span>
              <h3 className="mt-5 text-lg font-bold text-secondary-hover">{t(`why${n}Title` as Key)}</h3>
              <p className="mt-1.5 max-w-[16rem] text-sm leading-relaxed text-ink/75">{t(`why${n}Body` as Key)}</p>
            </motion.li>
          ))}
        </ul>
      </Reveal>
    </section>
  );
}

const FAMILIES: Record<FamilyPrefix, Family> = {
  bank: {
    prefix: 'bank', category: 'banking', answer: 1, featIcons: [Layers, BookOpenCheck], orbitIcon: Landmark,
    photo: { src: '/banners/banking.webp', by: 'Zoshua Colah', byUrl: 'https://unsplash.com/@zoshuacolah', position: 'center 60%' },
    chips: ['¼ negative', 'Sectional timers', 'DI · Puzzles'],
    sections: [{ code: 'EN', pct: 74 }, { code: 'QA', pct: 63 }, { code: 'RA', pct: 55 }],
    faqNs: [1, 2, 3, 5],
  },
  neet: {
    prefix: 'neet', category: 'medical', answer: 1, featIcons: [BookOpenCheck, Gift], orbitIcon: Atom,
    photo: { src: '/banners/neet.webp', by: 'Bermix Studio', byUrl: 'https://unsplash.com/@bermixstudio', position: 'center 60%' },
    chips: ['+4 / −1', '180 Qs · 3 hrs', 'NCERT'],
    sections: [{ code: 'PHY', pct: 62 }, { code: 'CHE', pct: 71 }, { code: 'BOT', pct: 83 }, { code: 'ZOO', pct: 57 }],
    startPath: '/neet/syllabus', faqNs: [1, 2, 3, 4, 5], costFaq: false, Details: NeetDetails,
  },
  ssc: {
    prefix: 'ssc', category: 'government', match: /ssc/i, answer: 1, featIcons: [Layers, Languages], orbitIcon: Landmark,
    photo: { src: '/banners/ssc.webp', by: 'Vitaly Gariev', byUrl: 'https://unsplash.com/@silverkblack', position: 'center 55%' },
    chips: ['+2 / −0.50', 'EN ⇄ हिं', '100 Qs · 60 min'],
    sections: [{ code: 'GI', pct: 84 }, { code: 'GA', pct: 58 }, { code: 'QA', pct: 71 }, { code: 'EN', pct: 77 }],
  },
  rrb: {
    prefix: 'rrb', category: 'railway', answer: 1, featIcons: [Timer, Globe], orbitIcon: TrainFront,
    photo: { src: '/banners/rrb.webp', by: 'Yash Bhardwaj', byUrl: 'https://unsplash.com/@ybhrdwj', position: 'center 30%' },
    chips: ['90:00', 'GA · 40%', '−⅓'],
    sections: [{ code: 'MA', pct: 66 }, { code: 'GIR', pct: 81 }, { code: 'GA', pct: 54 }],
  },
  upsc: {
    prefix: 'upsc', category: 'civil-services', answer: 2, featIcons: [Target, BarChart3], orbitIcon: Scale,
    photo: { src: '/banners/upsc.webp', by: 'Zoshua Colah', byUrl: 'https://unsplash.com/@zoshuacolah', position: 'center 45%' },
    chips: ['−⅓', 'GS I · 100 Qs', 'CSAT · 33%'],
    sections: [{ code: 'POL', pct: 74 }, { code: 'HIS', pct: 61 }, { code: 'GEO', pct: 57 }, { code: 'ECO', pct: 68 }],
  },
  cat: {
    prefix: 'cat', category: 'higher-education', answer: 1, featIcons: [Layers, Calculator], orbitIcon: GraduationCap,
    photo: { src: '/banners/cat-gate.webp', by: 'Oluwaseyi Akinlolu', byUrl: 'https://unsplash.com/@seyilostboy', position: 'center 80%' },
    chips: ['MSQ', 'NAT', 'TITA'],
    sections: [{ code: 'VARC', pct: 69 }, { code: 'DILR', pct: 52 }, { code: 'QA', pct: 76 }],
  },
  place: {
    prefix: 'place', category: 'campus-placement', answer: 1, featIcons: [Briefcase, Gift], orbitIcon: Briefcase,
    photo: { src: '/banners/placements.webp', by: 'Vitaly Gariev', byUrl: 'https://unsplash.com/@silverkblack', position: 'center 35%' },
    chips: ['Quant', 'Logical', 'Verbal'],
    sections: [{ code: 'QA', pct: 72 }, { code: 'LR', pct: 80 }, { code: 'VA', pct: 64 }],
  },
};

/**
 * Exam-family landing page in the /banking layout: hero with a sample question → the exams → what you get →
 * how it works → FAQ → closing CTA. While the category is not open (launch switch) the hero says so and
 * points to the banking mocks instead of a start button that would lead nowhere.
 */
function FamilyLandingPage({ family }: { family: Family }) {
  const t = useT(examLandingMessages) as T;
  const p = family.prefix;
  const k = (suffix: string) => t(`${p}${suffix}` as Key);
  useDocumentTitle(k('DocTitle'), k('Meta'));
  const user = useAuthStore((s) => s.session?.user);
  const open = isCategoryOpen(family.category);
  const list = family.startPath ?? `/exams?category=${family.category}`;
  const has = (suffix: string) => `${p}${suffix}` in examLandingMessages.en;
  const start = !open ? '/banking' : user ? list : signupThen(list);
  const exams = (useAsync(() => examService.list({ category: family.category, sort: 'popular' }), [family.category]).data ?? [])
    .filter((e) => e.category === family.category && (!family.match || family.match.test(`${e.id} ${e.title} ${e.shortTitle}`)));
  return (
    <div className="bg-notebook">
      <ScrollProgress />
      <BannerHero
        t={t} family={family} eyebrow={k('Script')} title1={k('Big1')} title2={k('Big2')} lead={k('Lead')}
        bullets={k('Bullets').split('|')} label={k('Eyebrow')} alt={k('PhotoAlt')}
        cta={open ? k('Cta') : t('soonCta')} ctaHref={start} note={open ? t('bankFreeNote') : t('soonNote')}
      />

      {(exams.length > 0 || !family.Details) && (
        <section id="exams" className="container-page scroll-mt-20 pb-16 lg:pb-24">
          <Reveal><HandEyebrow tone="green">{t('bankExamsEyebrow')}</HandEyebrow></Reveal>
          <h2 className="mt-1 text-4xl font-extrabold sm:text-5xl"><WordsReveal text={k('ExamsTitle')} inView /></h2>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {exams.map((e) => <ExamCard key={e.id} exam={e} />)}
          </div>
        </section>
      )}
      {family.Details && <div id={exams.length > 0 ? undefined : 'exams'} className="scroll-mt-20"><family.Details t={t} /></div>}

      <WhatYouCanDo t={t} />

      {/* What you get: a bento of illustrated tiles */}
      <section className="container-page pb-4">
        <div className="mx-auto max-w-3xl text-center">
          <Reveal><HandEyebrow>{t('bankInsideEyebrow')}</HandEyebrow></Reveal>
          <h2 className="mt-1 text-4xl font-extrabold sm:text-5xl"><WordsReveal text={t('bankInsideTitle')} inView /></h2>
          <p className="mt-4 text-lg text-muted">{t('bentoSub')}</p>
        </div>
        <div className="mt-12 grid gap-5 lg:grid-cols-12">
          <Reveal className="lg:col-span-5"><ClimbTile t={t} /></Reveal>
          <Reveal className="lg:col-span-7" delay={0.06}>
            <OrbitTile title={k('Feat1Title')} body={k('Feat1Body')} Icon={family.orbitIcon} chips={family.chips} />
          </Reveal>
          <Reveal className="lg:col-span-4" delay={0.1}><ReportTile t={t} sections={family.sections} /></Reveal>
          <Reveal className="lg:col-span-4" delay={0.15}><FeatureTile title={k('Feat2Title')} body={k('Feat2Body')} Icon={family.featIcons[1]} /></Reveal>
          <Reveal className="lg:col-span-4" delay={0.2}><NotebookTile t={t} /></Reveal>
        </div>
      </section>

      <Steps
        id="how-it-works" eyebrow={t('bankHowEyebrow')} title={t('bankHowTitle')}
        steps={
          has('Step1Title') && p !== 'bank'
            ? [1, 2, 3, 4].map((n) => ({ title: k(`Step${n}Title`), body: k(`Step${n}Body`) }))
            : [
                { title: t('bankStep1Title'), body: has('Step1Body') && p === 'bank' ? t('bankStep1Body') : t('famStep1Body', { exams: k('StepExams') }) },
                ...[2, 3, 4].map((n) => ({ title: t(`bankStep${n}Title` as Key), body: t(`bankStep${n}Body` as Key) })),
              ]
        }
      />
      <WhyChooseUs t={t} />
      <Faq
        idPrefix={p}
        items={[
          ...(family.faqNs ?? [1, 2, 3, 4]).map((n) => ({ q: k(`Faq${n}q`), a: k(`Faq${n}a`) })),
          ...(family.costFaq === false ? [] : [{ q: t('bankFaq4q'), a: t('bankFaq4a') }]),
        ]}
      />
      <EndCta title1={k('EndTitle1')} title2={has('EndTitle2') ? k('EndTitle2') : t('bankEndTitle2')} body={k('EndBody')} cta={open ? k('Cta') : t('soonCta')} href={start} />
    </div>
  );
}

export const BankingLandingPage = () => <FamilyLandingPage family={FAMILIES.bank} />;
export const NeetLandingPage = () => <FamilyLandingPage family={FAMILIES.neet} />;
export const SscLandingPage = () => <FamilyLandingPage family={FAMILIES.ssc} />;
export const RrbLandingPage = () => <FamilyLandingPage family={FAMILIES.rrb} />;
export const UpscLandingPage = () => <FamilyLandingPage family={FAMILIES.upsc} />;
export const CatGateLandingPage = () => <FamilyLandingPage family={FAMILIES.cat} />;
export const PlacementsLandingPage = () => <FamilyLandingPage family={FAMILIES.place} />;

/* ------------------------------------------------------------------ Home: which exam? */

const MORE_EXAMS: { to: string; category: ExamCategory; label?: string; key?: Key }[] = [
  { to: '/ssc', category: 'government', label: 'SSC' },
  { to: '/rrb', category: 'railway', label: 'RRB NTPC' },
  { to: '/upsc', category: 'civil-services', label: 'UPSC' },
  { to: '/cat-gate', category: 'higher-education', label: 'CAT · GATE' },
  { to: '/placements', category: 'campus-placement', key: 'placeShort' },
];

export function ExamChooser() {
  const t = useT(examLandingMessages) as T;
  const tc = useT(catalogMessages);
  const cards = [
    { to: '/neet', title: t('chooseNeetTitle'), body: t('chooseNeetBody'), cta: t('chooseNeetCta'), Icon: Atom, tone: 'bg-secondary-soft text-secondary' },
    { to: '/banking', title: t('chooseBankTitle'), body: t('chooseBankBody'), cta: t('chooseBankCta'), Icon: Layers, tone: 'bg-primary-soft text-primary' },
  ];
  return (
    <section aria-labelledby="choose-exam" className="container-page pt-10">
      <Reveal><HandEyebrow tone="green">{t('chooseEyebrow')}</HandEyebrow></Reveal>
      <h2 id="choose-exam" className="mt-1 text-3xl font-extrabold sm:text-4xl">{t('chooseTitle')}</h2>
      <div className="mt-6 grid gap-5 md:grid-cols-2">
        {cards.map((c, i) => (
          <Reveal key={c.to} delay={i * 0.08}>
            <Link to={c.to} className="group flex h-full flex-col rounded-3xl border-2 border-ink bg-card p-6 shadow-hard-sm transition-transform duration-200 hover:-translate-y-1 sm:p-7">
              <span className={cn('flex h-12 w-12 items-center justify-center rounded-2xl transition-transform group-hover:-rotate-6', c.tone)}><c.Icon className="h-6 w-6" aria-hidden /></span>
              <h3 className="mt-4 text-2xl font-extrabold">{c.title}</h3>
              <p className="mt-2 flex-1 leading-relaxed text-muted">{c.body}</p>
              <span className="mt-5 inline-flex items-center gap-1.5 font-bold text-primary">
                {c.cta}<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden />
              </span>
            </Link>
          </Reveal>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <span className="mr-1 font-hand text-lg text-muted">{t('moreExamsTitle')}:</span>
        {MORE_EXAMS.map((m) => (
          <Link
            key={m.to}
            to={m.to}
            className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-card px-3.5 py-1.5 text-sm font-semibold transition-colors hover:bg-ink hover:text-white"
          >
            {m.label ?? t(m.key!)}
            {!isCategoryOpen(m.category) && <span className="rounded-full bg-ink/10 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide">{tc('soon')}</span>}
          </Link>
        ))}
      </div>
    </section>
  );
}
