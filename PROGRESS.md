# SAVI progress

## Phase 1 · Project foundation

Completed locally on 2026-11-28. The approved MVP brief is preserved verbatim in `PROJECT_SPEC.md`. The local Git repository was initialized on `main`.

### Implemented

- React, Vite, TypeScript, Tailwind CSS, React Router, Lucide, and i18next with a locked dependency set.
- Shared SAVI styles, navigation, language switcher, and page layouts. English and Arabic use browser language detection, saved preferences, and direction-aware styling.
- Homepage with the supplied logo and gift-set photo, activation instructions, mode previews, FAQ, and links to support, legal notices, and the official store. `brand-assets/` preserves the two original files and `src/assets/` contains resized web copies.
- Public layouts for sign-in, registration, password reset, activation, unactivated wallets, Personal Mode, recovery, Lost Mode, disabled or invalid cards, and missing pages. Demo contact and account actions are inactive. Legal pages display approval notices.
- Local environment examples, Cloudflare Static Assets configuration, a JSON 404 Worker scaffold, and deny-by-default Firestore configuration.

### Verified

- The Vite server returned HTTP 200 for the homepage and direct navigation to `/c/demo-lost`.
- TypeScript checks and the Vite production build passed. The compiled frontend is in `dist/`.
- All seven Playwright checks passed in Chromium through Brave, including the public layouts at 320 px in English and Arabic, activation preview navigation, and personal field omission from recovery views.
- Visually reviewed the desktop homepage and 320 px English and Arabic layouts. `npm audit` reported zero known vulnerabilities.

### Remaining scope

Phase 2 awaits approval. Firebase integration, Cloudflare free-tier feasibility, live authentication, real PIN activation, and deployment are scheduled for later phases. The Privacy Policy and Terms of Service await approved copy. Browser verification covered Chromium on Windows.
