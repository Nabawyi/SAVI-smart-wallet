# SAVI progress

## Simplified activation fulfillment - December 12, 2026

Imported orders reuse the issued credential or atomically issue a first PIN when no current verifier exists. Legacy replacements require an explicit choice. The primary action opens one official Arabic WhatsApp draft after final assignment, with manual sending confirmation and a retry. Single-wallet drafts omit the wallet ID. Combined drafts pair codes with identifiers from the cards' QR/NFC destinations. Orders expose five operational categories independently of provider status. The live rollback point is 67660d29-8f59-4eb2-8760-3978789046f3. TypeScript, both builds, 33 browser/Worker tests, 30 emulator cases and Worker packaging passed.

## Live Easy Orders release - December 12, 2026

Cloudflare deployed application commit `bbefc9c` to `savi-dev` as version `a2b49b49-6540-43f3-98c9-55ec8be2fea5`. The rollback point is `79b98970-c38d-45bc-a5c5-dd0a1e4eec5b`. The release passed TypeScript, both builds, 33 public/Worker cases, 30 Firebase emulator cases and the deployment dry run. The hosted browser signed in to Settings at 320 and 1440 px, matched the served entry asset to the tested build, confirmed health 200, signed-out settings 401 and webhook POST 503 with credentials absent. Provider connection, real WhatsApp sending and physical NFC remain pending. The supplemental compiled-browser checks passed Brave, Edge and Chrome. Firefox crashed during browser startup and WebKit was not reached in that run.

## Authorized live release preparation - December 12, 2026

The founder explicitly identified `savi-dev` as the existing live application and authorized this release there. Earlier notes calling production blocked on target discovery are superseded. The verified rollback version is `79b98970-c38d-45bc-a5c5-dd0a1e4eec5b` (`4eaee84`); the feature branch contains that history. Read-only live administrator health checks confirmed Firebase is reachable. The four existing encrypted secrets and public-card rate-limit binding were verified. No remote secrets, keys, data, account or infrastructure have been changed.

The remaining settings milestone adds authorized, version-checked persistence for duplicate windows, Arabic/English activation templates and a minimal wallet-product mapping. Settings distinguishes configuration from observed authenticated webhook activity and shows bounded sanitized events, retained last success/failure, missing secret names and the webhook URL. Product mapping applies on import and preserves existing product/variant classifications on updates.

The final assignment opens one combined draft after all required wallets are linked, with a retained retry for blocked popups and no browser-storage persistence. Link only does not share the credential. Imported canceled/refunded orders support explicit physical-recovery release only for unowned, unactivated wallets; old credentials are invalidated before reassignment. Existing public card identity and ownership remain unchanged.

Acceptance exposed an older frontend API allowlist that blocked the new backend routes. That gap is fixed. A disposable browser/emulator journey passed legacy original-PIN preservation, explicit reissue, configured duplicate review, multi-wallet messages, blocked-popup retry, activation, recovered-wallet reassignment to a single-wallet order, and bilingual Settings at 320 px. Public regression tests report 33 passed; final full emulator regression and deployment verification are in progress.

Historical duplicate backfill and advanced batch re-encryption are deferred as authorized. Physical NFC and actual WhatsApp sending remain device/operator acceptance. Easy Orders and delivery-encryption credentials are absent from the live Worker; intake will remain disabled for this rollout. [Connection and rollback guide](docs/easyorders-intake.md).


## Quick wallet selection

The existing assignment panel now browses unactivated wallet pages, excludes disabled, consumed and assigned wallets, filters loaded results by identifier, and suggests a wallet for administrator confirmation. Existing QR scanning, full URL lookup and legacy PIN controls remain available. Imported orders have a separate Link only action.

The bilingual mobile Auth/Firestore browser journey passed with selector interaction added. The production build and TypeScript passed. Product/variant mapping and the complete imported-order popup acceptance scenario remain open.

Cloudflare account discovery returned only `savi-dev` and no Worker custom domains in the connected account. An existing production Worker and domain have not been identified. Production deployment remains blocked on the intended production account or explicitly authorized infrastructure configuration.

## Customer duplicate review

New webhook imports now compare normalized phones, aggregated product/variant quantities, order times and normalized addresses. Matching orders enter Needs Review and assignment is blocked until an administrator approves or dismisses the warning. Related orders link directly from the order details. Decisions retain the administrator identity on the private order record.

The lookup uses bounded daily signature records with transactional updates. Capacity saturation requires review. Existing imports created before this change require a future backfill to participate in the lookup. Address similarity currently covers spacing and punctuation normalization. The initial windows are 30 minutes and 24 hours. Configuration controls and broader interface acceptance remain pending.

TypeScript, production build and 33 existing browser/Worker tests passed. A disposable Auth/Firestore emulator test verified similar-order detection and approval persistence. Initial emulator startup was unavailable and the test was rerun successfully after starting the services.

## Continuation from committed delivery backend

Recovered branch head `2d4b76c`, including the committed combined-delivery endpoint. The Orders page now offers a combined, editable activation draft after all required wallets are assigned. It lists wallet identifiers with their respective PINs and provides one WhatsApp action and message copy. The draft is cleared on page exit or order version changes. English and Arabic copy is included.

Customer duplicate review, integration settings, controlled re-encryption, available-wallet selection improvements, and complete end-to-end acceptance remain pending. The production target remains unverified. The local `reset.txt` is the user's continuation note and is excluded from implementation commits.

## Phase 2 work in progress · December 11, 2026

Local changes add optional AES-GCM activation delivery storage with an independent Worker key. Issuance writes ciphertext in the same transaction as its verifier. The administrator delivery endpoint checks order eligibility, wallet ownership, credential version and the current verifier before disclosure. TypeScript passed. Imported orders can now link an existing wallet with an encrypted issued PIN, preserve its credential, record an assignment audit, and prepare a single-wallet WhatsApp draft. TypeScript, the build and 32 browser/Worker cases passed. The full emulator run recorded 27 passing cases and a concurrent webhook receipt conflict. Receipt recovery was fixed and both focused intake and assignment cases passed afterward. Legacy PIN entry and confirmed reissue are now connected to assignment, with transactional attempt limits and credential audit actions. The encryption secret accepts an active-key ring retaining legacy keys. TypeScript, the build, 33 browser/Worker tests and two focused emulator cases passed after these changes. Duplicate review, controlled bulk re-encryption, combined messages, settings and full workflow acceptance remain incomplete. Production deployment remains pending.

## EasyOrders webhook intake · December 10, 2026

