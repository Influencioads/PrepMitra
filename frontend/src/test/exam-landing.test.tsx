import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BankingLandingPage, NeetLandingPage } from '@/pages/public/ExamLandingPages';
import { LandingPage } from '@/pages/public/LandingPage';
import { safeNext } from '@/utils/safeNext';

// Production launch settings: NEET (medical) and banking are open.
beforeEach(() => {
  vi.stubEnv('VITE_OPEN_EXAM_CATEGORIES', 'banking,medical');
  vi.stubEnv('VITE_INTERVIEWS_ENABLED', 'false');
});
afterEach(() => vi.unstubAllEnvs());

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/neet" element={<NeetLandingPage />} />
        <Route path="/banking" element={<BankingLandingPage />} />
      </Routes>
    </MemoryRouter>,
  );

describe('NEET landing page', () => {
  it('pitches syllabus-based tests and sends new visitors to sign up, then to their NEET syllabus', async () => {
    renderAt('/neet');
    expect(await screen.findByRole('heading', { level: 1, name: /Tests built from the syllabus/ })).toBeInTheDocument();
    const ctas = screen.getAllByRole('link', { name: /Start a free NEET test/ });
    expect(ctas.length).toBeGreaterThan(0);
    for (const a of ctas) expect(a).toHaveAttribute('href', '/signup?next=%2Fneet%2Fsyllabus');
    // the official-syllabus facts and the promise
    expect(screen.getByText('Every chapter of the NMC syllabus')).toBeInTheDocument();
    expect(screen.getByText('20 chapters · 88 topics')).toBeInTheDocument();
    expect(screen.getByText('Never a question from a topic you have not studied')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Official source/ })).toHaveAttribute('href', expect.stringContaining('nta.ac.in'));
    expect(document.title).toMatch(/NEET \(UG\) 2027/);
  });
});

describe('Banking landing page', () => {
  it('lists only banking exams from the catalog and starts new visitors at sign-up', async () => {
    renderAt('/banking');
    expect(await screen.findByRole('heading', { level: 1, name: /Bank exam mocks/ })).toBeInTheDocument();
    const exams = screen.getByRole('heading', { name: 'Pick your bank exam' }).closest('section')!;
    const cards = await within(exams).findAllByRole('link', { name: /View details/i });
    expect(cards.length).toBeGreaterThan(0);
    for (const c of cards) expect(c.getAttribute('aria-label') ?? '').toMatch(/IBPS|SBI/);
    expect(screen.getAllByRole('link', { name: /Start a banking mock/ })[0]).toHaveAttribute('href', '/signup?next=%2Fexams%3Fcategory%3Dbanking');
  });
});

describe('Home page', () => {
  it('names NEET and banking in the hero and links both landing pages', async () => {
    renderAt('/');
    // the hero re-renders once the catalog loads, so wait for the settled page rather than the first node
    await waitFor(() => expect(screen.getByText(/for NEET \(UG\) · IBPS · SBI · RRB bank exams/)).toBeInTheDocument());
    const chooser = screen.getByRole('heading', { name: 'Which exam are you preparing for?' }).closest('section')!;
    expect(within(chooser).getByRole('link', { name: /NEET \(UG\) 2027/ })).toHaveAttribute('href', '/neet');
    expect(within(chooser).getByRole('link', { name: /Bank exams/ })).toHaveAttribute('href', '/banking');
  });
});

describe('safeNext', () => {
  it('keeps in-app paths and drops anything that could leave the site', () => {
    expect(safeNext('/neet/syllabus')).toBe('/neet/syllabus');
    expect(safeNext('/exams?category=banking')).toBe('/exams?category=banking');
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil', 'javascript:alert(1)', '', null]) expect(safeNext(bad)).toBeUndefined();
  });
});
