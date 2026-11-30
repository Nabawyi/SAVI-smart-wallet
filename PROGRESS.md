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

The Privacy Policy and Terms of Service await approved copy. Browser verification covered Chromium on Windows.

## Phase 2 · Firebase Auth and technical feasibility

Implemented and verified locally on 2026-11-29. Live Firebase integration checks and remote Cloudflare CPU measurement remain open.

- Connected the bilingual account forms to Firebase Auth with email/password registration and sign-in, Google popup integration, verification and resend, password reset, sign-out, persisted sessions, and verified-email route guards. Missing web configuration leaves account actions disabled. The activation demo retains its internal destination and keeps PIN entry inactive.
- Added Firestore data models, preserved the deny-all rules and empty index configuration, and configured the Auth and Firestore emulators. The future administrator model is a restricted `admins/{uid}` record.
- Added Worker health and an isolated, loopback-only development probe. The probe verifies Firebase claims, requests scoped Google OAuth credentials, and checks Firestore REST write, read, transaction, and cleanup using a disposable document. The main app Worker has no probe route.
- Verified the Phase 1 baseline build before editing. TypeScript and the Phase 2 production build passed. All 11 public and Worker checks passed in Playwright, including the 320 px English and Arabic layouts, signed-out redirect, signed token verification, and a mocked OAuth exchange. The three Firebase Emulator Suite tests passed, covering email account flows, Firestore rules rejection, and the transactional REST probe with verified cleanup. The dependency audit found zero known vulnerabilities.
- Manually checked local Wrangler routing. Health returned JSON 200, unknown API paths returned JSON 404, a card route served the SPA, and the unconfigured isolated probe returned JSON 503.
- Founder setup remains pending. Configure the Firebase test project and local credentials using the [Phase 2 guide](docs/phase-2-feasibility.md). Live Google sign-in, email delivery, Google-signed tokens, OAuth, and Firestore IAM and REST behavior remain unverified. Cloudflare Free CPU must be measured after approval for an isolated remote probe.

Stopped at the Phase 2 boundary.

### Local email verification repair

The Firebase project's live authorized-domain configuration included `localhost` and omitted `127.0.0.1`. Registration, resend, and reset had attached a continue URL using the active `127.0.0.1:5173` origin. Firebase requires the continue URL's host to be authorized. The registration catch had hidden the Firebase error. The local Firebase auth domain matched the project and the emulator flag was off.

Verification and reset now use Firebase's default email action handler. Registration surfaces a failed send, the verification page enforces a 60-second cooldown after a successful send, and clicking the verification check reloads the Firebase user and forces a fresh ID token. The emulator UI identifies local links, and live mailbox delivery still requires an account owner to open a newly requested email.

TypeScript and the production build passed. Eleven browser and Worker checks and four emulator checks passed. The emulator suite verified the outgoing email requests omit the continue URL, the resend cooldown survives navigation, the verification check updates the session, and a rejected request never displays a success message.

## Phase 3 · Secure API and authorization

Implementation and local verification are complete. The app Worker serves public health, authenticated identity, and administrator health. It verifies Firebase ID tokens against cached Google signing certificates and checks the restricted administrator record. The bilingual administrator access screen uses the server result. The backend includes the scoped Firestore REST client, OAuth caching, bounded transactions, validation, PIN verifiers, and persistent wallet and account rate-limit utilities.

- The baseline build and type checks passed. The first emulator run had one authentication network failure during startup. After adding an emulator readiness check, the Phase 1 and 2 regressions passed alongside the Phase 3 tests.
- Final type checks, production build, all 20 browser and Worker checks, and all 5 emulator tests passed. Auth tests used signed fixtures or mocked API responses as appropriate. Emulator Firestore tests confirmed denied client reads and writes, transactional REST behavior, and persistent counters across client instances.
- Local Wrangler served JSON 200 for public health, JSON 401 for protected routes without a token, and JSON 404 for unknown API navigation. The Vite proxy returned health successfully. The built sign-in page reported no CSP violations after permitting the WOFF2 data URI generated by Vite. Full CSP enforcement awaits live popup and email tests.
- The application Worker lacks local service-account credentials. Firebase-signed end-to-end requests, live OAuth and Firestore IAM, live email and Google sign-in, and remote Cloudflare CPU measurements remain unverified. No administrator was bootstrapped. See the [API guide](docs/phase-3-api.md) and [backend security notes](docs/phase-3-security.md).

Stopped at the Phase 3 boundary for founder review.

### Phase 3 live administrator check

Resolved two independent causes of HTTP 503. Wrangler loaded the repository-root `.dev.vars`, where the quoted Firebase project, service-account email, and private key assignments had trailing commas. The running Worker logged `firebase_project_config / INVALID_CONFIG`. The three commas were removed and the underlying credential values were preserved.

Local workerd also reproduced a `TypeError` for the unsupported `redirect: "error"` option. Certificate, OAuth, and Firestore requests now use manual mode and reject redirects. Failure logs carry only the operation and sanitized codes. Live local workerd checks returned HTTP 200 for Google certificates, service-account OAuth, and the Firestore administrator read. The read confirmed one correctly shaped administrator document. The signed-in administrator page at `127.0.0.1:8787` verified access successfully. The Auth Emulator was disabled for the live check. The signed-out endpoint returned HTTP 401.

TypeScript, the production build, all 21 browser and Worker checks, and all 5 Firebase emulator tests passed. The live debugging work stayed within Phase 3.
