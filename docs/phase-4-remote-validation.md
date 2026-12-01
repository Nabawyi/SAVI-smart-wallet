# Phase 4 remote validation

## Deployment

| Item | Result |
| --- | --- |
| Site | [savi-dev.savi-smart-platform.workers.dev](https://savi-dev.savi-smart-platform.workers.dev) |
| Cloudflare | Existing `savi-dev` Worker on Workers Free, using `wrangler.savi-dev.jsonc` |
| Active version | `a402f752-f97a-4ca9-8c8e-4f9c024103e6` at 100% traffic |
| Rollback version | `0a737e5f-c211-48fa-b4d2-3f5cfebabe5e`, confirmed available |
| Worker secrets | All four existing encrypted bindings remained present after deployment. |
| Firebase | Spark project `savi-smart-platform`, Standard database `(default)` |
| Build | TypeScript, production build, development build, Wrangler dry run, and 35-file upload scan passed. |

To revert the Worker if needed, run `npm.cmd exec -- wrangler rollback 0a737e5f-c211-48fa-b4d2-3f5cfebabe5e --config wrangler.savi-dev.jsonc`. The indexes can remain available if the Worker rolls back. [Cloudflare Worker rollback](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)

## Firestore indexes

Added five collection-scope wallet indexes in Firebase Console. A subsequent Firestore response matched all five definitions in `firestore.indexes.json` and reported them `READY`. Each index has its leading equality field in ascending order and `createdAt` and `__name__` in descending order.

| Leading field | Index state | Bounded indexed Firestore REST query |
| --- | --- | --- |
| `batchId` | READY | HTTP 200 |
| `lifecycleStatus` | READY | HTTP 200 |
| `mode` | READY | HTTP 200 |
| `isEnabled` | READY | HTTP 200 |
| `pinStatus` | READY | HTTP 200 |

The index changes were additive. The database’s security rules and automatic index settings were untouched.

## Founder acceptance

The founder reported 15 of 15 manual checks passed on the deployed development site.

| # | Manual check | Result |
| ---: | --- | --- |
| 1 | Administrator dashboard and statistics | Pass |
| 2 | Single-wallet generation | Pass |
| 3 | Actual QR preview | Pass |
| 4 | Mobile camera QR scanning | Pass |
| 5 | Public card navigation | Pass |
| 6 | PNG export | Pass |
| 7 | SVG export | Pass |
| 8 | PDF export | Pass |
| 9 | Activation PIN issuance | Pass |
| 10 | WhatsApp activation message | Pass |
| 11 | PIN regeneration | Pass |
| 12 | Wallet disabling and enabling | Pass |
| 13 | Batch generation of 10 wallets | Pass |
| 14 | ZIP export | Pass |
| 15 | Arabic and English interfaces | Pass |

## Live functional and security checks

| Check | Result |
| --- | --- |
| Public health | 15 of 15 HTTP 200 |
| Public card lookup for a valid-format missing ID | 15 of 15 HTTP 404 `NOT_FOUND` |
| Signed-out and malformed bearer requests | 18 of 18 HTTP 401 `UNAUTHORIZED`, covering `/api/me` and all administrator routes |
| Direct signed-out Firestore access | Both the read and a write with a precondition that prevented creation returned HTTP 403 `PERMISSION_DENIED`. |
| Firebase Authorized Domain | The live Firebase Auth configuration included the deployed hostname. |
| Anonymous deployed browser | The administrator generation deep link redirected to sign-in. The public card SPA rendered the real API’s missing-card state. English LTR and Arabic RTL fit a 320 px viewport. |
| Authorized administrator | On the current release, the private runner verified the disposable administrator's email and role through `GET /api/me` before any write. All 20 controlled administrator health requests returned HTTP 200 with Firestore reachable, confirming the Worker could read the administrator record with service-account OAuth. |
| Verified normal user | Before any write, `GET /api/me` confirmed a different verified account with `isAdmin: false`. This account received HTTP 403 `FORBIDDEN` across all eight administrator routes, including five health checks. |
| Live wallet creation and batch generation | Two concurrent requests with the same request ID returned HTTP 200 and identical five-wallet IDs. The persisted receipt matched both responses. The separate 100-wallet batch committed in 20 five-wallet chunks. The filtered, paginated read returned exactly the same 100 distinct IDs with the test-run label. |
| PIN security and concurrency | Concurrent issuance and concurrent regeneration each returned one HTTP 200 and one HTTP 409. The winning version advanced from 1 to 2 on regeneration. A subsequent request for version 1 returned HTTP 409 and left the current verifier unchanged. The runner verified in memory that the verifier changed, the stored activation secret lacked both plaintext values, and the wallet detail and list returned no private PIN fields. The emulator covers the regeneration limit. Customer PIN submission belongs to Phase 5. |
| Test record cleanup | Deleted 105 isolated wallets, 21 generation receipts, one activation secret, and one rate-limit record. Re-read 336 exact document paths and verified all were absent. Scoped ownership checks and Firestore update-time preconditions protected records outside the run. Founder demonstration records were preserved. |

## Cloudflare invocation measurements

Cloudflare Workers GraphQL Analytics reported the following from separate controlled request windows on 2026-11-30. CPU and wall time are platform measurements in milliseconds. Cloudflare’s adaptive dataset can return a lower count than the HTTP client.

| Invocation set | Cloudflare samples / client requests | HTTP | CPU min / median / P95 / max (ms) | Wall min / median / P95 / max (ms) | Runtime errors |
| --- | ---: | ---: | --- | --- | ---: |
| `GET /api/health` | 15 / 15 | 200 | 0.286 / 0.323 / 1.076 / 1.076 | 0.693 / 0.792 / 2.471 / 2.471 | 0 |
| `GET /api/cards/:id` with a missing wallet | 14 / 15 | 404 | 1.324 / 1.646 / 11.879 / 11.879 | 160.932 / 258.115 / 712.474 / 712.474 | 0 |
| Missing or malformed bearer tokens | 18 / 18 | 401 | 0.401 / 0.511 / 0.736 / 0.736 | 0.863 / 1.054 / 1.651 / 1.651 | 0 |
| `GET /api/cards/:id` repeat, missing wallet | 15 / 15 | 404 | 0.701 / 1.129 / 2.993 / 2.993 | 159.539 / 227.220 / 294.835 / 294.835 | 0 |

The first missing-card sample had two upstream requests, 11.879 ms CPU, and 430.595 ms wall time. A single-sample time bucket isolates that result. The code path makes one Firestore read and acquires a service-account OAuth token when the cache is empty. The repeat batch used exactly one upstream request per invocation, with a 2.993 ms CPU maximum. Cloudflare reported zero isolate-start CPU and no CPU or memory limit failures in the controlled samples. The first request succeeded above the 10 ms Workers Free target. The sample does not establish headroom for authenticated requests or the 100-wallet batch. The P95 for the 14 observed initial card requests equals the maximum and should be treated as exploratory. [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Workers GraphQL Analytics](https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-workers-metrics/)

### Founder acceptance traffic

Cloudflare Observability showed the following rounded values for completed invocations during the founder’s activity from 19:42 to 19:48 Cairo time on 2026-11-30. Each row has too few samples for a meaningful per-endpoint P95.

| Endpoint | Completed samples | CPU range (ms) | Wall range (ms) |
| --- | ---: | ---: | ---: |
| `GET /api/admin/health` | 1 | 7 | 297 |
| `GET /api/admin/stats` | 1 | 4 | 1,130 |
| `GET /api/admin/wallets` | 2 | 2 | 308–1,120 |
| `GET /api/admin/wallets/:id` | 2 | 2–10 | 299–1,210 |
| `POST /api/admin/wallets/generate` | 3 | 3–6 | 520–1,210 |
| `POST /api/admin/wallets/:id/generate-pin` | 1 | 7 | 2,190 |
| `POST /api/admin/wallets/:id/regenerate-pin` | 1 | 7 | 2,160 |
| `PATCH /api/admin/wallets/:id/availability` | 2 | 4–10 | 1,440–1,870 |
| `GET /api/cards/:id` | 8 | 1–7 | 165–962 |

For the same window, Cloudflare GraphQL Analytics recorded 21 successful HTTP 200 invocations and two client disconnects. The 21 successful requests had exact aggregate CPU min / median / P95 / max of **1.035 / 4.518 / 10.007 / 10.126 ms** and wall min / median / P95 / max of **165.281 / 882.815 / 2,159.956 / 2,187.314 ms**. There were zero reported runtime errors and no CPU- or memory-limit outcomes. The two successful samples over 10 ms and the earlier 11.879 ms OAuth-cold sample leave limited evidence of CPU headroom.

These are historical acceptance measurements. The controlled authenticated series and 100-wallet batch on the same Phase 4 release are reported below. The original Phase 3 version has no attributable authenticated timings.

## Performance and security hardening review

Cloudflare Analytics and the recorded route log agree on the two highest successful authenticated requests in the founder acceptance window. The route mapping accounts for invocation duration between the Analytics start bucket and the timestamp in the route log.

| Endpoint | CPU (ms) | Wall (ms) | Upstream requests | Outcome |
| --- | ---: | ---: | ---: | --- |
| `GET /api/admin/wallets/:id` | 10.126 | 1,211.864 | 4 | HTTP 200. Cloudflare separately recorded 6.620 ms of isolate-start CPU. |
| `PATCH /api/admin/wallets/:id/availability` | 10.007 | 1,875.033 | 5 | HTTP 200. No isolate-start CPU was recorded. |
| `GET /api/cards/:id` for a missing wallet, earlier controlled run | 11.879 | 430.595 | 2 | Expected HTTP 404 after OAuth acquisition and a Firestore read. |

The detail route normally reads the administrator and wallet documents. Four upstream requests are consistent with an uncached signing-certificate fetch and OAuth exchange as well as those reads. The availability path normally makes four Firestore calls including the administrator lookup, transaction start, wallet read, and commit. The fifth call is visible in the aggregate count. Its individual purpose was unavailable in these metrics.

Cloudflare recorded both disconnects in the same one-second bucket with no HTTP response. The two invocations used 1.175 and 2.701 ms CPU and about 501–513 ms wall time. The corresponding dashboard entries were statistics and wallet list requests. The overview cancels pending requests when it unmounts. That behavior is consistent with the evidence, and the logs do not establish the browser action that caused the disconnects. Cloudflare categorized both as client disconnects and reported no resource-limit outcome. [Cloudflare invocation outcomes](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/)

### Worker code review

| Area | Finding |
| --- | --- |
| Firebase ID token verification | Each protected request verifies the signature and claims. The Worker caches Google's certificates according to response freshness and reuses imported RSA keys within the cache lifetime. Refresh and isolate startup can require new imports. The source does not reuse authorization results. |
| Service-account OAuth | Each isolate reuses the imported signing key and an unexpired OAuth token. The Firestore client refreshes once on an upstream HTTP 401. The earlier public-card run shows the first exchange increasing request count from one to two and coinciding with the CPU outlier. |
| PIN operations | PIN issuance and regeneration import the HMAC key per operation. Conflicting transactions retry at most three times, and new PIN versions prevent competing writes with a stale version. Observed founder issuance and regeneration took several upstream calls and about 2.2 seconds wall time. The measurements do not isolate HMAC import CPU. |
| Administrator and dashboard reads | The authoritative administrator document is checked on each protected request. The dashboard uses six count aggregations and a bounded recent list. No observed timing supports replacing the administrator check with cached privileges. |
| Batch generation and Firestore serialization | Generation uses create-only five-wallet commits and a durable idempotency receipt. The Firestore client serializes bounded requests and decodes bounded result sets. API responses use explicit field allowlists. An authenticated retry can serialize again after upstream token rejection. No sampled invocation isolates serialization as a hotspot. |
| Request parsing and Worker dependencies | The router checks the method and authorizes admin operations before parsing mutation JSON. The Worker bundle excludes the browser QR and export libraries. The isolate-start sample identifies additional startup cost. It does not attribute that cost to an individual dependency. |

The founder window’s mixed-traffic median of 4.518 ms satisfies the under-5 ms target for that aggregate. It does not establish the authenticated-only median. Its P95 of 10.007 ms exceeds the engineering target of 8 ms, and the observed maxima leave limited headroom under the 10 ms Workers Free limit. No runtime CPU-limit errors were recorded in the reviewed samples. See [Firebase ID token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens) and [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/).

### Controlled live validation on 2026-12-01

The private runner exercised the active development release on Workers Free with the approved Firebase Spark project. Cloudflare GraphQL Analytics measured CPU and wall time in separate invocation windows between 04:38 and 04:42 Cairo time. Cloudflare's adaptive sample count can differ from the number of checked HTTP responses. Dashes indicate that the sample is too small to report a median or P95. Percentiles for the repeated series describe the observed development traffic.

| Invocation set | Cloudflare samples / requests | HTTP | CPU min / median / P95 / max (ms) | Wall min / median / P95 / max (ms) |
| --- | ---: | ---: | --- | --- |
| `GET /api/me` | 19 / 20 | 200 | 0.780 / 1.080 / 1.599 / 1.599 | 154.619 / 210.527 / 311.972 / 311.972 |
| `GET /api/admin/health` | 17 / 20 | 200 | 0.843 / 1.030 / 5.134 / 5.134 | 138.634 / 272.958 / 932.390 / 932.390 |
| `GET /api/admin/health`, verified normal user | 5 / 5 | 403 | 1.022 / 1.201 / — / 6.309 | 148.883 / 302.920 / — / 862.693 |
| `GET /api/admin/stats` | 14 / 15 | 200 | 2.268 / 2.652 / 3.090 / 3.090 | 404.579 / 834.757 / 938.153 / 938.153 |
| `GET /api/admin/wallets`, filtered | 15 / 15 | 200 | 1.350 / 1.664 / 2.822 / 2.822 | 258.137 / 279.404 / 295.746 / 295.746 |
| `GET /api/admin/wallets/:id` | 15 / 15 | 200 | 1.230 / 1.441 / 1.756 / 1.756 | 678.312 / 687.808 / 853.591 / 853.591 |
| `GET /api/cards/:id`, unactivated wallet | 15 / 15 | 200 | 0.648 / 0.884 / 1.139 / 1.139 | 122.872 / 125.855 / 149.300 / 149.300 |
| `PATCH /api/admin/wallets/:id/availability` | 8 / 12 | 200 | 2.426 / 2.755 / — / 3.730 | 694.931 / 1,416.672 / — / 1,561.225 |
| `POST /api/admin/wallets/generate`, 100 wallets in five-wallet chunks | 20 / 20 | 200 | 1.841 / 2.026 / 2.608 / 2.987 | 416.150 / 453.185 / 990.118 / 993.673 |
| `POST /api/admin/wallets/generate`, concurrent replay | 2 / 2 | 200 | 3.272 / — / — / 12.619 | 909.224 / — / — / 1,036.401 |

Cloudflare recorded both invocations for each PIN race. Issuance took 5.582 ms CPU and 2,281.148 ms wall for the HTTP 200 and 7.005 ms CPU and 3,055.968 ms wall for the HTTP 409. Regeneration took 5.852 ms CPU and 2,291.470 ms wall for the HTTP 200 and 7.616 ms CPU and 3,134.147 ms wall for the HTTP 409. Each pair is too small to establish a PIN latency percentile. The conflict requests used three more upstream calls than the successful request in each pair, consistent with the transaction conflict handling path.

The 100-wallet request sequence took 16.5 seconds on the runner, including the deliberate 175 ms spacing between requests. Cloudflare measured each chunk separately. It recorded three upstream calls per chunk and zero isolate-start CPU in the batch window. The highest CPU in the final run was the 12.619 ms successful generation invocation in the two-request replay test. Cloudflare also reported 7.040 ms of separate isolate-start CPU in that window and seven upstream requests across the pair. The metrics resolve CPU at the invocation level.

The repeated authenticated series met the under-5 ms median CPU target and the under-8 ms P95 target where reported. Both successful PIN mutations exceeded 5 ms in their single measured samples. The 12.619 ms replay leaves cold/concurrent headroom unproven under the Workers Free 10 ms budget. The successful observed run supports continued development on Workers Free and Firebase Spark. The deployed Worker already reuses Firebase certificate keys and service-account signing keys and access tokens when cached. These measurements did not isolate a safe optimization, so the Worker and deployment were kept at the measured version.

Across the full validation window, Cloudflare reported 153 invocations with successful runtime outcomes. These included 138 HTTP 200 responses, 12 expected HTTP 403 responses, and three expected HTTP 409 responses. Cloudflare reported zero runtime errors, client disconnects, CPU-limit outcomes, or memory-limit outcomes in this window. The 138 HTTP 200 samples include both authenticated and public traffic. Their combined CPU median was 1.599 ms and P95 was 3.622 ms. Their combined wall-time median was 416.661 ms and P95 was 1,416.672 ms.

Local validation passed TypeScript, production and development builds, 22 browser and Worker tests, seven Firebase emulator tests, and a Wrangler deployment dry run. The private runner and its disposable account file are ignored by Git.

## Phase status

Phase 4 founder acceptance and the outstanding development validation are complete. The current deployment passed the controlled authentication, authorization, PIN concurrency, 100-wallet load, and cleanup checks. The Worker remained on Workers Free, and Firestore remained on Spark with all five required indexes READY. The concurrent generation CPU outlier and limited PIN sample sizes remain performance risks.

Phase 5 is pending explicit founder approval. Full CSP enforcement and Firebase token revocation validation remain mandatory before production.
