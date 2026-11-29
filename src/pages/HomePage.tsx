import { CreditCard, KeyRound, Plus, ScanLine, ShieldCheck, UserRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import photoLarge from '../assets/savi-gift-set-1280.jpg';
import photoSmall from '../assets/savi-gift-set-640.jpg';
import { usePageTitle } from '../components/PagePanel';
import { demoCards } from '../config/site';

const activationSteps = [
  { icon: ScanLine, title: 'home.scanTitle', description: 'home.scanDescription' },
  { icon: UserRound, title: 'home.accountTitle', description: 'home.accountDescription' },
  { icon: KeyRound, title: 'home.pinTitle', description: 'home.pinDescription' },
] as const;

const modes = [
  { icon: CreditCard, id: demoCards.personal, title: 'home.personalTitle', description: 'home.personalDescription', preview: 'home.personalPreview' },
  { icon: ShieldCheck, id: demoCards.lost, title: 'home.lostTitle', description: 'home.lostDescription', preview: 'home.lostPreview' },
] as const;

const questions = [
  ['home.faqPhoneQuestion', 'home.faqPhoneAnswer'],
  ['home.faqQrQuestion', 'home.faqQrAnswer'],
  ['home.faqFinderQuestion', 'home.faqFinderAnswer'],
  ['home.faqPinQuestion', 'home.faqPinAnswer'],
] as const;

export function HomePage() {
  const { t } = useTranslation();
  usePageTitle();

  return (
    <>
      <section className="shell hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <p className="eyebrow hero-label">{t('home.heroLabel')}</p>
          <h1 id="hero-title">
            <span>{t('home.heroLineOne')}</span>{' '}
            <span>{t('home.heroLineTwo')}</span>
          </h1>
          <p className="hero-description">{t('home.heroDescription')}</p>
          <div className="hero-actions">
            <Link to="#activation" className="button button-primary"><ScanLine size={18} aria-hidden="true" />{t('home.activate')}</Link>
            <Link to="#wallet-modes" className="button button-outline">{t('home.explore')}</Link>
          </div>
        </div>
        <figure className="hero-figure">
          <img
            src={photoLarge}
            srcSet={`${photoSmall} 640w, ${photoLarge} 1280w`}
            sizes="(min-width: 1280px) 650px, (min-width: 900px) 51vw, calc(100vw - 40px)"
            alt={t('home.photoAlt')}
            width="1280"
            height="960"
            fetchPriority="high"
          />
          <figcaption className="eyebrow">{t('home.photoCaption')}</figcaption>
        </figure>
      </section>

      <section id="activation" className="section-rule" aria-labelledby="activation-title">
        <div className="shell section-space">
          <div className="section-heading with-aside">
            <div>
              <p className="eyebrow section-kicker">{t('home.activationNav')}</p>
              <h2 id="activation-title">{t('home.activationTitle')}</h2>
            </div>
            <p>{t('home.activationDescription')}</p>
          </div>
          <ol className="step-grid">
            {activationSteps.map(({ icon: Icon, title, description }) => (
              <li key={title} className="step">
                <span className="icon-tile"><Icon size={22} aria-hidden="true" /></span>
                <h3>{t(title)}</h3>
                <p>{t(description)}</p>
              </li>
            ))}
          </ol>
          <Link className="text-link section-link" to={`/c/${demoCards.welcome}`}>{t('home.activationPreview')}</Link>
        </div>
      </section>

      <section id="wallet-modes" className="section-rule modes-section" aria-labelledby="modes-title">
        <div className="shell section-space">
          <div className="section-heading">
            <h2 id="modes-title">{t('home.modesTitle')}</h2>
            <p>{t('home.modesDescription')}</p>
          </div>
          <div className="mode-grid">
            {modes.map(({ icon: Icon, id, title, description, preview }) => (
              <article key={id} className="mode-card">
                <span className="icon-tile"><Icon size={24} aria-hidden="true" /></span>
                <h3>{t(title)}</h3>
                <p>{t(description)}</p>
                <Link className="text-link" to={`/c/${id}`}>{t(preview)}</Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="faq" className="shell section-space faq-section" aria-labelledby="faq-title">
        <div className="section-heading"><h2 id="faq-title">{t('home.faqTitle')}</h2></div>
        <div className="faq-rows">
          {questions.map(([question, answer]) => (
            <details key={question}>
              <summary><span>{t(question)}</span><Plus size={19} aria-hidden="true" /></summary>
              <p>{t(answer)}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="section-rule help-band" aria-labelledby="help-title">
        <div className="shell help-inner">
          <h2 id="help-title">{t('home.helpTitle')}</h2>
          <Link to="/support" className="button button-outline">{t('common.support')}</Link>
        </div>
      </section>
    </>
  );
}
