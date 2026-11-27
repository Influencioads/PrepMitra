import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ConfigCheck, Progress, SyllabusTree } from '@/services/neetService';

const version = {
  year: 2027,
  label: 'NMC Syllabus for NEET (UG)-2026', applies_to: 'NEET (UG) 2027', status: 'provisional', is_official_for_target_year: false,
  source_url: 'https://nta.ac.in/Download/Notice/Notice_20260108180635.pdf', notification_date: '2025-12-22', verified_on: '2026-11-23',
  note: 'No NEET (UG) 2027 syllabus has been published yet.',
};
const chapter = (id: number, name: string, done: boolean[]) => ({
  id, name, unit: `Physics ${id}`, branch: null,
  topics: done.map((c, i) => ({ id: id * 10 + i, name: `${name} topic ${i + 1}`, questions_available: 20, completed: c })),
  topics_total: done.length, topics_completed: done.filter(Boolean).length,
  status: done.every(Boolean) ? 'completed' : done.some(Boolean) ? 'in_progress' : 'not_started',
});
const tree: SyllabusTree = {
  version,
  subjects: [
    { key: 'physics', name: 'Physics', chapters: [chapter(1, 'Kinematics', [true, true]), chapter(2, 'Laws of Motion', [false, false])] as never, topics_total: 4, topics_completed: 2, completion_pct: 50 },
    { key: 'chemistry', name: 'Chemistry', chapters: [], topics_total: 0, topics_completed: 0, completion_pct: 0 },
    { key: 'botany', name: 'Biology: Botany', chapters: [], topics_total: 0, topics_completed: 0, completion_pct: 0 },
    { key: 'zoology', name: 'Biology: Zoology', chapters: [], topics_total: 0, topics_completed: 0, completion_pct: 0 },
  ],
};
const progress: Progress = {
  version, updated_at: null, completed_topic_ids: [10, 11],
  totals: { chapters_total: 2, chapters_completed: 1, chapters_in_progress: 0, chapters_not_started: 1, topics_total: 4, topics_completed: 2, completion_pct: 50 },
  subjects: [{ key: 'physics', name: 'Physics', chapters_total: 2, chapters_completed: 1, chapters_in_progress: 0, chapters_not_started: 1, topics_total: 4, topics_completed: 2, completion_pct: 50 }],
};

const api = vi.hoisted(() => ({
  versions: vi.fn(), syllabus: vi.fn(), progress: vi.fn(), saveProgress: vi.fn(), configure: vi.fn(), generate: vi.fn(), history: vi.fn(),
}));
vi.mock('@/services/neetService', () => ({ neetService: api }));

import { NeetSyllabusPage } from '@/pages/neet/NeetSyllabusPage';
import { NeetTestSetupPage } from '@/pages/neet/NeetTestSetupPage';

beforeEach(() => {
  vi.clearAllMocks();
  api.versions.mockResolvedValue({
    versions: [
      { ...version, year: 2026, tag: 'current', status: 'official', applies_to: 'NEET (UG) 2026', is_official_for_target_year: true },
      { ...version, year: 2027, tag: 'upcoming' },
    ],
    selected_year: 2027,
  });
  api.syllabus.mockResolvedValue(tree);
  api.progress.mockResolvedValue(progress);
  api.history.mockResolvedValue([]);
  api.saveProgress.mockImplementation(async (ids: number[]) => ({ ...progress, completed_topic_ids: ids }));
});

describe('NEET syllabus page', () => {
  it('shows the provisional official syllabus and saves chapter and topic selections', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><NeetSyllabusPage /></MemoryRouter>);
    expect(await screen.findByText(/Provisional for NEET \(UG\) 2027/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Official source/ })).toHaveAttribute('href', version.source_url);

    // ticking a chapter selects every topic in it
    await user.click(screen.getByRole('checkbox', { name: 'Laws of Motion' }));
    await user.click(screen.getByRole('button', { name: /Save progress/ }));
    await waitFor(() => expect(api.saveProgress).toHaveBeenCalled());
    expect([...api.saveProgress.mock.calls[0]![0]].sort()).toEqual([10, 11, 20, 21]);

    // expand a chapter and untick one topic
    await user.click(screen.getByRole('button', { name: /Kinematics/ }));
    await user.click(screen.getByRole('checkbox', { name: 'Kinematics topic 2' }));
    await user.click(await screen.findByRole('button', { name: /Save progress/ }));
    await waitFor(() => expect(api.saveProgress).toHaveBeenCalledTimes(2));
    expect(api.saveProgress.mock.calls[1]![0]).not.toContain(11);
  });
});

