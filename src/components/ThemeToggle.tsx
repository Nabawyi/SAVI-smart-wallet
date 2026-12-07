import { Moon, Sun } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

export function ThemeToggle() {
  const { t } = useTranslation();
  const [light, setLight] = useState(() => document.documentElement.dataset.theme === 'light');
  const label = t(light ? 'theme.useDark' : 'theme.useLight');
  const Icon = light ? Moon : Sun;

  function toggle() {
    const next = light ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', light ? '#0b0b0b' : '#f7f7f7');
    setLight(!light);
    try { localStorage.setItem('savi-theme', next); } catch { /* The current theme still applies. */ }
  }

  return <button type="button" className="button button-outline theme-toggle" aria-label={label} title={label} onClick={toggle}>
    <Icon size={19} aria-hidden="true" />
  </button>;
}
