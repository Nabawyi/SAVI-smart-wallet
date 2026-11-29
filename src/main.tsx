import '@fontsource-variable/manrope/wght.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-500.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-600.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-700.css';
import './styles/app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import i18n, { localizationReady } from './locales/i18n';
import { router } from './routes/router';

function setDocumentLanguage() {
  document.documentElement.lang = i18n.resolvedLanguage ?? 'en';
  document.documentElement.dir = i18n.dir();
}

await localizationReady;
setDocumentLanguage();
i18n.on('languageChanged', setDocumentLanguage);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