The local Worker imports store-scoped orders into the existing Orders dashboard. Concurrent retries share a deterministic order key and transaction receipt. Status notifications retrieve the authoritative store order, and older revisions cannot overwrite newer ones. Imported orders are read-only in this phase. Assignment, duplicate review, combined WhatsApp delivery and physical NFC acceptance remain open. [Operator guide](docs/easyorders-intake.md)

TypeScript, the frontend production build, the Worker dry run, 31 browser and Worker tests, and 27 Auth/Firestore emulator cases passed. A focused rerun also exercised status reconciliation with a simulated provider response. Cloudflare reports that the configured production Worker does not exist in the connected account. Production registration, migration, deployment and live smoke tests are pending. The source rollback point is `ed8e65d`.

## Shared wallet modes and theme · December 7, 2026

Profile and Recovery share a Current Mode card and confirmation dialog. Switching keeps the same QR address, saved data, and publication status. The Worker applies the shared contact visibility settings before returning the Lost Mode card. Already-published legacy Lost Mode cards keep their recovery contacts until the owner switches modes. The recovery contact route now opens the shared contact editor. The optional recovery message and the approved profile emblem remain available.

Dark is the default. The header theme toggle stores the preference in each browser and applies it before the app renders. The customer workspace, forms, dialogs, preview, and public cards use the same theme tokens in English and Arabic.

TypeScript, both Vite builds, all 31 browser and Worker cases, all 26 Firebase emulator cases, and the DEV dry run passed. The compiled Worker passed ten API route checks. Enforced CSP and local QR exports passed in Brave, Edge, Chrome, Firefox, and WebKit. The scan found zero configured private values across 161 release files. The repository has no lint script.

