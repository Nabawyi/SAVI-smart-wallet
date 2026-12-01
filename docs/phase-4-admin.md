# Phase 4 SAVI Control Center

The Control Center uses the verified Firebase session and the existing Firestore administrator record. All administrator endpoints check the current record. Firebase Spark and Workers Free remain the approved development services.

## Preparing cards

1. Open **Generate Cards** from `/admin`. Choose a quantity from 1 to 100 and optionally enter a batch label. Develop with test labels and test cards.
2. Wait for the confirmed count. A batch sends sequential chunks of up to five wallets. The Worker creates each chunk and its receipt in one create-only Firestore commit. Retry unconfirmed chunks with the original request identifiers. A committed receipt returns the wallet IDs from the original write, including after a lost response. The browser retains the current plan for the signed-in account in the current tab across reloads.
3. Use **Preview QR** to inspect the image and encoded address. **View Public Page** opens the actual card. A card always keeps its original public identifier. The preview has no separate serial number.
4. Export a single high-resolution PNG, vector SVG, or vector PDF. For a batch, export a ZIP containing PNGs, a ZIP containing SVGs, or a multi-page PDF. Test export filenames and PDF pages identify their environment. Each black-on-white QR contains only the card URL, uses medium error correction, and has a four-module quiet zone.
5. In **All Wallets**, paste the full card URL or its identifier to find the wallet being packed. Select a filter for batch ID, lifecycle, operating mode, availability, or PIN issuance. Results are ordered newest first, with document name as the tie-breaker for pagination. A single filter applies per search. Open the wallet details to copy its full identifier or link.
6. Issue the PIN for that order. Copy it while the modal is open. Choose Arabic or English for the activation message and optionally enter an international WhatsApp number. **Prepare WhatsApp message** opens a draft. Sending is a separate manual action in WhatsApp.

## Environments and exports

The approved development export origin is `https://savi-dev.savi-smart-platform.workers.dev`. Local testing defaults to the active loopback origin. `VITE_QR_LOCAL_BASE_URL` can set another loopback origin. `VITE_QR_ENVIRONMENT` can select the deployment mode, and `VITE_QR_DEVELOPMENT_BASE_URL` is restricted to the approved development origin. Do not print these test links as commercial cards.

The future production origin is `https://id.mysavi.net`. Enable `VITE_QR_PRODUCTION_VERIFIED=true` only after the founder verifies that the official origin serves the approved production deployment. The app only permits production exports while running at that exact origin with that explicit setting. The public identifier and production URL must remain permanent after physical issuance. QR files are generated in the browser using `qrcode`, jsPDF, and JSZip.

## PINs and availability

Only an enabled, unactivated, unowned wallet may receive a PIN. The Worker generates eight unbiased decimal digits, including leading zeros, and stores a wallet-bound HMAC-SHA-256 verifier. Plaintext appears in one successful response with `Cache-Control: no-store`. The modal clears plaintext on close or navigation, and the admin view unmounts when the authenticated account changes. WhatsApp receives it only through the administrator’s explicit draft action. The phone number is held only in the modal.

If a PIN response fails, the UI reloads the authoritative wallet record. It does not retry issuance. If the state is Issued and the PIN was lost, confirm regeneration. Each regeneration checks the current PIN version in the transaction, invalidates the old verifier, and returns a different PIN. Three regenerations per wallet are allowed per 15-minute window. Regeneration preserves activation-abuse counters. A concurrent action using a stale version receives HTTP 409. The Phase 5 activation transaction sets Consumed and blocks further PIN issuance and regeneration for the wallet.

Availability changes require confirmation and update the existing record transactionally. Disabling a wallet blocks PIN issuance, PIN regeneration, and access to public personal or recovery data. The public endpoint returns only a card state. Re-enabling restores availability and preserves ownership, the activation lifecycle, operating mode, and the QR link.

With Phase 5, opening or refreshing the Control Center shows a completed activation in wallet details, filters, and aggregate counts. The wallet keeps its QR identifier and displays the activation timestamp and consumed PIN state. Eligibility checks block new PIN issuance and regeneration after activation. If the administrator disables an activated wallet, the owner can still see that wallet's disabled state in My Wallets.

## Dashboard and database

The dashboard counts all wallets, activated and unactivated lifecycles, Lost Mode, disabled availability, and current issued PINs. The last three dimensions can overlap with either lifecycle. Statistics use six Firestore count aggregations. The recent list reads up to five wallets, and the regular list reads no more than 26 documents including pagination lookahead.

With cached credentials and no transaction conflicts, the Worker makes seven Firestore requests for statistics, including its administrator check. It makes three requests for a fresh generation chunk and two for receipt replay. Initial PIN issuance and regeneration use five and six Firestore requests respectively. An uncached signing certificate and OAuth token add upstream requests. Transaction conflicts can add attempts, capped at three. These are request budgets from the code paths. CPU and wall time require Cloudflare measurements.

`wallets/{publicId}` adds the optional batch label and the PIN state and version used for safe display and updates. `walletGenerations/{requestId}` records chunk ownership and its permanent wallet IDs. `activationSecrets/{publicId}` stores the verifier. A separate `rateLimits/pin-regeneration:{publicId}` document tracks regenerations. Existing wallets without Phase 4 PIN metadata display as Not issued. The explicit Not issued filter selects rows with that metadata present. The browser remains denied access to all managed collections by Firestore rules.

## Deployment and security

The [API contracts](phase-3-api.md) cover request shapes and error codes. All five composite indexes are ready in the approved development database, and direct bounded remote queries passed. See the [Phase 4 remote validation report](phase-4-remote-validation.md) for the results.

`npm run build:remote-dev` prepares assets for `wrangler.savi-dev.jsonc`. The founder approved Phase 4 for the development Worker and it has been deployed. The [Phase 4 remote report](phase-4-remote-validation.md) includes public and authenticated timings.

Full application CSP enforcement and Firebase token revocation and disabled-account validation are mandatory before production. See the [Phase 5 activation guide](phase-5-activation.md) for local customer activation and ownership assignment.

## Local validation results

- TypeScript, production build, isolated development build, and the Wrangler dry run passed. Wrangler bundled 34 asset files and an 82.20 KiB Worker, 21.62 KiB compressed. The bundle scan found no local secret material or private test runners.
- All 22 public browser and Worker checks passed. All 7 Firebase emulator checks passed against the disposable `demo-savi` project.
- The emulator suite exercised anonymous, unverified, ordinary, and authorized requests for each new admin route. It generated 100 unique wallets, verified replay and pagination, and checked statistics, availability, private-field omission, PIN regeneration limits, and data integrity under concurrent requests. The browser test used an emulator-only token adapter. The existing Worker suite separately exercised signature verification.
- Chromium decoded the preview and high-resolution PNG back to the expected wallet URL. It validated SVG, PDF, and both ZIP formats, including batch ZIP entry counts. It covered public navigation, a 320 px English and Arabic layout, and a WhatsApp draft with its network request intercepted. Local tests created no live wallets and sent no WhatsApp messages.
