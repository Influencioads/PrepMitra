import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useI18nStore } from '@/i18n';
import { examLandingMessages } from '@/i18n/messages/examLanding';
import {
  CatGateLandingPage, ExamChooser, PlacementsLandingPage, RrbLandingPage, SscLandingPage, UpscLandingPage,
} from '@/pages/public/ExamLandingPages';

// Production launch settings: NEET (medical) and banking are open; the five pages below are "coming soon".
beforeEach(() => {
  vi.stubEnv('VITE_OPEN_EXAM_CATEGORIES', 'banking,medical');
  useI18nStore.setState({ lang: 'en' });
});
afterEach(() => {
  vi.unstubAllEnvs();
  useI18nStore.setState({ lang: 'en' });
});

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/ssc" element={<SscLandingPage />} />
        <Route path="/rrb" element={<RrbLandingPage />} />
        <Route path="/upsc" element={<UpscLandingPage />} />
        <Route path="/cat-gate" element={<CatGateLandingPage />} />
        <Route path="/placements" element={<PlacementsLandingPage />} />
        <Route path="/chooser" element={<ExamChooser />} />
      </Routes>
    </MemoryRouter>,
  );

const PAGES = [
  { path: '/ssc', h1: /SSC Tier 1 Mock Tests/, title: /SSC CGL and CHSL/, cta: /Start an SSC mock/, category: 'government', exam: /SSC CGL/ },
  { path: '/rrb', h1: /RRB NTPC Mock Tests/, title: /RRB NTPC/, cta: /Start an RRB mock/, category: 'railway', exam: /RRB NTPC/ },
  { path: '/upsc', h1: /UPSC Prelims Mocks/, title: /UPSC Prelims/, cta: /Start a UPSC mock/, category: 'civil-services', exam: /UPSC/ },
  { path: '/cat-gate', h1: /CAT · GATE Entrance Mocks/, title: /CAT, GATE/, cta: /Start an entrance mock/, category: 'higher-education', exam: /GATE/ },
  { path: '/placements', h1: /Placement Aptitude Tests/, title: /placement aptitude/, cta: /Start a placement mock/, category: 'campus-placement', exam: /Aptitude/ },
] as const;

describe('Exam-family landing pages (SSC, RRB, UPSC, CAT/GATE, placements)', () => {
  it('every page key has a Hindi version', () => {
    const missing = Object.keys(examLandingMessages.en).filter((k) => !(k in examLandingMessages.hi));
    expect(missing).toEqual([]);
  });

  it.each(PAGES)('$path: hero, its own mocks and FAQ; points to banking while the category is closed', async ({ path, h1, title }) => {
    renderAt(path);
    expect(await screen.findByRole('heading', { level: 1, name: h1 })).toBeInTheDocument();
    expect(document.title).toMatch(title);
    expect(screen.getAllByText('Sample').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Photo:/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Watch your score climb' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Ask Mitra your doubts' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'The real exam pattern' })).toBeInTheDocument();
    for (const a of screen.getAllByRole('link', { name: /Practise banking meanwhile/ })) expect(a).toHaveAttribute('href', '/banking');
    expect(screen.getByText('These mocks open soon. Banking mocks are open now.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'FAQs' })).toBeInTheDocument();
  });

  it.each(PAGES)('$path: once its category opens, new visitors go to sign up and then to its mocks', async ({ path, cta, category }) => {
    vi.stubEnv('VITE_OPEN_EXAM_CATEGORIES', `banking,medical,${category}`);
    renderAt(path);
    const links = await screen.findAllByRole('link', { name: cta });
    for (const a of links) expect(a).toHaveAttribute('href', `/signup?next=${encodeURIComponent(`/exams?category=${category}`)}`);
    expect(screen.getByText('New here? Start with the free mini mock.')).toBeInTheDocument();
  });

  it('SSC lists only SSC mocks from the government category', async () => {
    renderAt('/ssc');
    const exams = document.getElementById('exams')!;
    expect(await within(exams).findByRole('link', { name: /SSC CGL/ })).toBeInTheDocument();
    expect(within(exams).getByRole('link', { name: /SSC CHSL/ })).toBeInTheDocument();
    expect(within(exams).getAllByRole('link')).toHaveLength(2);
  });

  it('shows Hindi when the UI language is Hindi', async () => {
    useI18nStore.setState({ lang: 'hi' });
    renderAt('/rrb');
    expect(await screen.findByRole('heading', { level: 1, name: /RRB NTPC मॉक टेस्ट/ })).toBeInTheDocument();
  });

  it('the home chooser links the five pages, marked coming soon', () => {
    renderAt('/chooser');
    for (const to of ['/ssc', '/rrb', '/upsc', '/cat-gate', '/placements']) {
      const link = screen.getAllByRole('link').find((a) => a.getAttribute('href') === to)!;
      expect(link, to).toBeDefined();
      expect(within(link).getByText('Soon')).toBeInTheDocument();
    }
  });
});
