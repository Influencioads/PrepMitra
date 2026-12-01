import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { usePreventRemove } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Badge, Button, Card, ErrorState, LoadingSkeleton, ProgressBar, Screen, SegmentedControl, toast } from '@/components';
import { errorMessage, neetService, type SubjectKey, type SyllabusChapter, type SyllabusTree } from '@/services';
import { colors, radii, spacing, TOUCH } from '@/theme';

function Tick({ checked, partial, onPress, label }: { checked: boolean; partial?: boolean; onPress: () => void; label: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: checked ? true : partial ? 'mixed' : false }}
      accessibilityLabel={label}
      hitSlop={8}
      style={[styles.tick, (checked || partial) && styles.tickOn]}
    >
      {checked ? <Ionicons name="checkmark" size={16} color={colors.white} /> : partial ? <View style={styles.dash} /> : null}
    </Pressable>
  );
}

function ChapterRow({ ch, done, toggle }: { ch: SyllabusChapter; done: Set<number>; toggle: (ids: number[], on: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const ids = ch.topics.map((t) => t.id);
  const n = ids.filter((id) => done.has(id)).length;
  const all = n === ids.length && ids.length > 0;
  return (
    <View style={styles.chapter}>
      <View style={styles.chapterHead}>
        <Tick checked={all} partial={n > 0} onPress={() => toggle(ids, !all)} label={ch.name} />
        <Pressable style={styles.chapterTitle} onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
          <View style={styles.flex}>
            <AppText variant="bodyStrong" numberOfLines={2}>{ch.name}</AppText>
            <AppText variant="caption">{`${n}/${ids.length} topics${ch.unit ? ` · ${ch.unit}` : ''}`}</AppText>
          </View>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textSecondary} />
        </Pressable>
      </View>
      {open && (
        <View style={styles.topics}>
          {ch.topics.map((t) => (
            <Pressable key={t.id} style={styles.topic} onPress={() => toggle([t.id], !done.has(t.id))} accessibilityRole="checkbox" accessibilityState={{ checked: done.has(t.id) }}>
              <Tick checked={done.has(t.id)} onPress={() => toggle([t.id], !done.has(t.id))} label={t.name} />
              <AppText variant="small" style={styles.flex} color={colors.text}>{t.name}</AppText>
              <AppText variant="caption">{`${t.questions_available} Qs`}</AppText>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

/** Mark the NEET topics the student has finished; tests then ask only from those. */
export default function NeetSyllabus() {
  const [tree, setTree] = useState<SyllabusTree | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [done, setDone] = useState<Set<number>>(new Set());
  const [saved, setSaved] = useState<Set<number>>(new Set());
  const [subject, setSubject] = useState<SubjectKey>('physics');
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    try {
      const v = await neetService.versions().catch(() => ({ versions: [], selected_year: null }));
      const [tr, pr] = await Promise.all([neetService.syllabus(v.selected_year), neetService.progress(v.selected_year)]);
      setTree(tr);
      setYear(v.selected_year ?? tr.version?.year ?? null);
      const s = new Set(pr.completed_topic_ids);
      setDone(s);
      setSaved(new Set(s));
    } catch {
      setError(true);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const dirty = useMemo(() => done.size !== saved.size || [...done].some((id) => !saved.has(id)), [done, saved]);
  usePreventRemove(dirty && !saving, ({ repeat }) => {
    Alert.alert('Leave without saving?', 'You ticked topics that are not saved yet.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: repeat },
    ]);
  });

  const toggle = (ids: number[], on: boolean) =>
    setDone((prev) => {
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
      const s = new Set(pr.completed_topic_ids);
      setDone(s);
      setSaved(new Set(s));
      toast.success('Syllabus saved. Your tests now follow it.');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  if (error) return <Screen><ErrorState title="Could not load the syllabus" description="Check your internet connection and try again." onRetry={load} /></Screen>;
  if (!tree) return <Screen><LoadingSkeleton variant="list" rows={6} /></Screen>;

  const subj = tree.subjects.find((s) => s.key === subject) ?? tree.subjects[0];
  const subjDone = subj ? subj.chapters.flatMap((c) => c.topics).filter((t) => done.has(t.id)).length : 0;
  const subjTotal = subj?.topics_total ?? 0;

  return (
    <Screen
      footer={
        <Button
          title={dirty ? 'Save my syllabus' : 'Saved'}
          size="lg"
          leftIcon={dirty ? 'save-outline' : 'checkmark-done'}
          fullWidth
          disabled={!dirty}
          loading={saving}
          onPress={save}
        />
      }
    >
      <AppText variant="small">Tick what you have studied. Open a chapter to tick single topics.</AppText>
      {tree.version && <Badge tone={tree.version.status === 'official' ? 'success' : 'warning'} label={tree.version.label} style={styles.self} />}
      <SegmentedControl
        scrollable
        segments={tree.subjects.map((s) => ({ value: s.key, label: s.name }))}
        value={subject}
        onChange={setSubject}
        accessibilityLabel="Subject"
      />
      {subj && (
        <>
          <ProgressBar label={`${subj.name}: ${subjDone} of ${subjTotal} topics`} value={subjDone} max={Math.max(1, subjTotal)} tone="secondary" />
          <Card padded={false}>
            {subj.chapters.map((ch) => <ChapterRow key={ch.id} ch={ch} done={done} toggle={toggle} />)}
          </Card>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  self: { alignSelf: 'flex-start' },
  chapter: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  chapterHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, minHeight: TOUCH + 12 },
  chapterTitle: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  topics: { paddingLeft: spacing.xl + spacing.md, paddingRight: spacing.md, paddingBottom: spacing.sm },
  topic: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: TOUCH },
  tick: { width: 24, height: 24, borderRadius: radii.sm, borderWidth: 2, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  tickOn: { backgroundColor: colors.secondary, borderColor: colors.secondary },
  dash: { width: 10, height: 2, backgroundColor: colors.white, borderRadius: 1 },
});
