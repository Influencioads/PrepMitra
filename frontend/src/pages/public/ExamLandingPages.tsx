import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Atom, BarChart3, BookOpenCheck, Check, ExternalLink, FlaskConical, Layers, Leaf, NotebookPen, ShieldCheck, Sparkles, Target, Timer,
} from 'lucide-react';
import { HandEyebrow, StickyNote } from '@/components/ui';
import { ExamCard } from '@/components/exam/ExamCard';
import { BubbleCta, FaqItem, HERO, ScrollProgress } from '@/components/marketing/LandingKit';
import { FloatingBubbles, Magnetic, PenUnderline, WordsReveal } from '@/components/marketing/HomeFx';
import { CountUp, Reveal, motion } from '@/components/motion/landing';
import { useAsync } from '@/hooks/useAsync';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { examService } from '@/services';
import { useAuthStore } from '@/store';
import { useT } from '@/i18n';
import { examLandingMessages } from '@/i18n/messages/examLanding';
import { layoutMessages } from '@/i18n/messages/layout';
import { cn } from '@/utils/cn';

type Key = keyof typeof examLandingMessages.en;
type T = (k: Key, v?: Record<string, string | number>) => string;

const NEET_SOURCE = 'https://nta.ac.in/Download/Notice/Notice_20260108180635.pdf';
const signupThen = (next: string) => `/signup?next=${encodeURIComponent(next)}`;

/* ------------------------------------------------------------------ shared sections */

function Hero({ eyebrow, title1, title2, lead, cta, ctaHref, second, secondHref, note, visual }: {
  eyebrow: string; title1: string; title2: string; lead: string; cta: string; ctaHref: string; second: string; secondHref: string; note: string; visual: ReactNode;
}) {
  return (
    <section className="container-page grid items-center gap-10 pb-12 pt-10 lg:grid-cols-[1.15fr_1fr] lg:gap-14 lg:pb-20 lg:pt-16">
      <div className="min-w-0">
        <motion.p {...HERO(0)} className="font-hand text-lg text-primary sm:text-xl">{eyebrow}</motion.p>
        <h1 className="mt-2 text-balance font-display text-[2.2rem] font-extrabold leading-[1.05] tracking-tight sm:text-6xl">
          <WordsReveal text={title1} delay={0.1} />{' '}
          <span className="relative inline-block text-primary">
            <WordsReveal text={title2} delay={0.3} />
            <PenUnderline delay={0.8} inView={false} />
          </span>
        </h1>
        <motion.p {...HERO(0.35)} className="mt-6 max-w-xl text-lg leading-relaxed text-muted">{lead}</motion.p>
        <motion.div {...HERO(0.5)} className="mt-8 flex flex-wrap items-center gap-4">
          <Magnetic><BubbleCta to={ctaHref}>{cta}</BubbleCta></Magnetic>
          <a href={secondHref} className="group inline-flex items-center gap-1.5 font-bold text-ink underline-offset-4 hover:underline">
            {second}<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden />
          </a>
        </motion.div>
        <motion.p {...HERO(0.6)} className="mt-4 font-hand text-base text-muted">{note}</motion.p>
      </div>
      <motion.div {...HERO(0.3)} className="min-w-0">{visual}</motion.div>
    </section>
  );
}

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

