# Phase 7 public wallet modes

Phase 7 serves public Personal Mode and Lost Mode at the existing permanent `/c/:publicId` address on the approved development Worker. [Deployment and live validation](phase-7-remote-validation.md)

## Owner controls and consent

The My Wallets list and wallet details page show the last authoritative mode and availability. An enabled wallet's verified owner can confirm a change to either mode, publish the details for its current mode, or hide its public details while retaining the mode. The confirmation explains which stored details will be accessible to anyone with the QR link. Before a Lost Mode confirmation, the dashboard loads and shows the current recovery phone and WhatsApp. The owner sees a warning if both are missing and can still choose the branded recovery page.

The Worker verifies the Firebase ID token and email claim, then checks the wallet's owner, lifecycle and availability in the Firestore transaction. The dashboard sends the current mode version. A conflicting version or administrative disabling returns HTTP 409. The UI reloads the wallet's authoritative summary after an uncertain result and reports a successful change only after the update returns success.

The request accepts `{"mode":"lost"}` for an explicit authorized change against the current wallet state. A versioned client typically sends `{"mode":"lost","version":0,"publish":true}`. To hide details, send `publish: false` with the current mode. The API rejects extra fields, invalid modes, and requests to hide details while also switching modes. The Worker applies the change to one wallet and preserves its public ID, owner, activation timestamp, availability, batch metadata and PIN state.

The optional wallet fields `publishedMode` and `modeVersion` record the owner's publication choice and the revision of that choice. A missing marker defaults to private details and a missing version defaults to zero. Changes advance the version and write a server-generated `updatedAt`. Unchanged choices leave the timestamp intact. The schema needs no backfill, new collection, rules change, or index. The administrator can disable access immediately. Re-enabling the wallet restores its prior mode and consent.

## Public response contract

| Wallet state | Anonymous `GET /api/cards/:publicId` |
| --- | --- |
| Invalid or unknown ID | HTTP 404 with the standard error envelope |
| Unactivated and enabled | `{ "state": "unactivated" }` and the existing activation entry page |
| Administratively disabled | `{ "state": "disabled" }` and the generic disabled page |
| Activated Personal Mode without publication | `{ "state": "activated" }` and the branded fallback |
| Activated Lost Mode without publication | `{ "state": "activated", "mode": "lost" }` and generic recovery guidance |
| Activated and published Personal Mode | `{ "state": "activated", "mode": "personal", "profile": { … } }` |
| Activated and published Lost Mode | `{ "state": "activated", "mode": "lost", "profile": { … } }` |

The Personal projection permits `fullName`, `professionalTitle`, `bio`, `phone`, `whatsapp`, `publicEmail`, `website`, and approved `socialLinks`. The avatar derives from the saved name. Lost Mode permits `recoveryPhone`, `recoveryWhatsapp`, and `rewardMessage`. The response omits empty optional fields and validates older stored data again before sending it. A missing profile or unexpected profile owner produces the mode's generic fallback. An empty saved profile can produce an empty profile object and a generic page.

Only disclosure confirmed for the exact current mode can expose data. The Worker derives the profile from the wallet's stored owner and requests a Firestore projection for that mode only. UID is used internally to validate the record. Firebase identity and auth email, recovery name, PINs, administrative details, database fields, and the other mode's fields stay outside the public contract. An explicitly supplied public contact email can appear in Personal Mode. A shared profile save affects later reads of wallets that publish the relevant mode.

The Personal “Found this wallet?” action opens general SAVI support. This keeps recovery contacts exclusive to Lost Mode, as required by the Phase 7 disclosure brief. The existing fictional demo recovery view remains available. URL query parameters cannot select a different public mode or a different owner.

