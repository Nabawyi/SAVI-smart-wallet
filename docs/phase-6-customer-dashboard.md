# Phase 6 customer dashboard

Phase 6 adds a private dashboard for verified Firebase accounts. It uses the existing Worker, Firebase Auth, and Firestore REST client. The Phase 6 release returns wallet state on public card requests. Local verification uses Chromium, workerd, and Firebase Auth and Firestore emulators under `demo-savi`. The founder authorized deploying Phase 6 and validating it with isolated data on the development site. [Remote validation](phase-6-remote-validation.md)

## Customer routes

| Route | What it provides |
| --- | --- |
| `/dashboard` | Current wallet, inline wallet selection, mode, editing and public preview |
| `/dashboard/wallets` | Cursor-paginated wallet list, total count, activation date, administrative availability, mode, and QR links |
| `/dashboard/wallets/:publicId` | Owner-only details, permanent QR preview, link copy, and public card navigation |
| `/dashboard/profile` | Personal and contact information, ordered social links, and website editor |
| `/dashboard/recovery` | Separate recovery phone, WhatsApp, and optional reward editor |
| `/dashboard/preview` | Private views of saved personal and recovery data |
| `/dashboard/settings` | Private Firebase email, verification status, sign-in methods, language, supported password reset, and sign-out |

The verified-account guard preserves exact internal dashboard destinations through sign-in and email verification. Customers can navigate in English LTR and Arabic RTL, including at mobile widths. They can see an empty overview and activation guidance before owning a wallet. The language switcher keeps the device preference. Password accounts use the existing Firebase reset flow. Google accounts continue to manage their password through Google.

## Shared data model

The Worker uses one `users/{uid}` document for both sections. Every activated wallet continues to reference the account through its existing `ownerUid`. The write eligibility check accepts enabled or disabled activated wallets. It uses the owner and lifecycle fields and reads at most one wallet. The first successful save creates the profile. A save updates the profile and its rate-limit record. Save & Publish can also update the selected wallet in that transaction.

| Area | Stored fields and limits |
| --- | --- |
| Personal | Required `fullName` and optional `professionalTitle`, up to 80 characters each. Optional `bio` up to 320. |
| Contact | Optional `phone`, `whatsapp`, `publicEmail`, and `website`. Email accepts up to 254 characters, and website URLs accept up to 768. |
| Social | Up to 10 ordered `socialLinks` with `platform`, `label` up to 48 characters, and `url` up to 768. |
| Recovery | Independent `recoveryPhone`, `recoveryWhatsapp`, and `rewardMessage` up to 180 characters. `rewardEnabled` follows whether there is a saved reward message. |
| Metadata | Firebase `uid`, Firestore-managed `createdAt` and `updatedAt`, and independent `personalVersion` and `recoveryVersion`. |

Egypt is the default for all four contact fields. Egyptian mobile numbers accept 010, 011, 012 or 015 and eight further digits. The local leading zero is optional. International input accepts + and 00, Arabic and Western digits, and common separators. Other countries use their numbering plans. Only format is validated. The stored format starts with `+` and contains digits only. WhatsApp links use the digits without the `+`. Contact email is explicitly entered by the owner. Initials use the saved profile name, with a neutral fallback. The dashboard does not load Firebase profile photos.

Links require HTTPS with no embedded credentials. Social validation checks the selected platform's host and rejects lookalike hosts and known redirect routes. Supported labels include Facebook, Instagram, LinkedIn, TikTok, Snapchat, X, YouTube, and custom links. The Worker does not fetch link destinations. Profile text renders as plain text.

The editor saves on explicit submission and warns before discarding edits. Clear optional values by saving empty strings or an empty array. Use the recovery copy actions to copy saved personal phone or WhatsApp into the recovery draft, then edit and save independently. A blank reward removes it from the recovery view. Recovery readiness requires a recovery contact. Personal readiness requires a name and at least one contact, website, or social link. These indicators do not affect wallet ownership or availability.

Existing profile documents remain keyed by UID. Missing section versions read as zero, missing values default to empty, and valid older links without a platform use the custom type. Partial saves preserve unrelated legacy fields. No data migration or wallet rewrite is required.

## API and concurrency

| Endpoint | Purpose |
| --- | --- |
| `GET /api/me/profile` | Returns both owner sections, eligibility, versions, and readiness |
| `GET /api/me/profile?overview=1` | Adds authoritative wallet counts and up to four wallet summaries |
| `PATCH /api/me/profile/personal` | Updates allowlisted personal fields using the current personal version |
| `PATCH /api/me/profile/recovery` | Updates allowlisted recovery fields using the current recovery version |
| `GET /api/me/wallets` | Returns the first-page total and up to 12 wallet summaries. Accepts a cursor for subsequent pages. |
| `GET /api/me/wallets/:publicId` | Verifies ownership of one activated wallet before returning its summary |

The Worker verifies the Firebase signature and verified-email claim, derives UID from the token, caps JSON at 16 KiB, and rejects unexpected fields. Administrator privileges do not grant cross-account profile access. All private responses use `Cache-Control: no-store`. The Worker returns explicit response fields and omits profile values from diagnostic logs. Firestore Rules continue to deny direct client access.

