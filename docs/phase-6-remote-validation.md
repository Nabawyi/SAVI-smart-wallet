# Phase 6 remote validation

The founder authorized deployment and isolated live data validation in the existing development environment. Phase 5 remote acceptance was already complete.

## Deployment and preflight

| Check | Result |
| --- | --- |
| Development URL | [savi-dev.savi-smart-platform.workers.dev](https://savi-dev.savi-smart-platform.workers.dev) |
| Worker | `savi-dev`, deployed with `wrangler.savi-dev.jsonc` |
| Phase 6 version | `1a53c933-b436-4c5c-9b83-4b10962681b3` at 100% traffic |
| Previous version | `d83b2fd5-5a99-4ea0-9bda-d95304195542` |
| Environment | Cloudflare Workers Free and Firebase Spark project `savi-smart-platform`, database `(default)` |
| TypeScript and builds | TypeScript, production build, and development build passed |
| Browser, Worker, and emulator regressions | 25 browser and Worker tests and 18 Firebase Auth and Firestore emulator tests passed |
| Bundle verification | Nine compiled workerd route checks passed. The dry run built a 104.63 KiB Worker, 27.00 KiB gzip, with 46 static assets. The scan found zero credential or private-runner matches across 91 files. |
| Live Firestore preflight | The existing owner list, cursor, and count queries passed. The enabled-wallet count also passed at the snapshot timestamp returned by the total count. |

The checks before and after deployment verified four encrypted bindings and zero paid Cloudflare subscriptions. The Phase 5 version remains available for rollback with `npm.cmd exec -- wrangler rollback d83b2fd5-5a99-4ea0-9bda-d95304195542 --config wrangler.savi-dev.jsonc`. Deployment preserved the existing Firestore rules and indexes.

## Live validation

The runner authenticated the dedicated verified administrator and normal accounts before writing. It verified that the normal test account had no wallets, profile, or relevant rate-limit records. All live profile values use synthetic contact information. The test manifest and runner remain in ignored local directories.

| Check | Result |
| --- | --- |
| Empty profile and eligibility | A verified account without a wallet received its empty profile and HTTP 403 `PROFILE_INELIGIBLE` on save. A single disabled activated wallet still qualified. |
| Active release and authorization | Anonymous profile requests returned 401, unverified requests returned 403, and a foreign UID in the query or request body returned 400. The administrator received 403 when requesting the customer's wallet detail and could read only the administrator account's own profile through the customer endpoint. |
| Administrator and activation regression | The administrator read Firestore-backed statistics, generated 13 isolated wallets, and issued test PINs. The verified normal user received 403 from administrator health and statistics, received 422 on a wrong PIN, and then activated all 13 wallets. A new PIN request for a consumed wallet returned 409. |
| Live queries | The populated overview returned 13 owned wallets, 12 enabled, one disabled, and a bounded preview of four. Cursor pagination returned 12 then one and matched the exact test wallet set. The Firestore enabled count also returned 12. The existing indexes supported all exercised queries. |
| Personal and recovery edits | The owner created one account-level profile and independently saved contact details, a social link, HTTPS website, recovery contacts, and an Arabic reward. The Worker normalized the international phone and website and rejected malformed contact details, unsafe URLs, lookalike social hosts, and extra ownership fields. The auth email was absent from saved data. |
| Direct Firestore access | Anonymous, verified normal, and verified administrator client tokens each received HTTP 403 on direct profile reads and writes. |
| Concurrency | Two same-section requests using the same version returned 200 and 409, and the winning value remained stored. Two concurrent updates to separate sections returned 200 and preserved both changes. A stale version returned 409 and a fresh owner read returned the current saved profile. |
| Deployed browser | All seven protected routes passed in Chromium using the dedicated email/password account. The browser returned to the intended route after sign-in, showed saved details after reload, recovered the latest version after a stale UI save, and kept the personal and recovery previews separate. It displayed HTML-like text as text and decoded and copied the permanent development QR URL. English LTR and Arabic RTL fit a 320 px viewport. |
| Clearing fields and persistent limits | The owner cleared the contact email, website, social links, recovery WhatsApp, and reward without erasing either section's other values. Twelve accepted saves committed in one window. After a fresh sign-in, three further requests received 429 with `Retry-After`. Firestore confirmed that the profile and the rate-limit record held their previous values after the rejections. |
| Final authoritative reads | Firestore returned one UID-keyed profile, preserved `createdAt`, and advanced the server-generated `updatedAt`. All 13 wallet documents and their update timestamps matched the pre-edit snapshots. Anonymous enabled and disabled card responses contained only `state`. |

An early negative request returned 404 shortly after rollout. Focused follow-up requests and the completed run returned the expected 400 for both foreign-UID selectors. The cause of the early response was unverified. That attempt stopped before creating any records. Its three tracked baseline paths were absent.

## Cloudflare measurements

The timed request series ran from 19:39 to 19:42 Cairo time on 2026-12-01. CPU and wall time are Cloudflare Workers GraphQL Analytics values in milliseconds. The credentials available for validation received HTTP 403 from the per-invocation Observability API, so the report uses controlled windows from the adaptive GraphQL dataset. The confidence response supplies the retained sample size independently of the runner's request count. The profile-read window retained 14 observations and estimated 23 requests. The runner sent 16. P95 is shown for groups with at least 15 retained observations. [Workers analytics](https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-workers-metrics/), [Confidence intervals](https://developers.cloudflare.com/analytics/graphql-api/features/confidence-intervals/)

| Operation | HTTP | Requests / retained samples | CPU min / median / P95 / max (ms) | Median wall (ms) | Firestore calls on warm path |
| --- | ---: | ---: | --- | ---: | --- |
| `GET /api/me/profile` | 200 | 16 / 14 | 1.815 / 2.352 / — / 3.919 | 163.210 | 2 |
| `GET /api/me/profile?overview=1` (13 wallets) | 200 | 16 / 16 | 2.763 / 3.934 / 5.545 / 5.545 | 892.730 | 4 |
| `GET /api/me/wallets` (first page) | 200 | 16 / 15 | 1.966 / 2.543 / 11.214 / 11.214 | 741.676 | 2 |
| `GET /api/me/wallets/:publicId` | 200 | 16 / 16 | 1.189 / 1.479 / 2.361 / 2.361 | 146.322 | 1 |
| `PATCH /api/me/profile/personal` (first save) | 200 | 1 / 1 | 7.708 / 7.708 / — / 7.708 | 1,469.425 | 4 |
| `PATCH /api/me/profile/personal` (existing profile) | 200 | 6 / 6 | 4.120 / 4.731 / — / 11.278 | 1,499.040 | 4 |
| `PATCH /api/me/profile/recovery` | 200 | 6 / 6 | 3.298 / 3.416 / — / 3.929 | 890.650 | 4 |
| Parallel same-section save, successful | 200 | 1 / 1 | 6.077 / 6.077 / — / 6.077 | 647.715 | 4 observed |
| Parallel same-section save, version conflict | 409 | 1 / 1 | 11.671 / 11.671 / — / 11.671 | 944.987 | 4 observed, including rollback |
| Parallel independent sections and verification read | 200 | 3 / 3 | 2.521 / 6.524 / — / 12.795 | 1,494.607 | 10 combined upstream calls |
| Personal save at persistent rate limit | 429 | 3 / 3 | 4.104 / 5.358 / — / 5.802 | 614.659 | 4, including rollback |

The runner sent 87 requests in the timed series. The three timed anonymous requests returned 401, with no retained Cloudflare observations in that window. The separate parallel-sections window includes the owner's follow-up read. The maximum in that group has no per-endpoint attribution. The wallet-list window recorded as much as 8.953 ms of separate startup CPU. Steady authenticated route medians ranged from 1.479 to 4.731 ms. The first profile write used 7.708 ms CPU. The wallet list, personal update, and concurrency observations over 10 ms show limited headroom under the Workers Free CPU budget. [Workers Free limits](https://developers.cloudflare.com/workers/platform/limits/)

Across the full run window, Cloudflare retained 165 observations with an estimated 174 invocations. It reported zero CPU or memory limit failures, zero HTTP 5xx responses, and zero client disconnects. Peak observed CPU was 12.795 ms in the mixed concurrency window. The measured release supports continued development on Workers Free and Firebase Spark. The over-budget observations remain a performance risk under concurrency and cold execution.

## Scoped cleanup

The runner checked the test owner, unique profile and batch markers, and Firestore update times before deleting records. It removed 13 wallets, 13 activation secrets, three generation receipts, three rate-limit documents, and one temporary profile. It verified absence across 58 Firestore paths. The run-created unverified Auth account was deleted and its subsequent token lookup failed. Founder demonstration wallets, existing profiles, the dedicated accounts, and administrator documents were preserved.

A separate post-cleanup check authenticated both dedicated accounts, verified the normal account's zero-wallet count and missing profile and test rate records, and confirmed that the Phase 6 Worker still served 100% of traffic with the Phase 5 rollback option and all encrypted bindings.

## Readiness

Phase 6 remote development validation passed. The current indexes supported the live customer queries. The remaining performance limitations are the observed CPU overruns, smaller save sample groups, and the lack of per-invocation data from the Observability API. Separate founder approval is required to begin Phase 7. Full CSP enforcement, Firebase ID token revocation and disabled-account validation, and the account data-removal procedure remain mandatory before production.