function NeetSyllabusVisual({ t }: { t: T }) {
  const rows = [
    { name: 'Kinematics', subject: t('neetPhysics'), done: 6, total: 6 },
    { name: 'Gravitation', subject: t('neetPhysics'), done: 6, total: 6 },
    { name: 'Chemical Bonding', subject: t('neetChemistry'), done: 2, total: 6 },
    { name: 'Photosynthesis', subject: t('neetBotany'), done: 6, total: 6 },
    { name: 'Human Physiology', subject: t('neetZoology'), done: 0, total: 6 },
  ];
  return (
    <div className="relative rotate-1 rounded-[24px] border-2 border-ink bg-card p-5 shadow-hard sm:p-6">
      <div className="flex items-center justify-between gap-3 border-b-2 border-dashed border-line-strong pb-3">
        <p className="font-display text-lg font-bold">{t('neetSampleTitle')}</p>
        <SampleTag t={t} />
      </div>
      <ul className="mt-3 space-y-2.5">
        {rows.map((r, i) => {
          const full = r.done === r.total;
          return (
            <motion.li key={r.name} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.6 + i * 0.12 }} className="flex items-center gap-3">
              <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2', full ? 'border-secondary bg-secondary text-white' : r.done ? 'border-secondary bg-secondary-soft text-secondary' : 'border-line-strong')} aria-hidden>
                {full ? <Check className="h-4 w-4" /> : r.done ? <span className="h-0.5 w-3 bg-secondary" /> : null}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{r.name}</span>
                <span className="text-xs text-muted">{r.subject}</span>
              </span>
              <span className={cn('text-sm tabular-nums', r.done ? 'text-secondary' : 'text-subtle')}>{r.done}/{r.total}</span>
            </motion.li>
          );
        })}
      </ul>
      <p className="mt-4 rounded-xl bg-secondary-soft px-3 py-2 text-sm font-semibold text-secondary">{t('neetSampleNext')}</p>
    </div>
  );
}

export function NeetLandingPage() {
  const t = useT(examLandingMessages) as T;
  useDocumentTitle(t('neetDocTitle'), t('neetMeta'));
  const user = useAuthStore((s) => s.session?.user);
  const start = user ? '/neet/syllabus' : signupThen('/neet/syllabus');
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
      <ScrollProgress />
      <Hero
        eyebrow={t('neetEyebrow')} title1={t('neetTitle1')} title2={t('neetTitle2')} lead={t('neetLead')}
        cta={t('neetCta')} ctaHref={start} second={t('neetCtaHow')} secondHref="#how-it-works" note={t('neetFreeNote')}
        visual={<NeetSyllabusVisual t={t} />}
      />
      <Facts
        label={t('neetSubjectsTitle')}
        items={[
          { to: 10000, label: t('neetFactQuestions') },
          { to: 71, label: t('neetFactChapters') },
          { to: 343, label: t('neetFactTopics') },
          { to: 180, label: t('neetFactMock') },
        ]}
      />
      <Steps
        id="how-it-works" eyebrow={t('neetHowEyebrow')} title={t('neetHowTitle')}
        steps={[1, 2, 3, 4].map((n) => ({ title: t(`neetStep${n}Title` as Key), body: t(`neetStep${n}Body` as Key) }))}
      />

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

      <Faq idPrefix="neet" items={[1, 2, 3, 4, 5].map((n) => ({ q: t(`neetFaq${n}q` as Key), a: t(`neetFaq${n}a` as Key) }))} />
      <EndCta title1={t('neetEndTitle1')} title2={t('neetEndTitle2')} body={t('neetEndBody')} cta={t('neetCta')} href={start} />
    </div>
  );
}

/* ------------------------------------------------------------------ Banking */

