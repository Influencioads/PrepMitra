import { http } from './http';

/** NEET (UG) syllabus-based tests: GET/PUT coverage, check and start tests. Every rule is enforced by the server. */

export interface SyllabusVersion {
  id?: number;
  /** NEET exam year this syllabus is for, e.g. 2026 */
  year?: number | null;
  /** current: latest year with an official syllabus; upcoming: later years (provisional); previous: earlier */
  tag?: 'current' | 'upcoming' | 'previous' | null;
  is_default?: boolean;
  label: string;
  applies_to: string;
  status: 'official' | 'provisional' | string;
  is_official_for_target_year: boolean;
  source_url: string;
  notification_date?: string | null;
  academic_year?: string | null;
  verified_on?: string | null;
  note: string;
}

export interface SyllabusTopic { id: number; name: string; questions_available: number; completed: boolean }
export interface SyllabusChapter {
  id: number;
  name: string;
  unit?: string | null;
  branch?: string | null;
  topics: SyllabusTopic[];
  topics_total: number;
  topics_completed: number;
  status: 'completed' | 'in_progress' | 'not_started';
}
export interface SyllabusSubject { key: SubjectKey; name: string; chapters: SyllabusChapter[]; topics_total: number; topics_completed: number; completion_pct: number }
export interface SyllabusTree { version: SyllabusVersion | null; subjects: SyllabusSubject[] }

export type SubjectKey = 'physics' | 'chemistry' | 'botany' | 'zoology';
export type TestType = 'practice' | 'chapter' | 'full_mock';
export type Difficulty = 'easy' | 'medium' | 'hard' | 'mixed';

export interface SubjectProgress {
  key: SubjectKey; name: string; chapters_total: number; chapters_completed: number; chapters_in_progress: number;
  chapters_not_started: number; topics_total: number; topics_completed: number; completion_pct: number;
}
export interface Progress {
  version: SyllabusVersion | null;
  updated_at: string | null;
  completed_topic_ids: number[];
  totals: Omit<SubjectProgress, 'key' | 'name'>;
  subjects: SubjectProgress[];
}

export interface TestConfig {
  test_type: TestType;
  subjects?: SubjectKey[];
  chapter_ids?: number[];
  topic_ids?: number[];
  question_count?: number;
  difficulty: Difficulty;
  duration_min?: number;
  use_completed_syllabus: boolean;
  /** NEET exam year whose syllabus the test follows */
  year?: number;
  language?: string;
}

export interface ConfigCheck {
  can_generate: boolean;
  mode: 'completed_syllabus' | 'full_syllabus';
  message: string;
  topics_used?: number;
  chapters_used?: number;
  question_count?: number;
  subjects?: { key: SubjectKey; name: string; available: number; planned: number }[];
}

export interface NeetHistoryItem {
  id: string; status: string; started_at: string; submitted_at?: string | null; score?: number | null; max_score?: number | null;
  test_type: TestType; question_count: number; difficulty: Difficulty; use_completed_syllabus: boolean; topics_used: number;
  exam_year?: number | null;
}

export interface SyllabusVersions { versions: SyllabusVersion[]; selected_year: number | null }

export const neetService = {
  /** The year filter: each NEET exam year with a syllabus (current, upcoming) and the student's selected year. */
  versions: async (): Promise<SyllabusVersions> => (await http.get('/v1/neet/syllabus/versions')).data,
  syllabus: async (year?: number | null): Promise<SyllabusTree> =>
    (await http.get('/v1/neet/syllabus', { params: year ? { year } : undefined })).data,
  progress: async (year?: number | null): Promise<Progress> =>
    (await http.get('/v1/neet/student/progress', { params: year ? { year } : undefined })).data,
  /** Saves completed topics; `year` also becomes the student's NEET target year. */
  saveProgress: async (ids: number[], year?: number | null): Promise<Progress> =>
    (await http.put('/v1/neet/student/progress', { completed_topic_ids: ids, ...(year ? { year } : {}) })).data,
  configure: async (cfg: TestConfig): Promise<ConfigCheck> => (await http.post('/v1/neet/exams/configure', cfg)).data,
  /** Starts the test; returns the attempt id to open in the exam screen. */
  generate: async (cfg: TestConfig): Promise<string> => (await http.post('/v1/neet/exams/generate', cfg)).data.id,
  history: async (): Promise<NeetHistoryItem[]> => (await http.get('/v1/neet/exams/history')).data.items,
};
