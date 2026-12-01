import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AppText, Button, EmptyState, ProgressBar, Screen } from '@/components';
import { attemptService, errorMessage, reportService, ReportPollError } from '@/services';
import { useExamStore } from '@/store';
import { colors, spacing } from '@/theme';

/**
 * After submitting (live API) the server scores the test and writes the report in a background job.
 * This screen polls until it is ready, then opens the result.
 */
export default function ReportStatus() {
  const { attemptId = '' } = useLocalSearchParams<{ attemptId: string }>();
  const completeAttempt = useExamStore((s) => s.completeAttempt);
  const [progress, setProgress] = useState<number | undefined>();
  const [failure, setFailure] = useState<{ message: string; reportId?: string; retryable: boolean } | null>(null);
  const [retrying, setRetrying] = useState(false);
  const cancelled = useRef(false);

  const poll = useCallback(async () => {
    setFailure(null);
    try {
      const report = await reportService.pollExamReport(attemptId, { isCancelled: () => cancelled.current, onProgress: setProgress });
      // Question text, answer key and explanations for the review list.
      await attemptService.loadReviewQuestions(attemptId).catch(() => undefined);
      const attempt = useExamStore.getState().attempts[attemptId];
      if (attempt) completeAttempt(attempt, report);
      else useExamStore.setState((s) => ({ reports: { ...s.reports, [report.id]: report } }));
      if (!cancelled.current) router.replace(`/exam-result/${report.id}`);
    } catch (e) {
      if (cancelled.current) return;
      if (e instanceof ReportPollError) setFailure({ message: e.message, reportId: e.reportId, retryable: e.kind === 'failed' && !!e.reportId });
      else setFailure({ message: errorMessage(e), retryable: false });
    }
  }, [attemptId, completeAttempt]);

  useEffect(() => {
    cancelled.current = false;
    void poll();
    return () => {
      cancelled.current = true;
    };
  }, [poll]);

  if (failure) {
    return (
      <Screen>
        <EmptyState icon="hourglass-outline" title="Report not ready" description={failure.message}>
          <View style={styles.actions}>
            {failure.retryable ? (
              <Button
                title="Try again"
                loading={retrying}
                onPress={async () => {
                  setRetrying(true);
                  await reportService.retryReport(failure.reportId!).catch(() => undefined);
                  setRetrying(false);
                  void poll();
                }}
              />
            ) : (
              <Button title="Check again" onPress={() => void poll()} />
            )}
            <Button title="Go home" variant="ghost" onPress={() => router.dismissTo('/home')} />
          </View>
        </EmptyState>
      </Screen>
    );
  }

  return (
    <Screen scroll={false}>
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
        <AppText variant="h3" align="center">Checking your answers…</AppText>
        <AppText variant="small" align="center">Your score, mistakes and 7-day plan are being prepared. This usually takes under a minute.</AppText>
        {progress !== undefined && (
          <View style={styles.bar}>
            <ProgressBar value={progress} showValue />
          </View>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.lg },
  bar: { alignSelf: 'stretch' },
  actions: { gap: spacing.sm, alignSelf: 'stretch' },
});
