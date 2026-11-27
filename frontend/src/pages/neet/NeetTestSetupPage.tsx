import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookCheck, Play } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button, ButtonLink, Card, CardHeader, ChoiceChip, ConfirmationDialog, EmptyState, ErrorState, Field, Input, LoadingSkeleton, Notice, PageHeader, Spinner, Switch } from '@/components/ui';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useT } from '@/i18n';
import { neetMessages } from '@/i18n/messages/neet';
import { cn } from '@/utils/cn';
import type { ConfigCheck, Difficulty, SubjectKey, SyllabusTree, SyllabusVersion, TestConfig, TestType } from '@/services/neetService';
import { neetService } from '@/services/neetService';
import { VersionBanner } from '@/components/neet/VersionBanner';
import { YearFilter } from '@/components/neet/YearFilter';

const SUBJECTS: SubjectKey[] = ['physics', 'chemistry', 'botany', 'zoology'];
const DIFFS: Difficulty[] = ['mixed', 'easy', 'medium', 'hard'];
const diffKey = { easy: 'diffEasy', medium: 'diffMedium', hard: 'diffHard', mixed: 'diffMixed' } as const;

export function NeetTestSetupPage() {
  const t = useT(neetMessages);
  useDocumentTitle(t('setupTitle'));
  const navigate = useNavigate();
  const [tree, setTree] = useState<SyllabusTree | null>(null);
  const [error, setError] = useState(false);
  const [type, setType] = useState<TestType>('practice');
  const [subjects, setSubjects] = useState<SubjectKey[]>(SUBJECTS);
  const [chapterIds, setChapterIds] = useState<number[]>([]);
  const [count, setCount] = useState(30);
  const [duration, setDuration] = useState(30);
  const [difficulty, setDifficulty] = useState<Difficulty>('mixed');
  const [onlyCompleted, setOnlyCompleted] = useState(true);
  const defaultedScope = useRef(false);
  const [check, setCheck] = useState<ConfigCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [starting, setStarting] = useState(false);
  const [versions, setVersions] = useState<SyllabusVersion[]>([]);
  const [year, setYear] = useState<number | null>(null);

  const load = () => {
    setError(false);
    neetService.versions().then((v) => { setVersions(v.versions); setYear((y) => y ?? v.selected_year); }).catch(() => undefined);
    neetService.syllabus().then((tr) => { setTree(tr); setYear((y) => y ?? tr.version?.year ?? null); }).catch(() => setError(true));
  };
  const pickYear = (y: number) => {
    setYear(y);
    neetService.syllabus(y).then(setTree).catch(() => undefined);
  };
  useEffect(load, []);

  const completedCount = useMemo(() => tree?.subjects.reduce((n, s) => n + s.topics_completed, 0) ?? 0, [tree]);
  // A student who has not marked any topics yet starts with the whole syllabus, so a first test is never blocked.
  // Decided once, when the syllabus first loads; after that the switch is the student's.
  useEffect(() => {
    if (!tree || defaultedScope.current) return;
    defaultedScope.current = true;
    if (completedCount === 0) setOnlyCompleted(false);
  }, [tree, completedCount]);
  // chapters the student has started (at least one completed topic), in the chosen subjects
  const chapterChoices = useMemo(() => (tree?.subjects ?? []).filter((s) => subjects.includes(s.key))
    .flatMap((s) => s.chapters.filter((c) => !onlyCompleted || c.topics_completed > 0).map((c) => ({ ...c, subject: s.name }))), [tree, subjects, onlyCompleted]);

  const cfg: TestConfig = useMemo(() => ({
    test_type: type,
    subjects: type === 'full_mock' ? undefined : subjects,
    chapter_ids: type === 'chapter' ? chapterIds : undefined,
    question_count: type === 'full_mock' ? undefined : count,
    duration_min: type === 'full_mock' ? undefined : duration,
    difficulty: type === 'full_mock' ? 'mixed' : difficulty,
    use_completed_syllabus: onlyCompleted,
    ...(year ? { year } : {}),
  }), [type, subjects, chapterIds, count, duration, difficulty, onlyCompleted, year]);

  // Live check against the server (the server is the only judge of what is allowed).
  useEffect(() => {
    if (!tree) return;
    if (type === 'chapter' && chapterIds.length === 0) {
      setCheck(null);
      setCheckError(null);
      return;
    }
    setChecking(true);
    const h = setTimeout(() => {
      neetService.configure(cfg)
        .then((c) => { setCheck(c); setCheckError(null); })
        .catch((e: { message?: string }) => { setCheck(null); setCheckError(e.message ?? 'Could not check this test'); })
        .finally(() => setChecking(false));
    }, 300);
    return () => clearTimeout(h);
  }, [cfg, tree, type, chapterIds.length]);

  const start = async () => {
    setStarting(true);
    try {
      const id = await neetService.generate(cfg);
      void import('@/store/sync').then((m) => m.syncCredits()).catch(() => undefined);
      navigate(`/exam/${id}`, { replace: true });
    } catch (e) {
      const err = e as { code?: string; message?: string };
      toast.error(err.code === 'test_in_progress' ? t('inProgressTest') : err.message ?? 'Could not start the test');
      setStarting(false);
      setConfirm(false);
    }
  };

  if (error) return <ErrorState onRetry={load} />;
  if (!tree) return <LoadingSkeleton variant="page" />;

  const toggleSubject = (s: SubjectKey) => setSubjects((cur) => (cur.includes(s) ? (cur.length > 1 ? cur.filter((x) => x !== s) : cur) : [...cur, s]));
  const subjName = (k: SubjectKey) => tree.subjects.find((s) => s.key === k)?.name ?? k;
  // Off the completed syllabus there is no coverage to confirm: start straight away.
  const skipConfirm = !onlyCompleted;

  return (
    <div>
      <PageHeader title={t('setupTitle')} description={t('setupLead')}
        actions={<ButtonLink to="/neet/syllabus" variant="outline" leftIcon={<BookCheck className="h-4 w-4" />}>{t('updateProgress')}</ButtonLink>} />
      <YearFilter versions={versions} value={year} onChange={pickYear} />
      <VersionBanner v={tree.version} />

      {completedCount === 0 && (
        <Notice tone={onlyCompleted ? 'warning' : 'info'} className="mb-5" title={onlyCompleted ? t('noProgress') : t('noProgressWholeSyllabus')}
          action={<ButtonLink to="/neet/syllabus" size="sm">{t('noProgressAction')}</ButtonLink>} />
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <Card>
          <div className="space-y-6 p-5">
            <section>
              <h2 className="mb-2 text-sm font-semibold">{t('stepType')}</h2>
              <div className="grid gap-2 sm:grid-cols-3">
                {(['practice', 'chapter', 'full_mock'] as TestType[]).map((k) => (
                  <button key={k} type="button" aria-pressed={type === k} onClick={() => setType(k)}
                    className={cn('rounded-xl border p-3 text-left transition-colors', type === k ? 'border-secondary bg-secondary-soft' : 'border-line hover:border-secondary')}>
                    <span className="block font-semibold">{t(k === 'practice' ? 'typePractice' : k === 'chapter' ? 'typeChapter' : 'typeFullMock')}</span>
                    <span className="mt-0.5 block text-xs text-muted">{t(k === 'practice' ? 'practiceHint' : k === 'chapter' ? 'chapterHint' : 'fullMockHint')}</span>
                  </button>
                ))}
              </div>
            </section>

            <Switch checked={onlyCompleted} onChange={setOnlyCompleted}
              label={type === 'full_mock' ? t('onlyCompleted') : t('onlyCompleted')}
              description={type === 'full_mock' && !onlyCompleted ? t('fullSyllabusMock') : t('onlyCompletedHint')} />

            {type !== 'full_mock' && (
              <section>
                <h2 className="mb-2 text-sm font-semibold">{t('subjects')}</h2>
                <div className="flex flex-wrap gap-2">
                  <ChoiceChip selected={subjects.length === SUBJECTS.length} onClick={() => setSubjects(SUBJECTS)}>{t('allSubjects')}</ChoiceChip>
                  {SUBJECTS.map((s) => <ChoiceChip key={s} selected={subjects.includes(s) && subjects.length < SUBJECTS.length} onClick={() => (subjects.length === SUBJECTS.length ? setSubjects([s]) : toggleSubject(s))}>{subjName(s)}</ChoiceChip>)}
                </div>
              </section>
            )}

            {type === 'chapter' && (
              <section>
                <h2 className="text-sm font-semibold">{t('chapters')}</h2>
                <p className="mb-2 text-xs text-muted">{t('chaptersHint')}</p>
                {chapterChoices.length === 0 ? <EmptyState title={t('noCompletedChapters')} className="py-4" /> : (
                  <div className="grid max-h-80 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                    {chapterChoices.map((c) => (
                      <label key={c.id} className={cn('flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-sm', chapterIds.includes(c.id) ? 'border-secondary bg-secondary-soft' : 'border-line')}>
                        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#1E5E47]" checked={chapterIds.includes(c.id)}
                          onChange={(e) => setChapterIds((cur) => (e.target.checked ? [...cur, c.id] : cur.filter((x) => x !== c.id)))} />
                        <span className="flex-1"><span className="font-medium">{c.name}</span><span className="block text-xs text-muted">{c.subject} · {c.topics_completed}/{c.topics_total}</span></span>
                      </label>
                    ))}
                  </div>
                )}
              </section>
            )}

            {type !== 'full_mock' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t('questions')}>
                  {(ids) => (
                    <Input id={ids.id} type="number" min={5} max={90} value={count}
                      onChange={(e) => { const n = Math.max(5, Math.min(90, Number(e.target.value) || 5)); setCount(n); setDuration(n); }} />
                  )}
                </Field>
                <Field label={t('duration')}>
                  {(ids) => (
                    <Input id={ids.id} type="number" min={5} max={180} value={duration}
                      onChange={(e) => setDuration(Math.max(5, Math.min(180, Number(e.target.value) || 5)))} />
                  )}
                </Field>
              </div>
            )}

            {type !== 'full_mock' && (
              <section>
                <h2 className="mb-2 text-sm font-semibold">{t('difficulty')}</h2>
                <div className="flex flex-wrap gap-2">
                  {DIFFS.map((d) => <ChoiceChip key={d} selected={difficulty === d} onClick={() => setDifficulty(d)}>{t(diffKey[d])}</ChoiceChip>)}
                </div>
              </section>
            )}
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="lg:sticky lg:top-24">
            <CardHeader title={t('coverageTitle')} />
            <div className="space-y-3 p-5 text-sm">
              {checking && <p className="flex items-center gap-2 text-muted"><Spinner className="h-4 w-4" /> {t('checking')}</p>}
              {checkError && !checking && <Notice tone="danger">{checkError}</Notice>}
              {check && !checking && (
                <>
                  <Notice tone={check.can_generate ? 'success' : 'warning'}>{check.message}</Notice>
                  {check.subjects && (
                    <ul className="space-y-1">
                      {check.subjects.map((s) => (
                        <li key={s.key} className="flex justify-between text-xs"><span>{s.name}</span><span className="tabular-nums text-muted">{t('available', { n: s.available })}</span></li>
                      ))}
                    </ul>
                  )}
                </>
              )}
              <Button className="w-full" disabled={!check?.can_generate || checking} onClick={() => (skipConfirm ? start() : setConfirm(true))}
                leftIcon={<Play className="h-4 w-4" />} loading={starting}>
                {t('start')}
              </Button>
              <p className="text-center text-xs"><Link to="/neet/syllabus" className="font-medium text-secondary hover:underline">{t('updateProgress')}</Link></p>
            </div>
          </Card>
        </div>
      </div>

      <ConfirmationDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t('coverageTitle')}
        description={t('coverageBody', { topics: check?.topics_used ?? 0, chapters: check?.chapters_used ?? 0 })}
        confirmLabel={starting ? t('starting') : t('start')}
        cancelLabel={t('updateProgress')}
        onConfirm={start}
        loading={starting}
      />
    </div>
  );
}
