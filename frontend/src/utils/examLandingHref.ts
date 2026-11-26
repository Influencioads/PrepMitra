import type { ExamCategory } from '@prepmitra/shared';

/** The landing page for each exam category (SSC stands in for the whole "government" category). */
export const EXAM_LANDING_PATHS: Record<ExamCategory, string> = {
  banking: '/banking',
  medical: '/neet',
  government: '/ssc',
  railway: '/rrb',
  'civil-services': '/upsc',
  'higher-education': '/cat-gate',
  'campus-placement': '/placements',
};

export const examLandingHref = (category: ExamCategory): string => EXAM_LANDING_PATHS[category] ?? `/exams?category=${category}`;
