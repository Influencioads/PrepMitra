import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ChevronDown, ChevronRight, FlaskConical, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import { formatDate, relativeTime } from '@prepmitra/shared';
import { Badge, Button, ButtonLink, Card, CardHeader, EmptyState, ErrorState, LoadingSkeleton, PageHeader, ProgressBar } from '@/components/ui';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useT } from '@/i18n';
import { neetMessages } from '@/i18n/messages/neet';
import { cn } from '@/utils/cn';
import type { NeetHistoryItem, Progress, SubjectKey, SyllabusChapter, SyllabusTree, SyllabusVersion } from '@/services/neetService';
import { VersionBanner } from '@/components/neet/VersionBanner';
import { YearFilter } from '@/components/neet/YearFilter';
import { neetService } from '@/services/neetService';

const BRANCH_ORDER = ['Physical', 'Inorganic', 'Organic'];

function TriCheck({ checked, partial, onChange, label }: { checked: boolean; partial?: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={checked}
      ref={(el) => { if (el) el.indeterminate = !!partial && !checked; }}
      onChange={(e) => onChange(e.target.checked)}
      className="h-5 w-5 shrink-0 cursor-pointer rounded border-line-strong accent-[#1E5E47]"
    />
  );
}

function ChapterRow({ ch, done, toggle }: { ch: SyllabusChapter; done: Set<number>; toggle: (ids: number[], on: boolean) => void }) {
  const t = useT(neetMessages);
  const [open, setOpen] = useState(false);
  const ids = ch.topics.map((x) => x.id);
  const n = ids.filter((id) => done.has(id)).length;
  const all = n === ids.length && ids.length > 0;
  const status = all ? 'completed' : n ? 'in_progress' : 'not_started';
  return (
    <li className="rounded-lg border border-line bg-card">
      <div className="flex items-center gap-3 px-3 py-2.5">
        <TriCheck checked={all} partial={n > 0} onChange={(on) => toggle(ids, on)} label={ch.name} />
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          {open ? <ChevronDown className="h-4 w-4 shrink-0 text-muted" aria-hidden /> : <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden />}
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium text-ink">{ch.name}</span>
            <span className="text-xs text-muted">{ch.unit} · {t('topicsDone', { done: n, total: ids.length })}</span>
          </span>
        </button>
        <Badge tone={status === 'completed' ? 'success' : status === 'in_progress' ? 'warning' : 'neutral'} className="hidden sm:inline-flex">
          {t(status === 'completed' ? 'statusCompleted' : status === 'in_progress' ? 'statusInProgress' : 'statusNotStarted')}
        </Badge>
      </div>
      {open && (
        <ul className="grid gap-1 border-t border-line px-3 py-2 sm:grid-cols-2">
          {ch.topics.map((tp) => (
            <li key={tp.id}>
              <label className="flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-background">
                <TriCheck checked={done.has(tp.id)} onChange={(on) => toggle([tp.id], on)} label={tp.name} />
                <span className="flex-1">{tp.name}</span>
                <span className="text-xs text-muted tabular-nums">{t('questionsShort', { n: tp.questions_available })}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export function NeetSyllabusPage() {
  const t = useT(neetMessages);
  useDocumentTitle(t('syllabusTitle'));
  const [tree, setTree] = useState<SyllabusTree | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [history, setHistory] = useState<NeetHistoryItem[]>([]);
  const [done, setDone] = useState<Set<number>>(new Set());
  const [saved, setSaved] = useState<Set<number>>(new Set());
  const [subject, setSubject] = useState<SubjectKey>('physics');
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [versions, setVersions] = useState<SyllabusVersion[]>([]);
  const [year, setYear] = useState<number | null>(null);

  const load = () => {
    setError(false);
    const vs = neetService.versions().catch(() => ({ versions: [] as SyllabusVersion[], selected_year: null }));
    Promise.all([vs, neetService.syllabus(), neetService.progress(), neetService.history().catch(() => [])])
      .then(([v, tr, pr, hi]) => {
        setVersions(v.versions);
        setYear(v.selected_year ?? tr.version?.year ?? null);
        setTree(tr);
        setProgress(pr);
        setHistory(hi);
        const s = new Set(pr.completed_topic_ids);
        setDone(s);
        setSaved(new Set(s));
      })
      .catch(() => setError(true));
  };
  useEffect(load, []);

  const dirty = useMemo(() => done.size !== saved.size || [...done].some((id) => !saved.has(id)), [done, saved]);
  const toggle = (ids: number[], on: boolean) => setDone((prev) => {
    const next = new Set(prev);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    return next;
  });
  const save = async () => {
    setSaving(true);
    try {
      const pr = await neetService.saveProgress([...done], year);
      setProgress(pr);
      setSaved(new Set(pr.completed_topic_ids));
      setDone(new Set(pr.completed_topic_ids));
      toast.success(t('saved'));
    } catch (e) {
      toast.error((e as { message?: string }).message ?? 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  // Switching the year shows that year's official syllabus; saving makes it the student's target year.
  const pickYear = (y: number) => {
    setYear(y);
    neetService.syllabus(y).then(setTree).catch(() => toast.error('Could not load that syllabus year'));
  };

  if (error) return <ErrorState onRetry={load} />;
  if (!tree || !progress) return <LoadingSkeleton variant="page" />;
  const yearDirty = year != null && progress.version?.year != null && year !== progress.version.year;
  const shownHistory = year == null ? history : history.filter((h) => h.exam_year == null || h.exam_year === year);

  const subj = tree.subjects.find((s) => s.key === subject)!;
  const live = (key: SubjectKey) => {
    const s = tree.subjects.find((x) => x.key === key)!;
    const ids = s.chapters.flatMap((c) => c.topics.map((x) => x.id));
    const n = ids.filter((id) => done.has(id)).length;
    return { n, total: ids.length, pct: ids.length ? Math.round((100 * n) / ids.length) : 0 };
  };
  const groups: { title?: string; chapters: SyllabusChapter[] }[] = subject === 'chemistry'
    ? BRANCH_ORDER.map((b) => ({ title: `${b} Chemistry`, chapters: subj.chapters.filter((c) => c.branch === b) })).filter((g) => g.chapters.length)
    : [{ chapters: subj.chapters }];
  const tot = progress.totals;

  return (
    <div className="pb-24">
      <PageHeader title={t('syllabusTitle')} description={t('syllabusLead')}
        actions={<ButtonLink to="/neet/test" leftIcon={<FlaskConical className="h-4 w-4" />}>{t('takeTest')}</ButtonLink>} />
      <YearFilter versions={versions} value={year} onChange={pickYear} />
      <VersionBanner v={tree.version} />

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-4 lg:col-span-1">
          <p className="text-sm font-medium text-muted">{t('overall')}</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{tot.completion_pct}%</p>
          <p className="mt-1 text-xs text-muted">{t('chaptersDone', { done: tot.chapters_completed, total: tot.chapters_total })}</p>
          <p className="text-xs text-muted">{t('inProgress', { n: tot.chapters_in_progress })} · {t('notStarted', { n: tot.chapters_not_started })}</p>
          <p className="mt-2 text-xs text-muted">{progress.updated_at ? t('lastUpdated', { when: relativeTime(progress.updated_at) }) : t('neverSaved')}</p>
        </Card>
        {progress.subjects.map((s) => (
          <Card key={s.key} className="p-4">
            <p className="text-sm font-medium text-muted">{s.name}</p>
            <p className="mt-1 text-xl font-bold tabular-nums">{s.completion_pct}%</p>
            <ProgressBar value={s.completion_pct} size="sm" tone="secondary" className="mt-2" />
            <p className="mt-2 text-xs text-muted">{t('chaptersDone', { done: s.chapters_completed, total: s.chapters_total })}</p>
          </Card>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Subjects">
        {tree.subjects.map((s) => {
          const l = live(s.key);
          return (
            <button key={s.key} type="button" role="tab" aria-selected={subject === s.key} onClick={() => setSubject(s.key)}
              className={cn('rounded-full border px-4 py-1.5 text-sm font-medium transition-colors', subject === s.key ? 'border-secondary bg-secondary text-white' : 'border-line-strong bg-card text-ink hover:border-secondary')}>
              {s.name} <span className="opacity-75 tabular-nums">{l.pct}%</span>
            </button>
          );
        })}
      </div>

      <Card>
        <CardHeader title={subj.name} description={t('topicsDone', { done: live(subject).n, total: live(subject).total })}
          action={
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => toggle(subj.chapters.flatMap((c) => c.topics.map((x) => x.id)), true)}>{t('selectAll')}</Button>
              <Button size="sm" variant="ghost" onClick={() => toggle(subj.chapters.flatMap((c) => c.topics.map((x) => x.id)), false)}>{t('clearAll')}</Button>
            </div>
          } />
        <div className="space-y-5 p-5">
          {groups.map((g) => (
            <section key={g.title ?? 'all'}>
              {g.title && <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-secondary">{g.title}</h3>}
              <ul className="space-y-2">
                {g.chapters.map((ch) => <ChapterRow key={ch.id} ch={ch} done={done} toggle={toggle} />)}
              </ul>
            </section>
          ))}
        </div>
      </Card>

      <Card className="mt-6">
        <CardHeader title={t('history')} />
        <div className="p-5">
          {shownHistory.length === 0 ? <EmptyState title={t('historyEmpty')} className="py-6" /> : (
            <ul className="divide-y divide-line">
              {shownHistory.map((h) => (
                <li key={h.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                  <CheckCircle2 className={cn('h-4 w-4', h.status === 'scored' ? 'text-success' : 'text-muted')} aria-hidden />
                  {h.exam_year && <Badge tone="neutral">NEET {h.exam_year}</Badge>}
                  <span className="font-medium">{t(h.test_type === 'full_mock' ? 'typeFullMock' : h.test_type === 'chapter' ? 'typeChapter' : 'typePractice')}</span>
                  <span className="text-muted">{h.use_completed_syllabus ? t('fromCompleted', { n: h.topics_used }) : t('fromFull')}</span>
                  <span className="text-muted">{formatDate(h.started_at)}</span>
                  {h.score != null && <span className="ml-auto font-semibold tabular-nums">{Math.round(h.score)}/{h.max_score}</span>}
                  {h.status === 'in_progress' && <Link to={`/exam/${h.id}`} className="ml-auto font-semibold text-primary hover:underline">{t('open')}</Link>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      {(dirty || yearDirty) && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/95 px-4 py-3 shadow-lg backdrop-blur lg:left-64">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
            <span className="text-sm font-medium text-warning-ink">{t('unsaved')}</span>
            <Button onClick={save} loading={saving} leftIcon={<Save className="h-4 w-4" />}>{t('save')}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
