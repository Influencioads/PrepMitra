import { Link, Outlet } from 'react-router-dom';
import { ButtonLink, Logo } from '@/components/ui';
import { ScrollToTop } from '@/components/layout/ScrollToTop';
import { UserMenu } from '@/components/layout/UserMenu';
import { PageTransition } from '@/components/motion';
import { useAuthStore } from '@/store';
import { useT } from '@/i18n';
import { LanguageSwitcher } from '@/i18n/LanguageSwitcher';
import { layoutMessages } from '@/i18n/messages/layout';

/** Height of the landing header; the full-screen hero subtracts it. */
export const LANDING_HEADER_H = '4rem';

/**
 * Lean shell for the exam landing pages (/ssc, /rrb, /upsc, /cat-gate, /placements): a slim header with only the
 * logo, language and the sign-in actions, and a one-line footer — no site menu, so the page reads as one pitch.
 */
export function LandingLayout() {
  const t = useT(layoutMessages);
  const user = useAuthStore((s) => s.session?.user);
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <ScrollToTop />
      <header className="sticky top-0 z-30 border-b border-line/80 bg-background/90 backdrop-blur-md" style={{ height: LANDING_HEADER_H }}>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:shadow">
          {t('skipToContent')}
        </a>
        <div className="flex h-full items-center justify-between gap-3 px-4 sm:px-8 lg:px-12">
          <Logo />
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            {user ? (
              <>
                <ButtonLink to={user.role === 'admin' ? '/admin/dashboard' : '/dashboard'} variant="secondary" size="sm" className="hidden sm:inline-flex">
                  {user.role === 'admin' ? t('adminConsole') : t('goToDashboard')}
                </ButtonLink>
                <UserMenu />
              </>
            ) : (
              <>
                <ButtonLink to="/login" variant="ghost" size="sm" className="hidden sm:inline-flex">{t('logIn')}</ButtonLink>
                <ButtonLink to="/signup" size="sm" className="shadow-[0_3px_0_#8A2E07] transition-transform hover:-translate-y-0.5">{t('startFreeMock')}</ButtonLink>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="main" className="flex-1">
        <PageTransition><Outlet /></PageTransition>
      </main>

      <footer className="border-t-2 border-ink bg-chalkboard text-chalk-text">
        <div className="flex flex-col gap-4 px-4 py-6 text-sm sm:px-8 md:flex-row md:items-center md:justify-between lg:px-12">
          <p className="text-chalk-text/70">{t('copyright', { year: new Date().getFullYear() })}</p>
          <nav aria-label={t('footerCompany')} className="flex flex-wrap gap-x-5 gap-y-2">
            <Link to="/privacy" className="text-chalk-text/80 underline-offset-4 hover:text-white hover:underline">{t('privacy')}</Link>
            <Link to="/terms" className="text-chalk-text/80 underline-offset-4 hover:text-white hover:underline">{t('terms')}</Link>
            <Link to="/refund-policy" className="text-chalk-text/80 underline-offset-4 hover:text-white hover:underline">{t('refund')}</Link>
            <Link to="/contact" className="text-chalk-text/80 underline-offset-4 hover:text-white hover:underline">{t('contact')}</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
