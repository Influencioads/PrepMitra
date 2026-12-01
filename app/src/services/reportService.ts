import { Share } from 'react-native';
import type { ExamReport, InterviewReport, ReportStatusResponse } from '@prepmitra/shared';
import { API_ENDPOINTS } from '@prepmitra/shared';
import { examReportText, interviewReportText } from '@/utils/reportText';
import { http } from './http';
import { mapExamReport } from './backend';
import { USE_MOCK, delay } from './mock';

/** Why polling stopped: the report failed, it is taking too long, or the screen was closed. */
export class ReportPollError extends Error {
  constructor(
    public kind: 'failed' | 'timeout' | 'cancelled',
    message: string,
    public reportId?: string,
    public creditRestored?: boolean,
  ) {
    super(message);
  }
}

export const reportService = {
  /** GET /v1/attempts/{id}/report — 'processing' until the background job finishes. */
  async getReportStatus(attemptId: string): Promise<ReportStatusResponse> {
    const { data } = await http.get(API_ENDPOINTS.attemptReport(attemptId));
    if (data.status === 'ready') return { status: 'ready', report: mapExamReport(data, attemptId) };
    if (data.status === 'failed') {
      return {
        status: 'failed',
        reportId: data.id,
        creditRestored: !!data.credit_restored,
        message: data.error || (data.credit_restored ? 'Report generation failed. Your credit has been restored.' : 'Report generation failed.'),
      };
    }
    return { status: 'processing', progress: data.progress ?? undefined };
  },

  /** Polls every 3 s until the report is ready. Network drops and server hiccups (5xx) keep polling. */
  async pollExamReport(
    attemptId: string,
    opts: { intervalMs?: number; timeoutMs?: number; isCancelled?: () => boolean; onProgress?: (p: number | undefined) => void } = {},
  ): Promise<ExamReport> {
    const { intervalMs = 3000, timeoutMs = 150_000, isCancelled, onProgress } = opts;
    const started = Date.now();
    for (;;) {
      if (isCancelled?.()) throw new ReportPollError('cancelled', 'Report polling cancelled');
      let res: ReportStatusResponse | null = null;
      try {
        res = await reportService.getReportStatus(attemptId);
      } catch (e) {
        const status = (e as { status?: number })?.status ?? 0;
        if (status !== 0 && status < 500) throw e;
      }
      if (res?.status === 'ready') return res.report;
      if (res?.status === 'failed') throw new ReportPollError('failed', res.message, res.reportId, res.creditRestored);
      if (res) onProgress?.(res.progress);
      if (Date.now() - started + intervalMs > timeoutMs) {
        throw new ReportPollError('timeout', 'Your report is taking longer than usual. Check My tests in a minute.');
      }
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  },

  /** POST /v1/reports/{id}/retry */
  async retryReport(reportId: string): Promise<void> {
    await http.post(`/v1/reports/${reportId}/retry`);
  },

  /** POST /v1/reports/{id}/rating */
  async rate(reportId: string, rating: number): Promise<void> {
    if (!USE_MOCK) {
      await http.post(API_ENDPOINTS.reportRating(reportId), { rating });
      return;
    }
    await delay(300);
  },

  /** Live: adds a public 30-day link (POST /v1/reports/{id}/share) to the summary in the share sheet. */
  async shareExamReport(r: ExamReport): Promise<boolean> {
    let message = examReportText(r);
    if (!USE_MOCK) {
      const link = await http.post(`/v1/reports/${r.id}/share`).then((x) => x.data.share_url as string | undefined, () => undefined);
      if (link) message = `${message}\n\n${link}`;
    }
    const res = await Share.share({ title: `${r.examTitle} — report`, message });
    return res.action === Share.sharedAction;
  },

  async shareInterviewReport(r: InterviewReport): Promise<boolean> {
    const res = await Share.share({ title: `${r.roleTitle} — interview report`, message: interviewReportText(r) });
    return res.action === Share.sharedAction;
  },
};