describe('NEET exam-year filter', () => {
  it('lists the current and upcoming years and saves progress against the chosen year', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><NeetSyllabusPage /></MemoryRouter>);
    const current = await screen.findByRole('radio', { name: /NEET 2026.*Current/ });
    expect(screen.getByRole('radio', { name: /NEET 2027.*Upcoming.*provisional/ })).toHaveAttribute('aria-checked', 'true');
    await user.click(current);
    expect(current).toHaveAttribute('aria-checked', 'true');
    expect(api.syllabus).toHaveBeenLastCalledWith(2026);
    await user.click(screen.getByRole('button', { name: /Save progress/ }));
    await waitFor(() => expect(api.saveProgress).toHaveBeenCalledWith(expect.any(Array), 2026));
  });
});

describe('NEET test setup', () => {
  it('blocks the test with the server message when the completed syllabus is too small', async () => {
    const short: ConfigCheck = { can_generate: false, mode: 'completed_syllabus', message: 'Only 6 questions match your completed topics', subjects: [] };
    api.configure.mockResolvedValue(short);
    render(<MemoryRouter><NeetTestSetupPage /></MemoryRouter>);
    expect(await screen.findByText(/Only 6 questions match/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Start test/ })).toBeDisabled();
    expect(api.configure).toHaveBeenCalledWith(expect.objectContaining({ use_completed_syllabus: true, test_type: 'practice' }));
  });

  it('confirms the coverage, then starts the test and opens the exam screen', async () => {
    const user = userEvent.setup();
    api.configure.mockResolvedValue({ can_generate: true, mode: 'completed_syllabus', message: '30 questions from 2 completed topics in 1 chapters.', topics_used: 2, chapters_used: 1, subjects: [] });
    api.generate.mockResolvedValue('att-1');
    render(
      <MemoryRouter initialEntries={['/neet/test']}>
        <Routes>
          <Route path="/neet/test" element={<NeetTestSetupPage />} />
          <Route path="/exam/:id" element={<p>exam screen</p>} />
        </Routes>
      </MemoryRouter>,
    );
    const startBtn = await screen.findByRole('button', { name: /Start test/ });
    await waitFor(() => expect(startBtn).toBeEnabled());
    await user.click(startBtn);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/2 completed topics from 1 chapters/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /Start test/ }));
    expect(await screen.findByText('exam screen')).toBeInTheDocument();
    expect(api.generate).toHaveBeenCalledWith(expect.objectContaining({ use_completed_syllabus: true }));
  });

  it('lets a student with no marked topics start straight away from the whole syllabus', async () => {
    const user = userEvent.setup();
    const blank: SyllabusTree = { ...tree, subjects: tree.subjects.map((sub) => ({ ...sub, topics_completed: 0, completion_pct: 0 })) };
    api.syllabus.mockResolvedValue(blank);
    api.configure.mockResolvedValue({ can_generate: true, mode: 'full_syllabus', message: '30 questions from the whole syllabus.', subjects: [] });
    api.generate.mockResolvedValue('att-2');
    render(
      <MemoryRouter initialEntries={['/neet/test']}>
        <Routes>
          <Route path="/neet/test" element={<NeetTestSetupPage />} />
          <Route path="/exam/:id" element={<p>exam screen</p>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText(/this test uses the whole syllabus/)).toBeInTheDocument();
    const startBtn = screen.getByRole('button', { name: /Start test/ });
    await waitFor(() => expect(startBtn).toBeEnabled());
    expect(api.configure).toHaveBeenLastCalledWith(expect.objectContaining({ use_completed_syllabus: false }));
    await user.click(startBtn);
    expect(await screen.findByText('exam screen')).toBeInTheDocument();
    expect(api.generate).toHaveBeenCalledWith(expect.objectContaining({ use_completed_syllabus: false }));
  });
});