Cloudflare version `79b98970-c38d-45bc-a5c5-dd0a1e4eec5b` serves 100% of SAVI DEV traffic from commit `4eaee84`. The preceding version `35508f15-2fbd-423b-afba-1d6a06ddaee6` is the rollback reference. Hosted checks matched the released assets and verified health, CSP, sign-in, access denials, theme persistence, and Arabic RTL. The hosted mode and QR flow used synthetic wallet responses. The emulator suite exercised actual Worker and Firestore persistence. [SAVI DEV](https://savi-dev.savi-smart-platform.workers.dev/)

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

### Phase 3 final live Firestore validation

Completed on 2026-11-30. The founder confirmed that `savi-smart-platform` is the approved Spark development project and contains no production customer data. The separate local workerd runner used the configured service account and verified live create, retrieve, update, query, server timestamps, atomic writes, transaction commit and rollback, duplicate-create rejection, and deletion in `_phase3_validation`.

- A failed transaction preserved both prior values. Two competing transactions committed after one live `ABORTED` and left both counters at 2. A separate forced-rollback check received three live `ABORTED` responses and stopped at the three-attempt limit.
- Both rate-limit counters persisted at 5 across client instances, with the wallet lock enforced. Live anonymous REST and signed-out Chromium reads and writes each returned HTTP 403.
- All seven records belonging to run `phase3-8df61ae4-765a-4561-aab0-b0778f290036` were deleted and verified absent. The runner, invocation, and details are in the [Phase 3 API guide](docs/phase-3-api.md) and [security notes](docs/phase-3-security.md).
- TypeScript, production build, 21 browser and Worker checks, and 5 Firebase emulator checks passed. Open validation remains Cloudflare Free CPU measurement in an approved remote environment. Work stopped within Phase 3.

### Phase 3 remote Cloudflare validation

On 2026-11-30, Cloudflare registered the approved account subdomain and deployed the isolated Worker at [savi-dev.savi-smart-platform.workers.dev](https://savi-dev.savi-smart-platform.workers.dev) on Workers Free. It confirmed four encrypted bindings for the approved Spark development project. The deployment reused the dedicated development service-account key and used a separate random PIN secret. Public health returned HTTP 200 for all 15 requests. The two protected routes returned HTTP 401 for each missing and malformed bearer check. Three direct SPA routes served HTML with HTTP 200. Deployed Chromium checks passed in English and Arabic RTL, including the signed-out administrator redirect.

Cloudflare GraphQL Analytics recorded 17 of 19 anonymous API responses with zero runtime errors. Public health CPU ranged from 0.168 to 0.313 ms, with a 0.230 ms P50. Public health wall time ranged from 0.355 to 0.657 ms, with a 0.586 ms P50. Two separate health requests reported isolate-start CPU of 4.271 ms and 5.333 ms. A certificate-fetch control rejected an invalid signature after one upstream request, using 3.495 ms CPU and 28.377 ms wall time. A signed-out read directly from the remote browser into Firestore returned HTTP 403.

The founder confirmed that the deployed Firebase Authorized Domain, email and password sign-in, Google Sign-In, administrator access, and normal-user administrator denial all passed. The administrator success screen requires an HTTP 200 response from the deployed Worker after it verifies the token and reads the administrator document through Firestore with a service-account OAuth token. The founder subsequently confirmed Phase 3 validation and approved Phase 4. Authenticated timings for the original Phase 3 version are unavailable. The final Phase 4 run below closes the timing gap for `/api/me` and `/api/admin/health` on the current release. Enforcing the full CSP and validating Firebase token revocation remain mandatory before production.

The separate build, Wrangler dry run, secret scan, production build, 21 browser and Worker tests, and 5 emulator tests passed. See the [Phase 3 remote validation guide](docs/phase-3-remote-validation.md).

## Phase 4 · Administrator Control Center

- Added English and Arabic views for overview, generation, wallet list and details, and settings. The Worker authorizes each administrator request, computes Firestore counts, and serves cursor-paginated results and exact wallet lookup.
- Generation writes at most five wallets and a durable replay receipt atomically. The browser can resume a partially confirmed batch of up to 100 cards. It renders and exports QR codes as PNG, SVG, PDF, and ZIP. Development exports use the approved development link, and production exports require verification of the official origin.
- PIN issuance and versioned regeneration store a wallet-bound HMAC verifier, preserve activation-abuse counters, and reveal plaintext only on success. The browser clears the PIN on modal close or navigation and prepares an optional WhatsApp draft. The Worker updates administrative availability separately and exposes only the current public card state.
- Local validation passed TypeScript, both builds, the Wrangler dry run, 22 public browser and Worker tests, and 7 Firebase emulator tests. The emulator covered a 100-wallet batch, duplicate and partial retries, concurrent PIN operations, and restrictive direct-client rules. Browser tests decoded the QR preview and PNG, checked SVG, PDF and ZIP downloads, intercepted the WhatsApp draft, and verified that an uncertain PIN response triggers a status check without a repeat issuance request.
- The founder approved index deployment and remote validation. All five indexes are READY in `savi-smart-platform/(default)`. The existing `savi-dev` Worker serves Phase 4 on Workers Free with its existing encrypted secrets. The previous version is available for rollback.
- Public remote checks passed for health, missing cards, administrator authentication rejection, direct Firestore denial, and anonymous English and Arabic mobile views. An OAuth-cold missing-card invocation succeeded at 11.879 ms CPU. All 15 requests in the repeat batch completed at or below 2.993 ms CPU, with no reported limit failures. The initial remote sign-in timed out before creating any records. See the [remote validation report](docs/phase-4-remote-validation.md).

### Phase 4 founder acceptance

The founder passed all 15 manual checks on the deployed development site. The pass covered the administrator dashboard and statistics, single-wallet generation, QR preview, mobile camera scanning, public-card navigation, PNG, SVG and PDF exports, PIN issuance, WhatsApp activation message, PIN regeneration, disabling and enabling a wallet, a 10-wallet batch, ZIP export, and Arabic and English interfaces.

The founder’s results establish live administrator access and successful protected operations. The five Firestore indexes were reconfirmed READY. Cloudflare recorded 21 successful responses and two client disconnects during the acceptance window, with no resource-limit outcomes. Successful requests had a 4.518 ms median CPU time and a 10.126 ms maximum on the 10 ms Workers Free budget. The remote report documents the associated route timings and the evidence available for the two client disconnects.

### Phase 4 final remote validation

On 2026-12-01, the isolated runner verified the dedicated administrator and normal-user roles before writing to the approved `savi-smart-platform` Spark database. The administrator received 20 verified HTTP 200 responses from each of `/api/me` and `/api/admin/health`. The normal user received HTTP 403 from all eight administrator routes. Successful administrator health and wallet calls confirmed remote service-account OAuth and live Firestore access.

Cloudflare measured a median CPU of 1.080 ms and P95 of 1.599 ms for `/api/me`, and 1.030 ms median and 5.134 ms P95 for administrator health. The 100-wallet run completed in 20 five-wallet chunks with 2.026 ms median CPU and 2.608 ms P95 per chunk. Filtered pagination confirmed all 100 wallet IDs. Two concurrent generation requests replayed the same five wallets and matched one durable receipt. One replay request reached 12.619 ms CPU and succeeded, leaving CPU headroom under the 10 ms Workers Free budget unproven for concurrent generation. Cloudflare reported zero CPU or memory limit failures across 153 observed invocations and no new disconnects.

Concurrent PIN issuance and regeneration each produced one HTTP 200 and one HTTP 409. A stale version returned HTTP 409 and left the updated verifier intact. The runner removed 105 test wallets, 21 receipts, one activation secret, and one rate-limit record and verified absence across 336 document paths. Founder demonstration records were preserved.

TypeScript, both builds, 22 browser and Worker tests, seven emulator tests, and the Wrangler dry run passed. The existing Worker remained deployed without application changes. The founder accepted the Phase 3 and Phase 4 development validation and approved local Phase 5 implementation. Full CSP enforcement and Firebase token revocation validation remain mandatory before production. See the [Phase 3 authenticated timing results](docs/phase-3-remote-validation.md#authenticated-performance-gate) and the [Phase 4 remote validation report](docs/phase-4-remote-validation.md).

## Phase 5 · Secure wallet activation

- The English and Arabic activation flow starts at the QR welcome page and preserves the wallet destination through sign-in, registration, and email verification. The existing demo card remains a preview.
- The Worker requires a verified email and commits ownership assignment, Personal Mode, and irreversible PIN consumption in one Firestore transaction. It persists per-wallet and per-account failures and lockouts. Regeneration and administrative availability changes share the wallet transaction boundary.
- The verified owner can recover from a lost response or a reload through the activation status route without sending the PIN again. The public card continues to expose only its public state, and the same account can activate another wallet.
- The final brief aligned submission with `POST /api/cards/:publicId/activate` and added the read-only My Wallets page at `/dashboard`, with owner-only list and detail APIs. Repeated submissions from the owner return the committed result without writing. A different account cannot read the owner's wallet details.
- The status and detail routes use one Firestore request with warm credentials. A conflict-free activation uses one transaction start, one batched read, and one commit. The wallet list reads up to 13 documents per page, including lookahead, with a separate count only when the first page is full and more results exist. No index configuration, Firestore rule, dependency, Worker secret, or billing change was made.
- Local validation passed TypeScript, both builds, 24 browser and Worker tests after the live contention correction, 14 Firebase emulator tests, all six local workerd route checks, the Wrangler deployment dry run, and the secret scan. Phase 5 coverage includes a Google-provider fixture, QR-to-email-verification handoff, concurrent guesses, same-owner retries, conflicting claims and administrator writes, rollback, lost-response recovery, pagination, and cross-account privacy. See the [Phase 5 activation guide](docs/phase-5-activation.md).

### Phase 5 remote validation

On 2026-12-01, the founder authorized deployment and live validation on [savi-dev.savi-smart-platform.workers.dev](https://savi-dev.savi-smart-platform.workers.dev). The corrected Worker version `d83b2fd5-5a99-4ea0-9bda-d95304195542` served 100% of Phase 5 traffic on Workers Free with the existing Firebase Spark project. Phase 4 version `a402f752-f97a-4ca9-8c8e-4f9c024103e6` was recorded as the Phase 5 rollback version. Live owner list, cursor, and aggregation queries passed with the existing indexes and restrictive rules.

The initial release returned 503 when PIN regeneration lost a race to activation. Live Firestore diagnostics identified an array-wrapped `ABORTED` during the streaming read. The client now applies its existing bounded retry to that response. Three forced live aborts exhausted the retry limit and left the test wallet unchanged. On the corrected deployment activation won the race, regeneration returned 409, and the wallet retained one owner and one PIN consumption.

The corrected release passed live email/password continuation, browser recovery from a dropped response, administrator lifecycle updates, owner-only pagination and detail access, concurrent claims and incorrect PINs, wallet and account limits, and direct Firestore denial. All 16 activation requests succeeded, including one with a leading-zero PIN. Cloudflare captured 14 activation timings at 2.049 ms median CPU, 4.038 ms maximum CPU, and 712.856 ms median wall time. Across 208 observed invocations there were zero resource-limit failures or HTTP 5xx responses, two client disconnects, and a successful setup invocation at 11.938 ms CPU.

The five scoped runs cleaned up 83 test wallets, 78 activation secrets, 21 rate-limit records, 19 generation receipts, and two temporary Auth accounts. Follow-up reads verified 357 Firestore paths absent. Founder demonstration wallets and the dedicated test accounts were preserved.

### Phase 5 final founder acceptance

On 2026-12-01, the founder confirmed all 18 manual checks passed on the deployed development application. The checks covered wallet generation and PIN issuance, mobile QR entry and activation, email and Google continuation, PIN rejection and consumption, activation confirmation, My Wallets, administrator lifecycle synchronization and issuance restrictions, cross-account protection, multiple wallets, disabled-wallet rejection, English and Arabic, and mobile layout. The founder's live Google test completes the coverage that the password-only automated accounts could not exercise. The full checklist is in the [Phase 5 remote validation report](docs/phase-5-remote-validation.md#founder-acceptance).

The final review confirmed live Firestore pagination, ownership and administrator races, persistent lockouts, rollback, lost-response recovery, cleanup, and actual Cloudflare invocation timings. The evidence covers all outstanding Phase 5 technical checks. SAVI is ready for Phase 6 development once the founder explicitly approves it. The 11.938 ms setup sample remains a Workers Free CPU headroom risk. Full CSP enforcement and Firebase ID token revocation validation remain mandatory before production.

## Phase 6 · Customer dashboard

The founder approved local Phase 6 implementation. The verified-account dashboard now includes Firestore wallet totals, paginated owned wallets, read-only wallet details, permanent QR preview and copy, separate personal and recovery editors, private previews, and account settings. The dashboard supports English LTR and Arabic RTL.

The Worker reuses `users/{uid}` and creates the record on the first eligible save. Each section uses its own version, and a Firestore transaction commits the update with the persistent account rate-limit record. A disabled activated wallet still qualifies. Profile saves preserve existing ownership and availability. Public cards still return wallet state only.

On 2026-12-01, TypeScript, both frontend builds, 25 browser and Worker tests, all 18 Firebase emulator tests, nine local workerd checks, and the Wrangler dry run passed. The build scan found zero credential or private artifact matches across 91 files. Emulator assertions covered cross-account denial, stale saves, overlapping section edits, persistent limits, and wallet ownership. The [Phase 6 dashboard guide](docs/phase-6-customer-dashboard.md) records the API, data model, privacy rules, and local validation.

### Phase 6 remote validation

The founder approved development deployment and isolated live validation. Phase 6 Worker version `1a53c933-b436-4c5c-9b83-4b10962681b3` serves 100% of traffic on `savi-dev`. The Phase 5 version remains available for rollback. The four encrypted bindings were verified before and after deployment. The live preflight confirmed existing Firestore query support, including the enabled-wallet aggregation at the total count's snapshot. [Phase 6 remote validation](docs/phase-6-remote-validation.md)

Live validation passed all seven protected routes, English and Arabic layouts at 320 px, QR decoding and copy, administrator and activation regressions, profile privacy, and cursor pagination across 13 isolated wallets. Same-section saves returned 200 and 409, and independent concurrent edits both committed. A fresh sign-in preserved the 12-save rate limit. The runner deleted its profile, wallets, PIN records, receipts, counters, and temporary Auth account. Follow-up reads verified all 58 tracked Firestore paths absent.

Cloudflare retained 165 observations with an estimated 174 invocations and reported zero resource-limit failures, HTTP 5xx responses, or disconnects. The populated dashboard overview had 3.934 ms median CPU, 5.545 ms P95 CPU, and 892.730 ms median wall time. Some observations exceeded the 10 ms Workers Free CPU budget, with a 12.795 ms peak in a mixed concurrency window. Phase 6 remote development validation passed with this headroom risk documented.

Full CSP enforcement, Firebase ID token revocation and disabled-account validation, and the account data-removal procedure remain mandatory before production.

## Phase 7 · Public card modes

The founder approved local implementation. The permanent QR address now supports public Personal Mode and Lost Mode in the local build. An activated wallet shows only the section its verified owner publishes for that wallet. Existing private profiles use branded fallbacks until confirmed. The owner can independently switch modes or hide public details, and administrative disabling takes precedence.

Lost Mode shows configured recovery actions and an optional owner-provided reward. The visitor can request one location and review the coordinates in a browser-only WhatsApp draft. Phase 7 adds no scan writes. The Worker uses one wallet read and, for published cards, one masked profile read. [Phase 7 public modes guide](docs/phase-7-public-modes.md)

On 2026-12-01, local validation passed TypeScript, both builds, 28 browser and Worker tests, 20 Firebase emulator tests, eight compiled API route checks, and the workerd public HTML check. The Wrangler dry run passed and the scan of 91 output files found zero credential or private artifact matches. Emulator tests confirmed owner-only changes, stale-version rejection, disabling precedence, independent modes, and mode-specific disclosure.

### Phase 7 remote validation

The founder approved wallet-level consent and isolated development validation. Version `dd5b3518-19f1-468b-baac-022c99c6956b` serves 100% of `savi-dev` traffic, with Phase 6 available for rollback. The existing activated card stayed private. Verified owners could publish, switch and hide their own synthetic profiles. Live checks covered anonymous card states, authorization, concurrent version conflicts, administrative disabling, location privacy, and English and Arabic layouts at 320 px. A keyboard retry recovered from a simulated network failure on the deployed site.

Cloudflare retained 184 observations and estimated 193 invocations during the main run. It reported zero resource-limit failures, HTTP 5xx responses and client disconnects. Public median CPU ranged from 1.093 to 1.962 ms. The unactivated-card window peaked at 16.367 ms, and a successful invocation outside the attributable samples reached 22.521 ms. The Free plan has limited headroom at these peaks.

Follow-up reads verified the absence of all 16 primary and eight supplemental Firestore fixture paths. The supplemental temporary Auth account was deleted and its token lookup rejected. On December 2, the founder confirmed in Firebase Console that no unverified Phase 7 test accounts remained, closing cleanup for the interrupted primary run. Phase 7 development validation is complete and ready for a founder decision on Phase 8. Full CSP enforcement, Firebase ID token revocation and disabled-account validation, and the account data-removal procedure remain production gates. [Phase 7 remote validation](docs/phase-7-remote-validation.md)

### Phase 7 final founder acceptance

On December 2, 2026, the founder passed all 23 manual checks on the deployed development application, including mobile QR scanning, publication consent and hiding, Personal and Lost Mode contact actions, voluntary location sharing and denial, independent wallet modes, shared profile updates, administrator disabling, anonymous access and bilingual mobile layouts. The technical review confirmed the recorded response allowlists, transaction conflicts, subsequent-read privacy, Firestore read counts, Cloudflare timings and cleanup. Phase 7 is accepted for development. Phase 8 awaits explicit approval, with full CSP enforcement and Firebase ID token revocation validation required before production. [Acceptance checklist and technical evidence](docs/phase-7-remote-validation.md#founder-acceptance)

## Phase 8 · Local hardening and validation

On December 2, 2026, the local release passed TypeScript, production and development builds, 31 browser/Worker tests, 22 Firebase emulator tests, eight compiled workerd API checks and a Wrangler deployment dry run. The final emulator rerun passed in 58.8 seconds after an interrupted attempt lost emulator connectivity. The protected API rejected the retained session after password reset, disabling and account deletion, and rejected administrator access after the admin document was removed. The two-wallet lifecycle preserved publication consent after disabling and re-enabling.

Five desktop browser configurations passed built CSP, public-mode and export checks. The encrypted emulator recovery drill restored six collections and rejected tampered archives and overwrites. A 91-file release scan found zero configured private matches. The dependency audit returned zero known advisories after the targeted local tooling update.

At local sign-off, Phase 7 still served development and Phase 8 was ready for remote validation. The deployment and gate decisions below supersede that checkpoint. [Security audit](docs/phase-8-security-audit.md) · [Approval scope and release gates](docs/production-readiness-checklist.md)

## Phase 8 remote development validation · December 2, 2026

After Firebase CLI reauthentication, the development Worker received the single read-only Auth permission and deployed version `6d034fac-a0ac-43ff-917c-ce4f377c0f5d` at 100% traffic. Old tokens were rejected after revocation, password reset, disabling and deletion. On December 3 the deployed Worker also returned HTTP 401 for a genuine Firebase token presented three seconds after expiry. The ledger counts 194 confirmed application requests and conservatively budgets 195/200 for the interrupted first expiry probe. Admin removal, hosted password sign-in under enforced CSP, mode privacy, QR exports and persistent PIN/profile limits passed. Scoped cleanup removed three test wallets, related records, two disposable accounts and the temporary admin grant.

**Production NO-GO.** All 72 requests to one disabled card returned 200 inside 18 seconds despite a deployed threshold of 60/minute. Cloudflare reported three application 429s from separate persistent-limit checks and zero resource failures over 180 observations. PIN issuance and profile mutations exceeded 10 ms CPU in isolated samples. Physical devices, hosted provider continuations, Auth recovery, and operational/privacy approvals remain open. [Release gate statuses and budgets](docs/phase-8-remote-validation.md) · [Cloudflare measurements](docs/phase-8-performance.md#phase-8-development-measurements)

## Phase 8.1 · Public card rate limiting

The December 3 retest passed the live throttle gate on the existing development configuration. Of 63 sequential requests to one isolated disabled wallet, 61 returned HTTP 200 and two returned HTTP 429 with `Retry-After: 60`. Access resumed on the same connection after the retry window. The dedicated customer and administrator controls passed, including normal-user denial. The original no-429 result remains unexplained.

The separately approved run consumed 70/80 API requests, 70/100 estimated Firestore reads and 2/8 mutations at concurrency one. A follow-up read verified deletion of the sole fixture. **Production remains NO-GO.** The deployment uses Workers Free and Spark. Launch quota protection, production CPU headroom, hosted provider continuations, field devices, live provider-outage behavior, Auth recovery and operational/privacy sign-off remain open. [Phase 8.1 results](docs/phase-8-remote-validation.md#phase-81--public-card-limiter-retest)

## Phase 8.2 · Hosted acceptance and quota design

Reviewed the hosted authentication code, CSP and existing Cloudflare evidence. The founder checklist now covers completed Google handoff, real verification and password-reset emails, Firebase session refresh, and the physical-device wallet lifecycle. Automatic return from email actions is unverified because the send paths omit a continuation URL. Record whether the user returned from the action handler manually or automatically.

The proposed SQLite Durable Object would reserve public-read capacity across locations while preserving the approximate edge throttle. The 30,000 public, 10,000 authenticated and 10,000 safety allocations are planning figures. Development remains on the approved release. Phase 8.2 used code review, official documentation and existing evidence. Implementation, deployment, IAM changes, automated live traffic and hosted outage testing require separate approval. **Production remains NO-GO.** [Founder checklist and recovery plans](docs/phase-8-remote-validation.md#phase-82--founder-acceptance-and-reliability-plans) · [Quota design](docs/phase-8-global-quota-design.md) · [Readiness decision](docs/production-readiness-checklist.md)

## MVP customer experience refinement · December 3, 2026

**Local validation passed.** Home now opens the current wallet and links directly to its personal editor, recovery editor, public card and settings. Customers with multiple wallets can select one inline. Wallets have numbered display labels. The four mobile navigation destinations work in Arabic RTL and English LTR.

The personal and recovery editors default to Egypt, display the flag and calling code, and accept 010, 011, 012 and 015 mobile numbers in local, national or international form. Arabic and Western digits normalize to E.164. Other countries use their numbering plans. WhatsApp copying requires an explicit action. Selecting a social platform opens its input. Removing the link clears it from subsequent public reads. Google’s multicolor G, platform icons and the flag ship locally. Icon attribution ships with the site. TikTok's developer guide specifies prior written permission for its logo. Confirm permission for public use before release. [Google branding](https://developers.google.com/identity/branding-guidelines) · [Font Awesome license](https://fontawesome.com/license/free) · [TikTok design guidelines](https://developers.tiktok.com/docs/en/getting-started-design-guidelines)

**Save & Publish** saves the shared section, checks the persistent limit and publishes only the selected wallet in one Firestore transaction. It rechecks the owner, activation, availability, matching mode and versions. The editor displays the public-card link after commit. An incompatible mode offers a save-only path. Existing wallets already publishing that section reflect the edit on their next read. [API contract](docs/phase-3-api.md#phase-6-customer-profile-contracts)

| Local check | Result |
| --- | --- |
| TypeScript, production and development builds, Wrangler dry run | Passed |
| Browser and Worker regressions | 32 passed |
| Firebase Auth and Firestore, isolated demo project | 23 passed, including single-wallet publication, removal of a public link, multiple-wallet isolation, denial of cross-account and stale requests, and an overlapping administrative disable |
| Compiled workerd and enforced CSP | Eight API checks, protected public HTML, local Google icon, and five desktop browser configurations passed |
| Credential and private-artifact scan | 101 files scanned across both builds and the dry-run bundle, zero matches |

The test suite generated mobile screenshots under `test-results/ux/dashboard-en.png` and `test-results/ux/dashboard-ar.png`. The screenshots use a 320 CSS-pixel viewport and disposable records. Field-device acceptance and live performance of this revision await a separately approved development deployment. Production and recovery gates remain open.

**Files in this refinement**

- Dashboard and forms — `src/dashboard/{Dashboard,ProfileEditor,WalletModeControl,WalletPicker}.tsx`, `src/pages/{AuthPage,CardPage,MyWallets,PublicWalletProfile,WalletActivation}.tsx`, `src/components/{BrandIcon,ProfileCard}.tsx`, both locale dictionaries and `src/styles/app.css`.
- Validation and API — `shared/profile.ts`, `src/auth/apiClient.ts`, `worker/src/{authorization,profile}.ts`, package manifest and lockfile.
- Assets — `public/google-g.svg`, `public/eg.svg`, `public/brand-notices.txt` and `public/licenses/flag-icons-MIT.txt`.
- Verification and documentation — `tests/{firebase-emulator,secure-api}.spec.ts`, `scripts/phase8-workerd-check.mjs`, the Phase 3 API, Phase 6 dashboard and Phase 7 public modes guides, and this log.

### MVP development deployment · December 3, 2026

Version `c74ee824-d5e7-43ed-88cf-e6b00635255c` serves 100% of traffic. Cloudflare confirmed previous version `6d034fac-a0ac-43ff-917c-ce4f377c0f5d` remains available for rollback, all four encrypted secret bindings are present, the 60-per-minute public card limit is configured and there are zero paid subscriptions. The application continues to use the existing Firebase Spark project. [SAVI development site](https://savi-dev.savi-smart-platform.workers.dev/)

From Home, customers choose their wallet, open the personal or recovery editor, then use **Save & Publish** and open the public card directly. TikTok uses a neutral video icon and a localized label in the editor and on profile links. Custom link titles still appear alongside the platform label. The underlying profile URL is preserved.

| Focused check | Evidence |
| --- | --- |
| Hosted password sign-in and dashboard navigation | Passed on the existing verified normal test account. All four dashboard destinations worked and the empty wallet state appeared. Five observed Worker requests returned HTTP 200. |
| Mobile layout and CSP | English LTR and Arabic RTL fit a 375 CSS-pixel Chromium viewport without horizontal overflow. The hosted HTML served enforced CSP, the local Google icon decoded, and Chromium reported zero violations in the dashboard and editor exercises. |
| Egyptian and international numbers, social links and preview | The deployed browser build defaulted to Egypt, rejected an invalid Egyptian prefix, and submitted normalized Egyptian and US E.164 values against synthetic browser responses. It rendered the neutral TikTok icon, preserved the profile URL, removed the selected link and opened the preview after success. |
| Wallet scope, hidden and disabled protection, mode isolation | Emulator tests passed the actual Worker and Firestore transaction and projection paths, including immediate anonymous visibility and administrative disabling. The deployed browser with synthetic responses targeted the selected wallet and offered save-only for a disabled wallet. Hosted read-only coverage included the three public demo card layouts. Live Firestore mutation and real-wallet disclosure checks for this revision remain unverified. |
| Release regressions | TypeScript, both builds, 32 browser and Worker tests, 23 emulator tests, eight compiled Worker route checks, CSP across five desktop browser configurations and Wrangler dry run passed. The release scan found zero credential matches across 103 files. |
| Fixture scope | The verified normal test account owns no wallets. The administrator test account has one wallet whose fixture status was unconfirmed. The hosted checks made zero application writes. |
| Cloudflare performance | The Worker-level GraphQL window contained five HTTP 200 invocations and one client disconnect. Successful invocations had median/max CPU of 3.783/11.187 ms and median/max wall time of 580.657/1,171.203 ms. GraphQL reported zero errors and no resource-limit outcome in that window. One successful sample exceeded 10 ms CPU. Invocation-level Observability returned 403, so endpoint attribution and the cause of the disconnect remain unavailable. |

Mobile screenshots are in `test-results/ux/hosted-dashboard-en.png`, `test-results/ux/hosted-dashboard-ar.png` and `test-results/ux/hosted-editor-{en,ar}-synthetic.png`. The editor images use synthetic data. Physical-device keyboards, screen readers, completed Google handoff and hosted email continuations still need device acceptance. The long editor at mobile widths is a usability item for that review.

The asset review checked the Google sign-in guidelines, Font Awesome attribution and the social platform usage guidance available from the brand owners. Brand notices ship with the app. LinkedIn calls for approved colors and artwork for its profile-link mark. Production review must verify the exact remaining marks against current owner requirements, including Meta guidance that required sign-in to view here. [Google sign-in branding](https://developers.google.com/identity/branding-guidelines) · [Font Awesome license](https://fontawesome.com/license/free) · [LinkedIn profile mark](https://brand.linkedin.com/in-logo) · [Meta brand resources](https://about.meta.com/brand/resources/) · [X toolkit](https://about.x.com/en/who-we-are/brand-toolkit) · [YouTube brand resources](https://brand.youtube/)

Production security and recovery gates remain open. [Production readiness checklist](docs/production-readiness-checklist.md)

## Admin Orders & Activation · December 4, 2026

The founder-approved local extension adds private order creation, contact edits, searchable cursor-paginated lists, manual delivery, QR lookup and camera scanning, per-wallet PIN issuance and bilingual external drafts. Administrators explicitly record sending against the current PIN version. Confirmed physical recovery is required to release a cancelled or returned unactivated wallet. Release withdraws its verifier and clears the active link atomically. Activated returns require support. Existing standalone issuance and the public and customer projections passed regression checks. [Founder workflow](docs/admin-order-activation-workflow.md) · [API contracts](docs/phase-3-api.md#private-order-api)

The Worker stores purchases in `orders`, release receipts in `orderReleases` and summary counts in eight `orderTotals` shards. Wallet documents carry the active order ID and minimal current-code sending metadata. The list uses the automatic `orders.filterKeys` array index. It needs no composite index. The order cap and list page size are both 20. Search matches an exact reference, full name, complete name word or normalized phone.

| Local verification | Result |
| --- | --- |
| TypeScript and both Vite builds | Passed |
| Existing browser and Worker regressions | 32 passed |
| Firebase Auth and Firestore emulator suite | 26 passed. Included authorization, direct data denial, competing assignments, release overlapping activation, PIN withdrawal and regeneration, customer privacy, two-wallet orders and cursor pagination. |
| Compiled workerd and enforced CSP | Ten API route checks passed. The built-site and QR export checks passed on Brave, Edge, Chrome, Firefox and WebKit. Firefox passed on the rerun outside the workspace sandbox. |
| Wrangler dev deployment dry run and credential scan | Dry run passed. Scanned 117 files across both builds and the dry-run bundle with zero configured private matches. |
| Encrypted emulator recovery | Nine collections restored. The drill rejected a tampered archive and an overwrite. |

The mobile emulator workflow passed at 320 CSS pixels in English and Arabic, including a synthetic QR camera feed, camera-denied fallback, draft URL construction and explicit sending confirmation. Screenshots are in `test-results/ux/orders-en.png` and `test-results/ux/orders-ar.png`. They show disposable emulator records after the issuance dialog closed. Physical camera and live WhatsApp and email handlers remain unverified.

### Development deployment · December 4, 2026

Version `42e29654-5741-40a5-ad4f-82375ad2dccc` serves 100% of savi-dev traffic. Previous version `c74ee824-d5e7-43ed-88cf-e6b00635255c` remains available for rollback. Both Vite builds, the 32 browser and Worker tests, the 26 emulator tests, ten compiled workerd API checks, CSP checks in five browsers, and the Wrangler dry run passed. A scan of 117 release files returned zero configured private matches. Firebase confirmed inherited array indexing and disabled billing. Cloudflare confirmed zero paid subscriptions, the existing rate-limit binding and all four encrypted secrets. The release needed no new index, runtime IAM grant or secret replacement.

The live smoke passed administrator and customer authorization checks, order creation and edits, combined search, two-wallet linking, duplicate-link denial, delivery-gated issuance, draft construction, manual sending confirmation, PIN regeneration, activation, return and release. Hosted administrator routes and mobile CSP passed. Existing customer dashboard data, Save & Publish, Personal and Lost Mode, and administrator disabling passed. The test intercepted both drafts before any external handler opened.

The run used **49/60 application API requests, 291/300 estimated Firestore reads and 67/80 Firestore document mutations**, at concurrency one with two disposable wallets. Cleanup removed 12 disposable documents and two newly created summary shards after subtracting only the test orders' contributions. Follow-up reads verified 15 disposable document paths absent, the temporary Auth account absent, and all four summary counts back at baseline. Founder demonstration records were outside the write set.

Cloudflare GraphQL showed no resource failures in the returned status groups. The successful primary order creation and browser PIN issuance windows reached **11.881 ms** and **10.126 ms** CPU. Per-invocation telemetry returned HTTP 403. Physical iOS and Android cameras and real WhatsApp and email handlers remain unverified. **Production remains NO-GO.** [Live validation and performance](docs/admin-order-activation-workflow.md#december-4-live-validation) · [Production readiness checklist](docs/production-readiness-checklist.md)

### Homepage image update · December 4, 2026

The homepage now uses the supplied Connected Digital Profile with QR Code artwork. Responsive WebP assets preserve its transparency and aspect ratio, with Arabic and English descriptions. TypeScript, both Vite builds, all 32 browser and Worker tests, and the Wrangler dry run passed. Hosted checks confirmed the new image under enforced CSP at 375 CSS pixels in Arabic and 1440 CSS pixels in English.

Version `0a141816-9587-4cc1-b618-8813f4069d4d` serves savi-dev. Version `42e29654-5741-40a5-ad4f-82375ad2dccc` is available for rollback.

The follow-up removed the homepage image border and visible caption. The image retains Arabic and English alternative text. TypeScript, both builds and all 32 browser and Worker tests passed. Hosted checks confirmed the frameless image and absence of a caption in Arabic at 375 CSS pixels and English at 1440 CSS pixels. Version `71ddf6d0-9bbb-429e-a70a-dc5b73e7a490` now serves savi-dev.

## Desktop-first administrator redesign · December 4, 2026

The bilingual SAVI workspace uses a persistent desktop sidebar, compact language and account controls, and responsive lists for mobile order preparation. The overview shows live wallet and order totals, actions for order creation, QR generation and wallet linking, and shortcuts to the operational queues. Its delivered-wallet total covers PINs awaiting issuance. Issued PINs awaiting manual sending confirmation have a dedicated filter because the existing summary does not store that count.

Orders and wallets use compact searchable tables with cursor pagination. Administrators can open the existing order route, edit contacts in a drawer, confirm delivery, preview linked QR codes, and take the action allowed by each wallet’s state. Activation filters the existing order list using its transactional state projection. The admin-only search response now includes phone, last updated date and display states from the bounded order query. This uses the existing index and adds no per-row wallet reads. [Order API](docs/phase-3-api.md#private-order-api)

The QR workspace offers single and multiple wallet generation with an adjacent preview and the existing local PNG, SVG, PDF and ZIP exports. It preserves the retry plan, the permanent card URLs and the production export gate. The order flow still discloses each PIN once, prepares external drafts on request and records a separate manual sending confirmation.

Local acceptance screenshots use disposable Firebase emulator records and live in `test-results/ux/admin-*.png`. They cover Overview, Orders, order detail, Wallets, QR generation, Activation, Arabic RTL and 320 px mobile order preparation. Desktop captures use 1440 × 900 and 1366 × 768. The overview was checked for page overflow at all four requested desktop dimensions.

| Local check | Result |
| --- | --- |
| TypeScript, both Vite builds, Wrangler dry run | Passed |
| Browser and Worker regression suite | 32 passed |
| Firebase Auth and Firestore emulator | 26 passed. The focused bilingual order journey passed again after the final visual adjustments. |
| Compiled workerd, enforced CSP and exports | Ten API route checks passed. Built routes and local exports passed in Brave, Edge, Chrome, Firefox and WebKit. |
| Credential scan | 119 release artifacts scanned, zero configured private matches. |

Physical camera, assistive technology and real WhatsApp and email handlers await field acceptance. The browser exercised a synthetic camera stream and intercepted drafts locally.

### Administrator redesign development deployment · December 4, 2026

Following founder approval, Cloudflare version `79811418-ef76-4606-b6c7-994de41d20a6` serves 100% of savi-dev traffic. The last release before the redesign, `71ddf6d0-9bbb-429e-a70a-dc5b73e7a490`, remains the rollback reference.

The first hosted smoke check exposed a missing sign-in continuation for the new Activation route. Commit `b3519bf` added the exact internal route to the existing destination allowlist and a browser regression check. TypeScript, both builds, all 32 browser and Worker checks and the Wrangler dry run passed on the corrected release. The 119-file artifact scan returned zero configured private matches.

The final read-only hosted check matched the served build to the local artifact, confirmed public health and signed-out denial, and signed in with the configured administrator test account starting from the activation link. The activation search returned HTTP 200, and the Arabic RTL layout fit a 1440 px desktop viewport with enforced CSP and zero observed violations. [SAVI development dashboard](https://savi-dev.savi-smart-platform.workers.dev/admin)

## Customer and finder experience · December 4, 2026

The customer workspace links directly to My Profile, Recovery and Preview. The three destinations remain available in a mobile bottom bar and a desktop sidebar. Navigation carries the selected wallet between screens and asks before discarding unsaved edits. The profile editor groups identity, contacts, links and publication. It retains initials avatars and the shared profile with explicit publication per wallet and mode.

Recovery shows the selected wallet’s status and offers Activate Lost Mode or Mark as found. Activation shows the saved recovery contacts for confirmation. The Worker checks the reviewed recovery version and wallet version in the transaction. The wallet keeps its permanent QR address through both mode changes. The owner preview uses the finder card components and links to the current public card for an exact visibility check.

The public QR page has a compact header, no owner navigation, and contact actions organized around the wallet’s active mode. Lost Mode puts the owner’s recovery channels first. Location sharing remains a consent-based WhatsApp draft prepared in the finder’s browser. The visitor reviews the draft before opening WhatsApp. Phone and WhatsApp contact actions remain usable when location is denied or unavailable. The browser handles a geolocation call that throws synchronously as an unavailable location.

The social editor opens the selected platform’s input, supports Telegram and username-to-URL conversion, and lets owners test valid links. Facebook, LinkedIn and custom links take full HTTPS addresses. Shared validation rejects newly added duplicate destinations while allowing records with existing duplicates to be edited. Links represent contact destinations. The release introduces no new OAuth providers, Firestore schema, indexes, or hosting services.

TypeScript, both Vite builds, 32 browser and Worker tests, 26 Firebase emulator tests, and the Wrangler dry run passed. The compiled Worker passed ten route checks. The built routes, CSP and local QR exports passed in Brave, Edge, Chrome, Firefox and WebKit. The private-artifact scan found zero matches across 149 files. Browser checks covered 320, 375, 390, 430, 768, 1024 and 1440 CSS pixels, including English LTR and Arabic RTL. Synthetic-fixture screenshots of the new flow are in `test-results/ux/customer-*.png`.

Physical camera and location handling, real phone and WhatsApp handoff, screen readers and hosted Google and email-link completion still need field acceptance. The production readiness decision remains NO-GO.

### Development deployment · December 4, 2026

Commit `9a911d0` was pushed to `main` and deployed through `wrangler.savi-dev.jsonc`. Cloudflare confirmed version `fc40393e-6fb8-45b8-a850-4fe7cc9b8bfa` serves 100% of savi-dev traffic. The preceding version, `79811418-ef76-4606-b6c7-994de41d20a6`, is the rollback reference. [SAVI development site](https://savi-dev.savi-smart-platform.workers.dev/)

The served asset names matched the tested build. Live checks passed health, enforced CSP, password sign-in with the configured normal test account, signed-out profile denial and ordinary-account administrator denial. At 390 CSS pixels, the hosted browser exercised Recovery, Preview, the same QR URL, Mark as found, the location draft, browser Back and Arabic RTL using synthetic wallet responses. The browser intercepted all application writes. The Firebase emulator suite exercised actual Worker and Firestore persistence with disposable records.

## Approved customer and finder redesign · December 4, 2026

My Profile, Recovery, Preview, and the two activated QR layouts now use the approved light SAVI design. A shared three-link navigation adapts to mobile and desktop. Profile and recovery editing use focused routes. Preview renders the selected wallet’s anonymous card response with the same components as the QR page. The recovery shortcut previews the current public page until Lost Mode is active.

The social editor supports adding, testing, editing, ordering, hiding, and removing links. Facebook and LinkedIn accept profile usernames or full URLs. WhatsApp accepts a phone number or `wa.me` URL. Custom links accept HTTPS URLs. Links are saved destinations. The Worker applies the contact and link visibility preferences before returning public data. Previously published records retain their existing visibility preferences until edited. The public card URLs, mode transactions, ownership, and account flow are preserved. [Profile and mode API](docs/phase-3-api.md#phase-6-customer-profile-contracts)

Location sharing was removed after reviewing the existing flow and its device-test coverage. Browser geolocation is disabled on served pages. Visitors use the enabled phone and WhatsApp actions to arrange a return. The labeled demonstration routes show empty layouts without fictional profile or contact records.

### Development deployment · December 4, 2026

GitHub `main` contains release commit `9cf8b74`. Cloudflare confirmed version `8be9d06d-e5c4-4701-b480-2e5bae9b78ee` serves 100% of savi-dev traffic. Frontend rollback must retain the visibility-aware Worker so hidden contact settings continue to apply. [SAVI DEV](https://savi-dev.savi-smart-platform.workers.dev/)

TypeScript, both Vite builds, 31 browser and Worker tests, ten compiled Worker route checks, and the Wrangler dry run passed. The CSP and local QR export checks passed in Brave, Edge, Chrome, Firefox, and WebKit. The release scan found zero private matches across 161 files. The clean Auth and Firestore emulator run reported all 26 cases passing. The Windows runner stalled during teardown and was stopped after the case results were recorded.

The hosted smoke matched the served build, checked health, signed in with the normal test account, and confirmed signed-out profile denial and normal-account administrator denial. The browser checked the English and Arabic navigation, CSP, and the selected wallet’s Personal and Lost Mode pages using synthetic wallet responses. The hosted smoke made no application writes. Owner publication and mode changes were checked with disposable emulator records.

Before and after captures are in `test-results/ux/approved-before-*.png` and `test-results/ux/approved-after-*.png`. Social links use normalized destinations with no configured social OAuth integrations. Physical-device contact handoff and screen-reader acceptance remain open.

### Navigation and SAVI palette refinement · December 4, 2026

The customer navigation stays fixed to the bottom at every viewport size and leaves space for the last controls and mobile safe areas. The customer interface and public cards use the SAVI black, deep burgundy, silver, and off-white palette. A rounded-square profile emblem replaces the initials on My Profile and the Personal Mode card.

TypeScript, the production build, and all 31 browser and Worker tests passed. The focused Auth and Firestore emulator journey verified the fixed footer from 320 to 1440 CSS pixels, Arabic RTL, and access to the last profile row above the bar. The public card palette and emblem were checked in Chromium with a synthetic profile.

Commit `44f911a` was deployed to savi-dev. Cloudflare confirmed version `35508f15-2fbd-423b-afba-1d6a06ddaee6` serves 100% of DEV traffic. The DEV build, Wrangler dry run, and hosted health check passed. Hosted browser checks matched the built assets and verified the fixed bottom navigation at widths from 320 to 1440 CSS pixels, the public profile emblem and burgundy action, Arabic RTL, customer sign-in, authorization denials, and enforced CSP. The hosted layout captures use synthetic wallet records. [SAVI DEV](https://savi-dev.savi-smart-platform.workers.dev/)