function BankSetVisual({ t }: { t: T }) {
  const rows = [['Bank A', 420, 504], ['Bank B', 360, 450], ['Bank C', 510, 561]] as const;
  return (
    <div className="relative -rotate-1 rounded-[24px] border-2 border-ink bg-card p-5 shadow-hard sm:p-6">
      <div className="flex items-center justify-between gap-3 border-b-2 border-dashed border-line-strong pb-3">
        <p className="font-display text-lg font-bold">{t('bankSampleTitle')}</p>
        <SampleTag t={t} />
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-[1.1fr_1fr]">
        <div className="overflow-hidden rounded-xl border border-line">
          <p className="bg-secondary-soft px-3 py-1.5 text-xs font-bold text-secondary">{t('bankSampleTable')}</p>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted"><th className="px-3 py-1.5" /><th className="px-2 py-1.5">2024</th><th className="px-2 py-1.5">2025</th></tr></thead>
            <tbody>
              {rows.map(([b, a, c]) => (
                <tr key={b} className="border-t border-line"><td className="px-3 py-1.5 font-semibold">{b}</td><td className="px-2 py-1.5 tabular-nums">{a}</td><td className="px-2 py-1.5 tabular-nums">{c}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-snug">{t('bankSampleQ')}</p>
          <ul className="mt-2 space-y-1.5 text-sm">
            {['20%', '25%', '30%', '15%'].map((o, i) => (
              <li key={o} className={cn('flex items-center gap-2 rounded-lg border px-2.5 py-1.5', i === 1 ? 'border-secondary bg-secondary-soft font-semibold text-secondary' : 'border-line')}>
                <span className={cn('h-3.5 w-3.5 rounded-full border-2', i === 1 ? 'border-secondary bg-secondary' : 'border-line-strong')} aria-hidden />{o}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export function BankingLandingPage() {
  const t = useT(examLandingMessages) as T;
  useDocumentTitle(t('bankDocTitle'), t('bankMeta'));
  const user = useAuthStore((s) => s.session?.user);
  const start = user ? '/exams?category=banking' : signupThen('/exams?category=banking');
  const exams = (useAsync(() => examService.list({ sort: 'popular' }), []).data ?? []).filter((e) => e.category === 'banking');
  const feats = [
    { Icon: Layers, n: 1 }, { Icon: BookOpenCheck, n: 2 }, { Icon: BarChart3, n: 3 }, { Icon: NotebookPen, n: 4 },
  ];
  return (
    <div className="bg-notebook">
      <ScrollProgress />
      <Hero
        eyebrow={t('bankEyebrow')} title1={t('bankTitle1')} title2={t('bankTitle2')} lead={t('bankLead')}
        cta={t('bankCta')} ctaHref={start} second={t('bankCtaExams')} secondHref="#exams" note={t('bankFreeNote')}
        visual={<BankSetVisual t={t} />}
      />

      {/* Exams from the live catalog */}
      <section id="exams" className="container-page scroll-mt-20 pb-16 lg:pb-24">
        <Reveal><HandEyebrow tone="green">{t('bankExamsEyebrow')}</HandEyebrow></Reveal>
        <h2 className="mt-1 text-4xl font-extrabold sm:text-5xl"><WordsReveal text={t('bankExamsTitle')} inView /></h2>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {exams.map((e) => <ExamCard key={e.id} exam={e} />)}
        </div>
      </section>

      {/* What you get */}
      <section className="container-page pb-4">
        <Reveal><HandEyebrow>{t('bankInsideEyebrow')}</HandEyebrow></Reveal>
        <h2 className="mt-1 text-4xl font-extrabold sm:text-5xl"><WordsReveal text={t('bankInsideTitle')} inView /></h2>
        <div className="mt-10 grid gap-5 sm:grid-cols-2">
          {feats.map(({ Icon, n }, i) => (
            <Reveal key={n} delay={i * 0.06}>
              <article className="flex h-full gap-4 rounded-3xl border-2 border-ink bg-card p-6 shadow-hard-sm">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-secondary-soft text-secondary"><Icon className="h-6 w-6" aria-hidden /></span>
                <div className="min-w-0">
                  <h3 className="text-xl font-bold">{t(`bankFeat${n}Title` as Key)}</h3>
                  <p className="mt-2 leading-relaxed text-muted">{t(`bankFeat${n}Body` as Key)}</p>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      <Steps
        id="how-it-works" eyebrow={t('bankHowEyebrow')} title={t('bankHowTitle')}
        steps={[1, 2, 3, 4].map((n) => ({ title: t(`bankStep${n}Title` as Key), body: t(`bankStep${n}Body` as Key) }))}
      />
      <Faq idPrefix="bank" items={[1, 2, 3, 4, 5].map((n) => ({ q: t(`bankFaq${n}q` as Key), a: t(`bankFaq${n}a` as Key) }))} />
      <EndCta title1={t('bankEndTitle1')} title2={t('bankEndTitle2')} body={t('bankEndBody')} cta={t('bankCta')} href={start} />
    </div>
  );
}

/* ------------------------------------------------------------------ Home: which exam? */

export function ExamChooser() {
  const t = useT(examLandingMessages) as T;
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
    </section>
  );
}
