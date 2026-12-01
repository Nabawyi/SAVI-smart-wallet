# Phase 5 remote validation

## Deployment and preflight

The founder authorized development deployment and isolated live validation on 2026-12-01. Wrangler deployed Phase 5 using `wrangler.savi-dev.jsonc` to [savi-dev.savi-smart-platform.workers.dev](https://savi-dev.savi-smart-platform.workers.dev). The approved Firebase development project is `savi-smart-platform`, database `(default)`, on Spark. The Cloudflare account had no paid subscriptions in the preflight.

| Item | Result |
| --- | --- |
| Initial Phase 5 Worker version | `9c10786e-9143-4e25-8683-c8be43c25955` |
| Corrected Phase 5 Worker version | `d83b2fd5-5a99-4ea0-9bda-d95304195542`, confirmed at 100% traffic with all four encrypted bindings |
| Phase 4 rollback version | `a402f752-f97a-4ca9-8c8e-4f9c024103e6` |
| TypeScript and builds | TypeScript, production build, and development build passed |
| Browser and Worker regression | 24 passed after the contention correction |
| Firebase emulator regression | 14 passed in `demo-savi` |
| Local workerd | Six compiled route checks passed |
| Wrangler dry run and secret scan | The corrected bundle passed at 92.94 KiB, 23.91 KiB compressed. The 35-file scan found no credentials, private files, or runner material. |
| Firestore query preflight | The owner and lifecycle equality query, its cursor form, and the aggregation all succeeded against live Firestore. The five pre-existing composite indexes and restrictive rules were preserved. |

The rollback command is `npm.cmd exec -- wrangler rollback a402f752-f97a-4ca9-8c8e-4f9c024103e6 --config wrangler.savi-dev.jsonc`. The deployment used the existing Worker secret bindings.

## Live functionality and privacy

The approved disposable administrator and normal user were verified against the live API before the runner created any wallets. The administrator received HTTP 200 from health and statistics. The verified normal account received HTTP 403 on those administrator routes. Chromium rendered the deployed administrator dashboard and opened the wallet list.

| Check | Live result |
| --- | --- |
| Public health and card state | Health returned HTTP 200. Activated and disabled public cards exposed only their state. |
| Email/password continuation and lost response | Chromium signed in from the scanned-card flow and returned to the intended wallet. The harness forwarded the activation to the deployed Worker, received success, and dropped the response before handing it back to the page. The browser recovered through the owner status request, issued one POST in total, and rendered My Wallets and the confirmation after reload. |
| Google sign-in | The founder confirmed live Google authentication continuation on the deployed Phase 5 application. The automated live checks used disposable email/password accounts. A separate Google-provider check passed in the emulator. |
| Activation and timestamps | All 16 timed requests activated distinct wallets. One used a PIN starting with zero. Firestore confirmed a single owner, Personal Mode, consumed PIN state, an empty verifier, and matching activation and consumption timestamps. |
| Invalid PIN and eligibility | A different wallet's PIN and a superseded PIN returned 422. The replacement activated the intended wallet. Unissued, disabled, and missing wallets returned 409, a malformed ID returned 400, and the unsigned request returned 401. |
| Unverified account | The run-created Firebase Auth account received 403 on submit, status, and wallet-list requests. The runner deleted the temporary account and verified it was absent. |
| Owner queries and cross-account isolation | The normal account's list returned 18 isolated owned wallets across two pages. The administrator's customer list excluded them and its private-detail request received 403. The owner-only receipt returned `activated`, and the other account saw only `claimed`. An attempted use of the consumed PIN by the other account returned 409. |
| Administrator wallet lifecycle | Aggregate counts changed by the expected amounts. Wallet details showed the matching activation timestamp and consumed PIN. Issuing another PIN for the activated wallet returned 409. |
| Owner replay | All 16 repeat POSTs returned 200. Firestore still held the original activation and consumption timestamps. |
| Direct Firestore authorization | Anonymous and signed-in direct reads and preconditioned writes returned 403. |
| Failed live Firestore commit | A private test transaction containing an impossible update returned 404 `NOT_FOUND`. Follow-up reads found that neither the valid wallet update nor any other change had committed. |

## Contention regression found during validation

The initial release returned HTTP 503 from administrator PIN regeneration when it raced with an activation. A retry on a new test wallet reproduced the 503 and confirmed that activation alone committed, with one owner and one consumption. Sanitized Worker diagnostics recorded an upstream Firestore HTTP 409 without a decoded canonical status. A private controlled `batchGet` on a closed Firestore transaction reproduced the HTTP 409 and showed `ABORTED` inside an array-wrapped error.

The REST client now recognizes Firestore errors in both unary and streamed responses. An aborted transaction follows the existing three-attempt retry policy and reads the current wallet state again. The regression test also covers an error after a partial streamed result. Authentication, transaction boundaries, and the Firestore rules remain in force. [Firestore REST errors](https://firebase.google.com/docs/firestore/use-rest-api)

A private integration check used the corrected source with live Firestore and forced a real streamed `ABORTED` on each of three attempts. The client stopped at the retry limit. The isolated wallet retained its original availability and timestamps, and no activation secret or claim was written. A separate forced retry control had already verified the same limit for unary commit errors.

## Corrected release concurrency and rate limits

The corrected release repeated the signed browser, activation, eligibility, owner query, and privacy checks above. Its live concurrency results were:

| Overlap | Live result on the corrected release |
| --- | --- |
| Two verified accounts claim the same wallet | Three pairs each returned one 200 and one 409. Firestore recorded only one owner and one consumption per wallet. |
| Duplicate requests from the same account | Both returned 200 for one committed claim. The wallet and activation secret shared one timestamp. |
| Activation versus administrator regeneration | Activation returned 200. Regeneration returned 409. Firestore retained PIN version 1 with one owner and one consumption. This is the same race that previously produced 503. |
| Activation versus administrator disabling | Activation and disabling returned 200. Firestore showed the wallet still owned and the PIN consumed, with availability disabled. The public response showed only the disabled state. A wallet disabled before the claim returned 409. |
| Parallel incorrect PINs | The two requests returned 422 and 429. The wallet counter reached exactly five, with a positive retry time. A different verified account using the freshly regenerated PIN still received 429 while the wallet was locked. |
| Account limit | Failures across different wallets persisted in Firestore and locked the account at ten. Signing in again did not clear it. The other verified account could still activate an eligible wallet. |

## Initial release Cloudflare invocation measurements

Cloudflare Workers GraphQL Analytics supplied CPU and wall times for dedicated invocation windows between 05:38 and 05:41 Cairo time. CPU and wall times below are in milliseconds. The runner sent 16 requests per main series. The adaptive dataset returned 15 of the rejected requests and all other timed main requests. The P95s describe these samples. The small concurrency groups have no reported P95. [Cloudflare Workers GraphQL Analytics](https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-workers-metrics/)

| Operation | HTTP | Requests / samples | CPU min / median / P95 / max | Wall median | Firestore requests with warm credentials |
| --- | ---: | ---: | ---: | ---: | --- |
| Public card lookup | 200 | 16 / 16 | 0.648 / 0.823 / 1.023 / 1.023 | 142.605 | 1 |
| Authenticated wallet list with count | 200 | 16 / 16 | 1.289 / 1.596 / 2.697 / 2.697 | 690.557 | 2 |
| Authenticated wallet detail | 200 | 16 / 16 | 0.778 / 1.088 / 1.447 / 1.447 | 148.717 | 1 |
| Successful activation | 200 | 16 / 16 | 2.030 / 2.317 / 3.697 / 3.697 | 718.403 | 3 |
| Rejected activation of unissued wallet | 409 | 16 / 15 | 1.704 / 1.992 / 2.442 / 2.442 | 506.527 | 3 |
| Idempotent owner retry | 200 | 16 / 16 | 1.522 / 1.887 / 2.644 / 2.644 | 684.198 | 3 |
| Different-account race, winning request | 200 | 3 / 3 | 2.171 / 2.752 / — / 2.798 | 884.021 | 3 observed per request |
| Different-account race, losing request | 409 | 3 / 3 | 2.592 / 4.155 / — / 5.866 | 1,653.135 | 5 upstream requests per invocation on average |
| Same-account race | 200 | 2 / 2 | 2.530 / 2.530 / — / 3.852 | 871.573 | 3 observed per request |

The full primary validation window recorded 194 Worker invocations with no CPU- or memory-limit failures. The highest recorded invocation CPU was 8.350 ms. Three invocations were classified as client disconnects outside the timed series. Their CPU was 0.867–1.166 ms and their cause was unverified. One separate regeneration request returned application HTTP 503 with 4.366 ms CPU and 1,525.302 ms wall time. Cloudflare classified that request as a completed invocation. [Workers Free limits](https://developers.cloudflare.com/workers/platform/limits/)

## Corrected release Cloudflare invocation measurements

The runner repeated the same controlled series on the corrected version between 05:49 and 05:53 Cairo time. Fourteen of 16 successful activations appeared in the adaptive timing dataset. All 16 returned HTTP 200 to the client. The table omits the P95 for groups smaller than 15 observations.

| Operation | HTTP | Requests / samples | CPU min / median / P95 / max (ms) | Wall median (ms) | Firestore requests with warm credentials |
| --- | ---: | ---: | --- | ---: | --- |
| Public card lookup | 200 | 16 / 16 | 0.585 / 0.722 / 1.199 / 1.199 | 139.883 | 1 |
| Authenticated wallet list with count | 200 | 16 / 16 | 1.498 / 1.786 / 2.759 / 2.759 | 691.929 | 2 |
| Authenticated wallet detail | 200 | 16 / 16 | 0.755 / 0.953 / 1.533 / 1.533 | 198.826 | 1 |
| Successful activation | 200 | 16 / 14 | 1.620 / 2.049 / — / 4.038 | 712.856 | 3 |
| Rejected activation of an unissued wallet | 409 | 16 / 16 | 1.985 / 2.139 / 2.977 / 2.977 | 451.689 | 3 |
| Idempotent owner retry | 200 | 16 / 16 | 2.419 / 2.765 / 3.440 / 3.440 | 924.681 | 3 |
| Different-account race, winning request | 200 | 3 / 3 | 2.190 / 2.517 / — / 2.608 | 454.203 | 3 observed per request |
| Different-account race, losing request | 409 | 3 / 3 | 2.445 / 3.053 / — / 3.795 | 999.631 | 3 observed per request |
| Same-account race | 200 | 2 / 2 | 2.304 / 2.304 / — / 5.095 | 721.235 | 3 on the uncontended path. Cloudflare recorded 9 upstream requests across the pair. |
| Parallel incorrect PIN, rejected | 422 | 1 / 1 | 2.905 / 2.905 / — / 2.905 | 440.944 | 3 |
| Parallel incorrect PIN, lock triggered | 429 | 1 / 1 | 2.792 / 2.792 / — / 2.792 | 853.837 | 3 |

The full corrected-release window recorded 208 invocations, zero resource-limit failures, zero HTTP 5xx responses, and two client disconnects. The disconnects occurred in one setup time bucket outside the timed series. Their CPU times were 0.472 and 0.832 ms. The browser action that triggered them is unverified.

The 161 HTTP 200 samples had a 2.304 ms CPU median and a 4.352 ms P95. The 11.938 ms maximum came from a successful setup invocation outside the timed series. It used five upstream requests and 1,622.893 ms wall time. Cloudflare also recorded 6.478 ms of separate isolate-start CPU in that invocation. The sample lacks an attributable endpoint. The timed workflow maximum was 5.095 ms. The results support continued development on Workers Free, with occasional CPU overruns still a headroom risk under the 10 ms budget. [Workers Free limits](https://developers.cloudflare.com/workers/platform/limits/)

## Scoped test-data cleanup

The private runner verified the batch receipt, run label, and allowed owner for each wallet before deletion. It deleted with Firestore update-time preconditions and re-read every tracked path. The dedicated account rate-limit records were absent before the runs that used them.

| Run | Wallets | Activation secrets | Rate-limit records | Generation receipts | Follow-up paths verified absent |
| --- | ---: | ---: | ---: | ---: | ---: |
| Initial release | 35 | 34 | 4 | 7 | 149 |
| Supplemental concurrency and limits | 11 | 10 | 8 | 3 | 49 |
| Error-envelope diagnosis | 1 | 0 | 0 | 1 | 5 |
| Corrected client forced-retry check | 1 | 0 | 0 | 1 | 5 |
| Corrected release | 35 | 34 | 9 | 7 | 149 |
| Total | 83 | 78 | 21 | 19 | 357 |

Both run-created unverified Auth accounts were deleted and verified absent. The founder's demonstration wallets, the dedicated accounts, and administrator documents were preserved.

## Founder acceptance

On 2026-12-01, the founder confirmed all 18 manual checks passed on the deployed SAVI development application. These are the founder's manual results. The automated and measured results appear in the preceding sections.

| Area | Founder-confirmed checks | Passed |
| --- | --- | ---: |
| Wallet setup | Development wallet generation, activation PIN issuance, mobile QR scanning, activation interface | 4 |
| Authentication | Email authentication, Google authentication continuation | 2 |
| Activation and lifecycle | Incorrect PIN rejection, correct PIN acceptance, activation success confirmation, administrator lifecycle synchronization, PIN consumed status, PIN issuance rejection for activated wallets, disabled wallet activation rejection | 7 |
| Ownership | Wallet appearance in My Wallets, cross-account ownership protection, multiple wallets under one account | 3 |
| Language and layout | Arabic and English interfaces, mobile responsiveness | 2 |
| Total | | 18 |

## Final technical review

The final review matched the acceptance checklist to the existing isolated-run results. Live Firestore owner queries and pagination, concurrent claims, both administrator races, persistent rate limits, failed-commit rollback, lost-response recovery, and verified cleanup are covered by the recorded checks. The review used that evidence and required no new test records.

The read-only closeout check confirmed the corrected version at 100% traffic, the Phase 4 rollback version in deployment history, and a healthy public endpoint.

Cloudflare's actual CPU and wall-time samples support continued development on Workers Free with Firebase Spark. The timed workflows remained within the 10 ms CPU budget. The successful 11.938 ms setup invocation remains a headroom risk. [Workers Free limits](https://developers.cloudflare.com/workers/platform/limits/)

Phase 5 development acceptance is complete. Phase 6 can begin after explicit founder approval. Full CSP enforcement and Firebase ID token revocation validation remain mandatory before production.

The deployment follow-up changed `worker/src/firebase/client.ts`, added the streamed-error regression in `tests/secure-api.spec.ts`, and updated the Phase 5 documentation and progress log. The private validation runner and manifests are ignored by Git.
