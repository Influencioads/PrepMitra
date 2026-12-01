import type { Attempt, AttemptEvent, Exam, ExamReport, LanguageCode, QuestionReviewItem } from '@prepmitra/shared';
import {
  API_ENDPOINTS, buildExamReport, createDemoAttempt, createId, getQuestionById, liveCatalog, scoreAttempt, toAnswersBody, toReview,
} from '@prepmitra/shared';
import { examUuid, fetchPaper, nextRev } from './backend';
import { http } from './http';
import { USE_MOCK, delay } from './mock';

/** Report-question reasons in the UI → backend reasons (wrong_answer | unclear | bad_translation | other). */
const FLAG_REASONS: Record<string, string> = {
  'wrong-answer': 'wrong_answer', wrong_answer: 'wrong_answer', 'wrong-key': 'wrong_answer',
  unclear: 'unclear', typo: 'unclear', 'unclear-question': 'unclear',
  translation: 'bad_translation', 'bad-translation': 'bad_translation', bad_translation: 'bad_translation',
};

// Anti-cheat events (app sent to the background etc.) wait here until the next successful call.
const pendingEvents: Record<string, AttemptEvent[]> = {};
async function flushEvents(attemptId: string): Promise<void> {
  const events = pendingEvents[attemptId];
  if (!events?.length || USE_MOCK) return;
  pendingEvents[attemptId] = [];
  try {
    await http.post(API_ENDPOINTS.attemptEvents(attemptId), { events });
  } catch (e) {
    const status = (e as { status?: number })?.status ?? 0;
    if (status === 0 || status >= 500) pendingEvents[attemptId] = [...events, ...(pendingEvents[attemptId] ?? [])].slice(-100);
  }
}

export const attemptService = {
  /** POST /v1/attempts — server deducts a credit (or uses the free trial) and assigns a paper; then GET /paper. */
  async start(exam: Exam, language: LanguageCode, opts: { mini?: boolean } = {}): Promise<Attempt> {
    if (!USE_MOCK) {
      const { data } = await http.post(API_ENDPOINTS.attempts, { exam_id: await examUuid(exam.id), language });
      void import('@/store/sync').then((m) => m.syncCredits()).catch(() => undefined);
      return fetchPaper(data.id, language);
    }
    await delay(700);
    return createDemoAttempt(exam, { id: createId('att'), language, mini: opts.mini });
  },

  /** GET /v1/attempts/{id}/paper — open an attempt created elsewhere (e.g. a NEET test) or resume one. */
  fetchPaper,

  async logEvent(attemptId: string, event: AttemptEvent): Promise<void> {
    (pendingEvents[attemptId] ??= []).push(event);
    await flushEvents(attemptId);
  },

  /** GET /v1/attempts/{id}/review — every question with the student's answer, key and explanation. */
  async fetchReview(attempt: Attempt): Promise<QuestionReviewItem[]> {
    if (!USE_MOCK) return attemptService.fetchReviewItems(attempt.id);
    await delay(200);
    const result = scoreAttempt(attempt.paper, attempt.states, getQuestionById);
    return result.questions.map((q, i) => ({
      questionId: q.questionId, number: i + 1, sectionId: q.sectionId, question: getQuestionById(q.questionId)!,
      answer: attempt.states[q.questionId]?.answer, outcome: q.outcome, marksAwarded: q.marksAwarded, timeSpentSec: q.timeSpentSec,
    }));
  },

  async fetchReviewItems(attemptId: string): Promise<QuestionReviewItem[]> {
    if (USE_MOCK) return [];
    const { items, questions } = toReview((await http.get(API_ENDPOINTS.attemptReview(attemptId))).data);
    liveCatalog.registerQuestions(questions);
    return items;
  },

  /** Loads review data so a report's question list can show text, answers and explanations. */
  async loadReviewQuestions(attemptId: string): Promise<void> {
    if (USE_MOCK) return;
    liveCatalog.registerQuestions(toReview((await http.get(API_ENDPOINTS.attemptReview(attemptId))).data).questions);
  },

  /** PUT /v1/attempts/{id}/answers — batched autosave. Returns the server's remaining seconds. */
  async saveAnswers(attempt: Attempt): Promise<{ remainingSec?: number }> {
    if (!USE_MOCK) {
      const { data } = await http.put(API_ENDPOINTS.attemptAnswers(attempt.id), toAnswersBody(attempt, nextRev(attempt.id), getQuestionById));
      void flushEvents(attempt.id);
      return { remainingSec: typeof data?.remaining_seconds === 'number' ? data.remaining_seconds : undefined };
    }
    await delay(120);
    return {};
  },

  /**
   * POST /v1/attempts/{id}/submit. Live mode only starts the report job and returns null;
   * the report screen then polls with reportService.pollExamReport.
   */
  async submit(exam: Exam, attempt: Attempt): Promise<ExamReport | null> {
    if (!USE_MOCK) {
      await http.put(API_ENDPOINTS.attemptAnswers(attempt.id), toAnswersBody(attempt, nextRev(attempt.id), getQuestionById)).catch(() => undefined);
      await http.post(API_ENDPOINTS.attemptSubmit(attempt.id)).catch((e) => {
        if ((e as { status?: number })?.status !== 409) throw e; // already submitted (e.g. time ran out on the server)
      });
      return null;
    }
    await delay(1200);
    return buildExamReport(exam, attempt, { id: createId('rep') });
  },

  /** POST /v1/questions/{id}/flags */
  async reportQuestion(questionId: string, reason: string, note?: string): Promise<void> {
    if (!USE_MOCK) {
      await http.post(API_ENDPOINTS.questionFlags(questionId), { reason: FLAG_REASONS[reason] ?? 'other', details: note ?? '' });
      return;
    }
    await delay(400);
  },
};
