import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { formatShortDate } from '@prepmitra/shared';
import { AppText, Badge, Button, Card, CardHeader, ErrorState, IconTile, ListRow, LoadingSkeleton, Notice, ProgressBar, Screen } from '@/components';
import { neetService, type NeetHistoryItem, type Progress } from '@/services';
import { spacing } from '@/theme';

const TYPE_LABEL = { practice: 'Practice', chapter: 'Chapter test', full_mock: 'Full mock' } as const;

/** NEET (UG) hub: syllabus coverage, start a test from it, and recent NEET tests. */
export default function NeetHome() {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [history, setHistory] = useState<NeetHistoryItem[]>([]);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    try {
      const [p, h] = await Promise.all([neetService.progress(), neetService.history().catch(() => [])]);
      setProgress(p);
      setHistory(h);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <Screen><ErrorState title="Could not load NEET" description="Check your internet connection and try again." onRetry={load} /></Screen>;
  if (!progress) return <Screen><LoadingSkeleton /></Screen>;

  const pct = Math.round(progress.totals.completion_pct ?? 0);
  const v = progress.version;

  return (
    <Screen
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      footer={<Button title="Take a NEET test" size="lg" leftIcon="play" fullWidth onPress={() => router.push('/neet/test')} />}
    >
      <View style={styles.hero}>
        <IconTile name="medkit" tone="primary" size={48} />
        <View style={styles.flex}>
          <AppText variant="h2">NEET (UG)</AppText>
          <AppText variant="small">{v ? `${v.label}${v.status === 'official' ? '' : ' · provisional'}` : 'Physics, Chemistry, Botany and Zoology'}</AppText>
        </View>
      </View>

      <Card>
        <CardHeader title="My syllabus" subtitle={`${progress.totals.topics_completed} of ${progress.totals.topics_total} topics finished`} action={<Badge tone={pct >= 75 ? 'success' : pct > 0 ? 'warning' : 'neutral'} label={`${pct}%`} />} />
        <View style={styles.subjects}>
          {progress.subjects.map((s) => (
            <ProgressBar key={s.key} label={s.name} value={s.completion_pct} showValue size="sm" tone="secondary" />
          ))}
        </View>
        <Button title="Mark finished topics" variant="outline" leftIcon="checkbox-outline" fullWidth onPress={() => router.push('/neet/syllabus')} style={styles.mt} />
      </Card>

      {progress.totals.topics_completed === 0 && (
        <Notice tone="info" title="Tests use the whole syllabus for now">
          Mark the topics you have finished, and your tests will ask only from those.
        </Notice>
      )}

      <Card onPress={() => router.push('/exams/neet-ug')} accessibilityLabel="Full NEET mock, 180 questions">
        <View style={styles.row}>
          <IconTile name="document-text" tone="secondary" />
          <View style={styles.flex}>
            <AppText variant="bodyStrong">Full NEET mock</AppText>
            <AppText variant="small">180 questions · 3 hours · real exam pattern</AppText>
          </View>
        </View>
      </Card>

      <AppText variant="h3">Recent NEET tests</AppText>
      {history.length === 0 ? (
        <AppText variant="small">Your NEET tests will show here.</AppText>
      ) : (
        <Card padded={false}>
          {history.slice(0, 10).map((h) => (
            <ListRow
              key={h.id}
              icon={h.status === 'submitted' || h.score != null ? 'checkmark-circle-outline' : 'time-outline'}
              title={`${TYPE_LABEL[h.test_type] ?? 'Test'} · ${h.question_count} questions`}
              subtitle={`${formatShortDate(h.started_at)}${h.score != null && h.max_score ? ` · ${h.score}/${h.max_score}` : h.status === 'in_progress' ? ' · in progress' : ''}`}
              onPress={() => router.push(h.status === 'in_progress' ? `/neet/test?resume=${h.id}` : `/report-status/${h.id}`)}
            />
          ))}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  subjects: { gap: spacing.sm, marginTop: spacing.sm },
  mt: { marginTop: spacing.md },
});
