import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  AppText, Button, Card, Checkbox, Chip, ConfirmDialog, ErrorState, LoadingSkeleton, Notice, Screen, SwitchRow, toast,
} from '@/components';
import {
  attemptService, errorMessage, neetService,
  type ConfigCheck, type Difficulty, type SubjectKey, type SyllabusTree, type TestConfig, type TestType,
} from '@/services';
import { useExamStore } from '@/store';
import { syncCredits } from '@/store/sync';
import { colors, radii, spacing } from '@/theme';

const SUBJECTS: SubjectKey[] = ['physics', 'chemistry', 'botany', 'zoology'];
const DIFFS: { key: Difficulty; label: string }[] = [
  { key: 'mixed', label: 'Mixed' },
  { key: 'easy', label: 'Easy' },
  { key: 'medium', label: 'Medium' },
  { key: 'hard', label: 'Hard' },
];
const TYPES: { key: TestType; title: string; hint: string }[] = [
  { key: 'practice', title: 'Practice', hint: 'Quick questions from your subjects' },
  { key: 'chapter', title: 'Chapter test', hint: 'Pick the chapters to test' },
  { key: 'full_mock', title: 'Full mock', hint: '180 questions, NEET pattern' },
];
const COUNTS = [10, 20, 30, 45, 60, 90];