Both types of save use the same account-scoped transaction to read the current profile and its hashed rate-limit record. A stale section version returns HTTP 409. Changes to different sections can both commit through the existing three-attempt conflict retry. The effective write limit is 12 successful saves in a 60-second window. HTTP 429 includes `Retry-After`. The profile change and its counter commit together. Validation, stale-version, and rate-limit rejections commit neither record. [API reference](phase-3-api.md#phase-6-customer-profile-contracts)

## Private previews and Phase 7 handoff

The personal preview displays saved initials, name, title, bio, contacts, website, and social links when present. The recovery preview displays a generic lost-wallet heading and only the saved recovery phone, WhatsApp, and optional reward. Both previews require a verified account and use its own profile.

In the local MVP refinement, My Wallets links to settings for each wallet. An explicit mode action discloses the selected profile. Owners can hide it again in those settings. Publishing makes only that mode's saved fields accessible through the permanent QR link, including later changes to the shared section. The dashboard previews are still private. [Phase 7 publication and mode switching](phase-7-public-modes.md)

Full CSP enforcement, Firebase ID token revocation and disabled-account validation, and the account data-removal process are mandatory before production. [Backend security](phase-3-security.md#customer-profile-privacy)

## Free-tier considerations

With warm OAuth credentials, a profile read makes two Firestore requests in parallel. An empty overview makes two requests. A nonempty overview makes four, including a count of enabled wallets and a bounded wallet preview pinned to the total count's Firestore snapshot. The first wallet-list page uses an aggregate count and reads at most 13 documents including lookahead. Later pages skip the count. A conflict-free save makes one eligibility query, one transaction start, one batched read, and one commit. The dashboard routes and QR renderer load on demand. [Firestore aggregation API](https://firebase.google.com/docs/firestore/reference/rest/v1/projects.databases.documents/runAggregationQuery)

The enabled-wallet count filters `ownerUid`, `lifecycleStatus`, and `isEnabled` with equality conditions. The existing indexes supported the count, matching-snapshot reads, and cursor pagination in the approved development project. [Firestore index merging](https://firebase.google.com/docs/firestore/query-data/index-overview#use_index_merging), [Live verification](phase-6-remote-validation.md#live-validation)

## Local validation and release status

Both frontend builds and TypeScript passed. The browser and Worker suite passed 25 tests. The development Worker dry run built a 104.63 KiB bundle, 27.00 KiB gzip, and found 46 static assets. The local workerd smoke suite passed nine status and cache-control checks. The build scan covered 91 files across both frontends and the Worker dry run and found zero configured credential or private artifact matches.

The final Firebase Auth and Firestore emulator run passed all 18 tests in 51.1 seconds. Phase 6 tests verified lazy profile creation, a single UID-keyed document, independent saves, legacy-field preservation, conflict handling, server timestamps, persistent limits, cross-account and administrator denial, public data isolation, and accurate wallet counts across paginated results. Browser checks covered sign-in continuation, guarded navigation, save and conflict feedback, reload persistence, private previews, safe rendering of HTML-like text, QR decoding and copy, and keyboard and 320 px layouts in both languages. Existing Firebase authentication, PIN, activation, availability, and administrator regression coverage passed in the same run.

Uncontrolled emulator races sometimes returned HTTP 409. The integration suite controls the point where overlapping requests read Firestore. It checks same-section conflict, independent-section saves, and Phase 5 replay and lockout against actual emulator records. The shared client retains its three-attempt retry bound. Live contention and its rate remain part of remote validation.

Phase 5's corrected remote release and founder acceptance closed its outstanding technical checks. Phase 6 live validation passed all seven protected dashboard routes, isolated Firestore profile workflows, and authorization and privacy checks. Cloudflare measured a 3.934 ms median CPU and 892.730 ms median wall time for the populated overview. All retained observations completed without resource-limit failures. A mixed concurrency window peaked at 12.795 ms CPU, which limits Workers Free headroom. [Phase 5 remote results](phase-5-remote-validation.md), [Phase 6 measurements](phase-6-remote-validation.md#cloudflare-measurements)

All Phase 6 validation paths were verified absent after cleanup. Phase 6 is the rollback version for the deployed Phase 7 development release, which uses the existing indexes. [Phase 6 deployment and cleanup](phase-6-remote-validation.md), [Phase 7 deployment](phase-7-remote-validation.md#development-release)

## Implementation files

| Area | Files |
| --- | --- |
| Dashboard | `src/dashboard/Dashboard.tsx`, `ProfileEditor.tsx`, `ProfilePreview.tsx`, `resource.tsx`, `src/pages/MyWallets.tsx`, `src/styles/app.css` |
| Routes and authentication | `src/routes/router.tsx`, `src/auth/apiClient.ts`, `src/auth/navigation.ts`, `src/pages/AccountPage.tsx`, `src/components/SiteLayout.tsx` |
| Shared validation and localization | `shared/profile.ts`, `src/locales/ar.json`, `src/locales/en.json` |
| Worker | `worker/src/profile.ts`, `worker/src/index.ts`, `worker/src/http.ts`, `worker/src/ownedWallets.ts`, `worker/src/security/rateLimits.ts`, `worker/src/firebase/client.ts`, `worker/src/firebase/models.ts` |
| Tests | `tests/firebase-emulator.spec.ts`, `tests/secure-api.spec.ts` |
| Documentation | `PROJECT_SPEC.md`, `PROGRESS.md`, `README.md`, `docs/phase-3-api.md`, `docs/phase-3-security.md`, and this guide |