The public response is sent with `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow` and a no-referrer policy. Public HTML also has a robots directive. Restoring a card from browser history requests its current state again. A subsequent card request after an administrative disable sees the disabled state before the Worker reads any profile. [API contracts](phase-3-api.md#phase-7-wallet-modes)

## Contact actions and location privacy

The page reuses SAVI's typography, language switcher, and text-only profile renderer. Telephone and WhatsApp actions use international numbers, and email uses a validated `mailto:` action. Website and social URLs require HTTPS. The renderer omits empty fields and treats all profile and reward text as text. The reward is attributed to the owner.

A recovery WhatsApp action opens a prepared message in the visitor's chosen language. To add a location, the visitor opens a separate action, reads how the coordinates will be used, and selects **Use my location**. The page requests permission through the browser's one-time geolocation API. It validates finite coordinates within latitude and longitude bounds and prepares a Google Maps coordinates link rounded to five decimal places. The visitor can review the localized text and decide whether to open the WhatsApp draft. WhatsApp controls the actual send. [W3C Geolocation API](https://www.w3.org/TR/geolocation/)

The draft lives only on the current page. Discarding it or leaving the page clears the draft or invalidates any late callback. Coordinates stay outside SAVI network requests, Firestore, logs and persistent browser storage. The browser's location provider and WhatsApp handle their respective operations. Ordinary call and manual WhatsApp actions remain available where configured, including when location fails. The location action requires a recovery WhatsApp number and a secure browser context. The page handles permission denial, timeouts, unavailable and invalid readings, and unsupported browsers.

## Administrator behavior and free-tier considerations

The administrator list and details use the existing stored wallet mode. The overview distinguishes Lost Mode and Personal Mode. Personal Mode count is derived from the existing total and Lost Mode aggregations and includes wallets awaiting activation, whose stored default is Personal Mode. Availability, PIN, and batch actions use the existing admin checks and do not return customer profile data.

| Operation | Expected Firestore requests with warm credentials |
| --- | ---: |
| Malformed public ID | 0 |
| Well-formed invalid, disabled, unactivated, or unpublished wallet | 1 wallet read |
| Published wallet | 1 wallet read and 1 masked profile read |
| Owner mode change | 1 transaction start, 1 transactional read and 1 commit on the uncontended path |

The public read path performs no database writes and adds no visit tracking. The transaction uses the existing bounded conflict retry. Cold OAuth and authenticated token certificate retrieval can add upstream requests. On the deployed release, published Personal and Lost windows had median CPU of 1.795 and 1.962 ms respectively. Authenticated mode changes had median CPU of 3.138 ms. Cloudflare observed zero resource-limit failures and a 22.521 ms maximum across the full main run. [Phase 7 measurements and attribution limits](phase-7-remote-validation.md#cloudflare-measurements)

## Local verification and release gate

Local tests use synthetic public contact details, dedicated emulator identities, and browser-provided or simulated coordinates. The permission-granted test uses Chromium's geolocation override and checks that coordinates do not leave the page or enter persistent storage before the visitor opens the draft. The emulator browser flow decodes a wallet QR and verifies that mode changes keep the same permanent URL.

| Check | Result |
| --- | --- |
| Compilation and builds | TypeScript, production build, and `savi-dev` build passed. |
| Browser and Worker suite | 28 passed, including anonymous card states, contact links, browser-history refresh, no-script rendering, the location consent and review, permission failures, and 320 px English and Arabic. |
| Firebase Auth and Firestore emulator | 20 passed in 50.8 seconds. Coverage includes legacy publication defaults, owner and cross-account authorization, switches in both directions, independent wallets, both administrative disable orderings, stale versions, public field masks and empty fallbacks, private previews, QR decoding, and existing activation and administrator flows. |
| Local workerd | Eight API route checks and the compiled public HTML check passed, including no-store, robots, no-referrer, and same-origin geolocation policy on the card page. |
| Wrangler deployment dry run | Passed with 46 static assets and a 108.05 KiB Worker bundle, 27.86 KiB gzip. |
| Credential scan | 91 local build and Worker files scanned. Zero configured credential or private artifact matches. |

The pre-deployment inventory found 12 wallets and zero profile documents or publication markers. Automated live validation used synthetic profiles for publication, checked response fields and inspected browser requests and storage. The founder subsequently passed all 23 manual checks on the development site, including mobile QR scanning, bilingual layouts, switching and hiding profiles, and recovery contact alternatives after location denial. [Founder acceptance](phase-7-remote-validation.md#founder-acceptance)

Phase 7 is complete for development. Full CSP enforcement and Firebase ID token revocation validation are mandatory Phase 8 production security gates. Disabled-account validation and the account data-removal procedure also remain required before production. Phase 8 requires explicit founder approval. [Technical results and cleanup](phase-7-remote-validation.md#cleanup-and-phase-8-readiness)

## Implementation files

| Area | Files |
| --- | --- |
| Public cards and sharing | `src/pages/CardPage.tsx`, `src/pages/PublicWalletProfile.tsx`, `src/components/ProfileCard.tsx`, `public/_headers` |
| Dashboard and administrator | `src/dashboard/WalletModeControl.tsx`, `src/dashboard/Dashboard.tsx`, `src/dashboard/ProfilePreview.tsx`, `src/pages/MyWallets.tsx`, `src/admin/pages.tsx` |
| Browser and shared contracts | `src/auth/apiClient.ts`, `shared/wallets.ts`, `src/locales/en.json`, `src/locales/ar.json`, `src/styles/app.css` |
| Worker | `worker/src/index.ts`, `worker/src/http.ts`, `worker/src/wallets.ts`, `worker/src/ownedWallets.ts`, `worker/src/profile.ts`, `worker/src/validation.ts`, `worker/src/firebase/client.ts`, `worker/src/firebase/models.ts` |
| Regression tests | `tests/public-pages.spec.ts`, `tests/firebase-emulator.spec.ts`, `tests/secure-api.spec.ts` |
| Documentation | `PROJECT_SPEC.md`, `PROGRESS.md`, `README.md`, `docs/phase-3-api.md`, `docs/phase-3-security.md`, `docs/phase-6-customer-dashboard.md`, this guide |
