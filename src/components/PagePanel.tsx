import type { LucideIcon } from 'lucide-react';
import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

export function usePageTitle(title?: string) {
  const { t } = useTranslation();
  const siteTitle = t('common.siteTitle');
  const description = t('common.description');

  useEffect(() => {
    document.title = title ? `${title} | ${siteTitle}` : siteTitle;
    document.querySelector('meta[name="description"]')?.setAttribute('content', description);
  }, [title, siteTitle, description]);
}

type PagePanelProps = {
  title: string;
  description?: string;
  label?: string;
  icon?: LucideIcon;
  children?: ReactNode;
};

export function PagePanel({ title, description, label, icon: Icon, children }: PagePanelProps) {
  usePageTitle(title);

  return (
    <div className="shell panel-shell">
      <section className="page-panel" aria-labelledby="panel-title">
        {Icon && <span className="icon-tile"><Icon size={25} aria-hidden="true" /></span>}
        {label && <p className="eyebrow panel-label">{label}</p>}
        <h1 id="panel-title">{title}</h1>
        {description && <p className="panel-description">{description}</p>}
        {children && <div className="panel-content">{children}</div>}
      </section>
    </div>
  );
}
