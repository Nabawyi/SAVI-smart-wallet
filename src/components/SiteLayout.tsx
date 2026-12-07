import { ChevronDown, Globe2, Settings } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Outlet, ScrollRestoration, useLocation } from 'react-router';
import logo from '../assets/savi-logo.png';
import { useAuth } from '../auth/AuthContext';
import { officialStoreUrl } from '../config/site';
import { ThemeToggle } from './ThemeToggle';

function BrandLink() {
  const { t } = useTranslation();

  return (
    <Link to="/" className="brand" aria-label={t('common.home')}>
      <img src={logo} alt="SAVI" width="480" height="75" />
    </Link>
  );
}

export function LanguageSwitcher({ label }: { label?: string }) {
  const { i18n, t } = useTranslation();

  return (
    <div className="language-switcher">
      <Globe2 size={16} aria-hidden="true" />
      <select
        aria-label={label ?? t('common.language')}
        value={i18n.resolvedLanguage ?? 'en'}
        onChange={(event) => void i18n.changeLanguage(event.currentTarget.value)}
      >
        <option value="en" lang="en">English</option>
        <option value="ar" lang="ar">العربية</option>
      </select>
      <ChevronDown size={13} aria-hidden="true" />
    </div>
  );
}

export function SiteHeader() {
  const { t } = useTranslation();
  const { user } = useAuth();

  return (
    <header className="site-header">
      <div className="shell header-row">
        <BrandLink />
        <nav className="header-nav" aria-label={t('common.mainNav')}>
          <Link to="/#activation">{t('home.activationNav')}</Link>
          <Link to="/#wallet-modes">{t('home.modesNav')}</Link>
          <Link to="/#faq">{t('home.faqNav')}</Link>
        </nav>
        <div className="header-actions">
          <LanguageSwitcher />
          <ThemeToggle />
          <Link to={user ? '/dashboard' : '/login'} className="button button-outline header-sign-in">{t(user ? 'auth.accountLink' : 'common.signIn')}</Link>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  const { t } = useTranslation();

  return (
    <footer className="site-footer">
      <div className="shell footer-row">
        <BrandLink />
        <nav className="footer-nav" aria-label={t('common.footerNav')}>
          <Link to="/support">{t('common.support')}</Link>
          <Link to="/privacy">{t('common.privacy')}</Link>
          <Link to="/terms">{t('common.terms')}</Link>
          <a href={officialStoreUrl}>{t('common.store')}</a>
        </nav>
      </div>
    </footer>
  );
}

export function SiteLayout() {
  const { t } = useTranslation();
  const { pathname, hash } = useLocation();
  const adminRoute = /^\/admin(?:\/|$)/.test(pathname);
  const finderRoute = pathname.startsWith('/c/');
  const customerRoute = /^\/dashboard(?:\/|$)/.test(pathname);
  const previousPath = useRef(pathname);
  const content = useRef<HTMLElement>(null);

  useEffect(() => {
    if (previousPath.current !== pathname && !hash) {
      content.current?.focus({ preventScroll: true });
    }
    previousPath.current = pathname;
  }, [pathname, hash]);

  return (
    <div className={`site${finderRoute ? ' finder-site' : customerRoute ? ' customer-site' : ''}`}>
      <a href="#main-content" className="skip-link">{t('common.skip')}</a>
      {customerRoute ? <header className="workspace-header"><div className="shell header-row">
        <Link to="/dashboard/profile" className="brand" aria-label={t('ux.profile')}><img src={logo} alt="SAVI" width="480" height="75" /></Link>
        <div className="header-actions"><LanguageSwitcher />
          <ThemeToggle />
          <Link className="button button-outline customer-settings-button" to="/dashboard/settings" aria-label={t('ux.settings')}>
            <Settings size={20} aria-hidden="true" />
          </Link>
        </div>
      </div></header> : finderRoute ? <div className="shell finder-language"><LanguageSwitcher /><ThemeToggle /></div> : !adminRoute && <SiteHeader />}
      <main id="main-content" ref={content} tabIndex={-1}>
        <Outlet />
      </main>
      {!finderRoute && !adminRoute && !customerRoute && <SiteFooter />}
      <ScrollRestoration />
    </div>
  );
}