/** Build a NEET test from the student's syllabus. The server checks every rule and builds the paper. */
export default function NeetTest() {
  const { resume } = useLocalSearchParams<{ resume?: string }>();
  const saveAttempt = useExamStore((s) => s.saveAttempt);
  const [tree, setTree] = useState<SyllabusTree | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const [type, setType] = useState<TestType>('practice');
  const [subjects, setSubjects] = useState<SubjectKey[]>(SUBJECTS);
  const [chapterIds, setChapterIds] = useState<number[]>([]);
  const [count, setCount] = useState(30);
  const [difficulty, setDifficulty] = useState<Difficulty>('mixed');
  const [onlyCompleted, setOnlyCompleted] = useState(true);
  const defaulted = useRef(false);
  const [check, setCheck] = useState<ConfigCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [starting, setStarting] = useState(false);

  /** Loads the paper of a NEET attempt and opens the exam screen. */
  const openAttempt = async (id: string) => {
    const attempt = await attemptService.fetchPaper(id);
    saveAttempt(attempt);
    router.replace(`/exam/${id}`);
  };

  const load = () => {
    setError(false);
    neetService
      .versions()
      .catch(() => ({ versions: [], selected_year: null }))
      .then(async (v) => {
        const tr = await neetService.syllabus(v.selected_year);
        setTree(tr);
        setYear(v.selected_year ?? tr.version?.year ?? null);
      })
      .catch(() => setError(true));
  };
  useEffect(() => {
    if (resume) {
      openAttempt(resume).catch((e) => {
        toast.error(errorMessage(e));
        load();
      });
      return;
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resume]);

  const completedCount = useMemo(() => tree?.subjects.reduce((n, s) => n + s.topics_completed, 0) ?? 0, [tree]);
  // No topics marked yet: start from the whole syllabus so a first test is never blocked.
  useEffect(() => {
    if (!tree || defaulted.current) return;
    defaulted.current = true;
    if (completedCount === 0) setOnlyCompleted(false);
  }, [tree, completedCount]);

  const chapterChoices = useMemo(
    () =>
      (tree?.subjects ?? [])
        .filter((s) => subjects.includes(s.key))
        .flatMap((s) => s.chapters.filter((c) => !onlyCompleted || c.topics_completed > 0).map((c) => ({ ...c, subject: s.name }))),
    [tree, subjects, onlyCompleted],
  );

  const cfg: TestConfig = useMemo(
    () => ({
      test_type: type,
      subjects: type === 'full_mock' ? undefined : subjects,
      chapter_ids: type === 'chapter' ? chapterIds : undefined,
      question_count: type === 'full_mock' ? undefined : count,
      duration_min: type === 'full_mock' ? undefined : count,
      difficulty: type === 'full_mock' ? 'mixed' : difficulty,
      use_completed_syllabus: onlyCompleted,
      ...(year ? { year } : {}),
    }),
    [type, subjects, chapterIds, count, difficulty, onlyCompleted, year],
  );

  // Live check against the server (it is the only judge of what is allowed).
  useEffect(() => {
    if (!tree) return;
    if (type === 'chapter' && chapterIds.length === 0) {
      setCheck(null);
      setCheckError(null);
      return;
    }
    setChecking(true);
    const h = setTimeout(() => {
      neetService
        .configure(cfg)
        .then((c) => {
          setCheck(c);
          setCheckError(null);
        })
        .catch((e) => {
          setCheck(null);
          setCheckError(errorMessage(e, 'Could not check this test.'));
        })
        .finally(() => setChecking(false));
    }, 300);
    return () => clearTimeout(h);
  }, [cfg, tree, type, chapterIds.length]);

  const start = async () => {
    setStarting(true);
    try {
      const id = await neetService.generate(cfg);
      void syncCredits().catch(() => undefined);
      await openAttempt(id);
    } catch (e) {
      const err = e as { code?: string };
      toast.error(err.code === 'test_in_progress' ? 'You already have a NEET test in progress. Finish it first (Home → Continue).' : errorMessage(e, 'Could not start the test.'));
      setStarting(false);
      setConfirm(false);
    }
  };

  if (resume && !tree && !error) return <Screen><View style={styles.center}><ActivityIndicator color={colors.primary} /><AppText variant="small">Opening your test…</AppText></View></Screen>;
  if (error) return <Screen><ErrorState title="Could not load NEET" description="Check your internet connection and try again." onRetry={load} /></Screen>;
  if (!tree) return <Screen><LoadingSkeleton /></Screen>;

  const subjName = (k: SubjectKey) => tree.subjects.find((s) => s.key === k)?.name ?? k;
  const toggleSubject = (s: SubjectKey) =>
    setSubjects((cur) => (cur.length === SUBJECTS.length ? [s] : cur.includes(s) ? (cur.length > 1 ? cur.filter((x) => x !== s) : cur) : [...cur, s]));

  return (
    <Screen
      footer={
        <View style={styles.footer}>
          {checking ? (
            <View style={styles.checkRow}><ActivityIndicator size="small" color={colors.primary} /><AppText variant="small">Checking questions…</AppText></View>
          ) : checkError ? (
            <AppText variant="small" color={colors.error}>{checkError}</AppText>
          ) : check ? (
            <AppText variant="small" color={check.can_generate ? colors.success : colors.warning}>{check.message}</AppText>
          ) : type === 'chapter' ? (
            <AppText variant="small">Pick at least one chapter.</AppText>
          ) : null}
          <Button
            title="Start test"
            size="lg"
            leftIcon="play"
            fullWidth
            disabled={!check?.can_generate || checking}
            loading={starting}
            onPress={() => (onlyCompleted ? setConfirm(true) : void start())}
          />
        </View>
      }
    >
      {completedCount === 0 && (
        <Notice
          tone={onlyCompleted ? 'warning' : 'info'}
          title={onlyCompleted ? 'You have not marked any topics yet' : 'This test uses the whole syllabus'}
          action={<Button title="Mark topics" size="sm" variant="soft" onPress={() => router.push('/neet/syllabus')} />}
        >
          Mark the topics you have finished to test only those.
        </Notice>
      )}

      <AppText variant="label">Type of test</AppText>
      <View style={styles.types}>
        {TYPES.map((t) => (
          <Pressable
            key={t.key}
            onPress={() => setType(t.key)}
            accessibilityRole="radio"
            accessibilityState={{ selected: type === t.key }}
            style={[styles.type, type === t.key && styles.typeOn]}
          >
            <AppText variant="bodyStrong">{t.title}</AppText>
            <AppText variant="caption">{t.hint}</AppText>
          </Pressable>
        ))}
      </View>

      <Card>
        <SwitchRow
          label="Only my finished topics"
          description={type === 'full_mock' && !onlyCompleted ? 'Full syllabus mock, like the real exam.' : 'Questions come only from topics you marked as finished.'}
          value={onlyCompleted}
          onValueChange={setOnlyCompleted}
        />
      </Card>

      {type !== 'full_mock' && (
        <>
          <AppText variant="label">Subjects</AppText>
          <View style={styles.chips}>
            <Chip label="All subjects" selected={subjects.length === SUBJECTS.length} onPress={() => setSubjects(SUBJECTS)} />
            {SUBJECTS.map((s) => (
              <Chip key={s} label={subjName(s)} selected={subjects.includes(s) && subjects.length < SUBJECTS.length} onPress={() => toggleSubject(s)} />
            ))}
          </View>
        </>
      )}

      {type === 'chapter' && (
        <>
          <AppText variant="label">Chapters</AppText>
          {chapterChoices.length === 0 ? (
            <AppText variant="small">No finished chapters in these subjects yet. Mark topics first, or turn off “Only my finished topics”.</AppText>
          ) : (
            <Card>
              {chapterChoices.map((c) => (
                <Checkbox
                  key={c.id}
                  label={c.name}
                  description={`${c.subject} · ${c.topics_completed}/${c.topics_total} topics`}
                  checked={chapterIds.includes(c.id)}
                  onChange={(on) => setChapterIds((cur) => (on ? [...cur, c.id] : cur.filter((x) => x !== c.id)))}
                />
              ))}
            </Card>
          )}
        </>
      )}

      {type !== 'full_mock' && (
        <>
          <AppText variant="label">{`Questions · ${count} (${count} min)`}</AppText>
          <View style={styles.chips}>
            {COUNTS.map((n) => <Chip key={n} label={String(n)} selected={count === n} onPress={() => setCount(n)} />)}
          </View>
          <AppText variant="label">Difficulty</AppText>
          <View style={styles.chips}>
            {DIFFS.map((d) => <Chip key={d.key} label={d.label} selected={difficulty === d.key} onPress={() => setDifficulty(d.key)} />)}
          </View>
        </>
      )}

      {check?.subjects && (
        <Card>
          <AppText variant="smallStrong">Questions available</AppText>
          {check.subjects.map((s) => (
            <View key={s.key} style={styles.availRow}>
              <AppText variant="small">{s.name}</AppText>
              <AppText variant="small">{s.available}</AppText>
            </View>
          ))}
        </Card>
      )}

      <ConfirmDialog
        visible={confirm}
        title="Start this test?"
        message={`Questions come from ${check?.topics_used ?? 0} topics in ${check?.chapters_used ?? 0} chapters you marked as finished.`}
        confirmLabel="Start test"
        cancelLabel="Not now"
        loading={starting}
        onConfirm={() => void start()}
        onCancel={() => setConfirm(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
  footer: { gap: spacing.sm },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  types: { gap: spacing.sm },
  type: { borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.lg, padding: spacing.md, backgroundColor: colors.card, gap: 2 },
  typeOn: { borderColor: colors.secondary, backgroundColor: colors.secondarySoft },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  availRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.xs },
});
