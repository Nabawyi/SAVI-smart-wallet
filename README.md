# SAVI Smart Wallet

SAVI is a smart wallet activation, digital contact card, and recovery platform. This repository contains the frontend, Firebase Auth integration, and Cloudflare Worker. The separate SAVI store is at [mysavi.net](https://mysavi.net).

## Run locally

Use Node.js 20.19 or newer in the 20.x line, or Node.js 22.12 or newer. Phase 1 was verified on Node.js 24.

```sh
npm ci
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). On Windows, use `npm.cmd` if your PowerShell execution policy blocks `npm.ps1`.

To enable Auth, copy `.env.example` to `.env.local` and use your Firebase web app's public configuration from Project settings. `API_KEY`, `AUTH_DOMAIN`, `PROJECT_ID`, and `APP_ID` are required. Copy `STORAGE_BUCKET` and `MESSAGING_SENDER_ID` if supplied. Restart Vite after editing the file. See the [Phase 2 setup and verification guide](docs/phase-2-feasibility.md).

Keep the Firebase web app's original `AUTH_DOMAIN` and leave `VITE_FIREBASE_AUTH_EMULATOR` unset to receive real emails. Verification and password reset use Firebase's default action handler. After verifying, return to SAVI and choose **I’ve verified my email**.

## Application and preview routes

| Route | Purpose |
| --- | --- |
| `/` | Product introduction, activation instructions, wallet modes, and FAQ |
| `/c/demo-welcome` | Unactivated wallet welcome |
| `/activate/demo-welcome` | Activation layout and navigation to sign-in |
| `/login`, `/register`, `/forgot-password` | Firebase Auth forms when configured |
| `/verify-email`, `/auth/action` | Email verification and password reset action handling |
| `/c/:publicId`, `/activate/:publicId` | Permanent public wallet page and verified-account activation for generated cards |
| `/dashboard` | Verified account overview with wallet totals and profile readiness |
| `/dashboard/wallets`, `/dashboard/wallets/:publicId` | Owned-wallet list, details, mode controls, and permanent QR preview |
| `/dashboard/profile`, `/dashboard/recovery`, `/dashboard/preview` | Shared profile editors and private previews |
| `/dashboard/settings` | Private identity, sign-in methods, language, and password reset |
| `/c/demo-personal` | Fictional personal card with a link to recovery |
| `/c/demo-personal?view=recovery` | Recovery view reached from Personal Mode |
| `/c/demo-lost` | Lost Mode with inactive recovery actions |
| `/c/demo-disabled`, `/c/unknown` | Disabled and unknown card states |
| `/support`, `/privacy`, `/terms` | Support and legal approval notices |

English and Arabic use the same routes. The browser preference determines the language on first visit. The language switcher saves the selection on the device and updates the document direction.

## Checks

```sh
npm run typecheck
npx playwright install chromium
npm test
npm run build
```

Playwright can use an installed Chromium-based browser if `SAVI_BROWSER_PATH` points to its executable. Tests cover navigation, the demo activation handoff, localization, and overflow at 320 px. The production frontend build is written to `dist/`.

After building, run `npm run dev:worker` for the combined Worker and static assets. Check `http://127.0.0.1:8787/api/health`. To run the Auth and Firestore integration suite with Firebase CLI and Java installed, use `firebase emulators:exec --only auth,firestore --project demo-savi "npm run test:emulator"`.

Vite forwards same-origin `/api` requests to the local Worker on port 8787. Use the [API guide](docs/phase-3-api.md) for environment setup, route contracts, and administrator bootstrap. See [backend security](docs/phase-3-security.md) for the rate-limit design and deployment checks.

## Administrator Control Center

Open `/admin` with a verified Firebase account and the approved administrator record. The [Phase 4 guide](docs/phase-4-admin.md) covers wallet generation and lookup, QR previews and exports, activation PINs, and availability changes. Use a local or approved development project for test cards.

## Wallet activation

Open a generated card's URL and follow the activation prompt. Sign in or register, verify the account's email, and enter the wallet's one-time PIN. My Wallets shows the linked wallets. Follow the [Phase 5 guide](docs/phase-5-activation.md) for the local workflow, emulator tests, and remote deployment approval gate.

## Customer dashboard

Open `/dashboard` with a verified Firebase account. Activate a wallet to unlock the editors. One account shares its saved personal and recovery sections across all of its wallets. Dashboard previews remain private. On the development site, the owner can publish or hide the chosen section for each wallet at its permanent QR address. [Customer dashboard guide](docs/phase-6-customer-dashboard.md)

## Public card modes

An enabled activated wallet displays the section the owner selected and published. The same QR URL works in either mode. Lost Mode can offer manual contact and a voluntary location draft for WhatsApp. The location draft stays on the visitor's page until they choose to open WhatsApp. Use synthetic fixtures for local validation. [Phase 7 public modes guide](docs/phase-7-public-modes.md)

## Files and configuration

- `src/` contains the React routes, shared layouts, translation dictionaries, and design tokens. The optimized assets in `src/assets/` are derived from the supplied originals in `brand-assets/`.
- Manrope and IBM Plex Sans Arabic are bundled locally. The font license files ship in `dist/licenses/`. [Manrope license](https://fontsource.org/fonts/manrope/about), [IBM Plex Sans Arabic license](https://fontsource.org/fonts/ibm-plex-sans-arabic/about)
- `wrangler.jsonc` serves `dist/` and routes `/api` and `/api/*` to the Worker first. Phase 3 exposes `GET /api/health`, `GET /api/me`, and `GET /api/admin/health`. [Cloudflare Static Assets configuration](https://developers.cloudflare.com/workers/static-assets/binding/)
- `.dev.vars.example` contains placeholders for the application Worker. The isolated probe has a separate example under `worker/probe/`. `firestore.rules` denies direct client access.

Read [PROJECT_SPEC.md](PROJECT_SPEC.md) for the approved brief and [PROGRESS.md](PROGRESS.md) for phase status.

## Phase 8 local validation

Run the normal TypeScript, build, browser and emulator suites. For the built-policy checks, build both asset sets, run Wrangler deploy with --dry-run --config wrangler.savi-dev.jsonc --outdir .wrangler/phase8-dry, and run node scripts/phase8-workerd-check.mjs with local browser executables installed. Run node scripts/phase8-restore-check.mjs with the Firestore emulator listening on loopback port 8187. Both drills are local. See the [security audit](docs/phase-8-security-audit.md), [capacity plan](docs/phase-8-performance.md), [backup procedure](docs/backup-and-recovery.md), [founder runbook](docs/operations-runbook.md) and [release checklist](docs/production-readiness-checklist.md).
