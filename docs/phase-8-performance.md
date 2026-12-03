# Phase 8 capacity and performance

Historical Cloudflare CPU in milliseconds came from the deployed development releases. Phase 4 five-wallet generation had a 2.026 median and concurrent generation reached 12.619. Phase 6 dashboard median/P95 were 3.934/5.545, with a mixed peak of 12.795. Phase 7 Personal/Lost medians were 1.795/1.962 with median wall times of 740.569/732.106 ms. An unactivated window reached 16.367 and an unattributed successful request reached 22.521. Phase 7 had 184 observations and zero limit failures. These figures predate the fresh Auth lookup. [Phase 7 timing windows](phase-7-remote-validation.md#cloudflare-measurements)

Each protected request adds one Auth lookup with warm credentials. No user-state cache is used. The Worker shares a cached OAuth credential and imported signing key. Public cards retain zero Auth lookups and zero writes. Cache and authorization guarantees take precedence over CPU targets. Export code is loaded on demand. The current evidence cannot attribute the 22.521 ms sample to a particular dependency.

| Uncontended operation | Document operations to budget, excluding retries |
| --- | --- |
| Hidden, disabled, missing valid ID | 1 wallet read |
| Published Personal or Lost | 1 wallet + 1 masked profile read |
| Activation | Wallet, secret and 2 counters read. Successful claim writes wallet and secret. Wrong PIN may update counters and secret. |
| Dashboard | Profile, bounded wallet page plus total and enabled aggregates |
| Profile update | Eligibility query, profile and persistent limiter reads, up to 2 writes |
| Listing | Returned page plus lookahead document and optional aggregate |
| Mode/publication | 1 transactional read and at most 1 wallet write |
| Admin stats | Admin read and 6 aggregate queries |
| Generate five | Admin and receipt reads, 5 create-only wallets and 1 receipt on first success |
| Issue/regenerate PIN | Admin, wallet and secret reads. Regeneration also reads limiter. 2 or 3 writes. |

Firestore charges for document and applicable index-entry reads. Empty queries have minimum charges and aggregates incur index work. Retries add work. HTTP request counts cannot establish the bill. Planning for 5,000 published and 5,000 hidden scans uses about 15,000 reads before management operations. At 20,000 published and 10,000 hidden scans those reads alone consume the full 50,000 daily allowance. Reserve capacity for recovery and administrators. Inspect the Firebase usage console at 25,000/37,500/45,000 reads, 10,000/15,000/18,000 writes or deletes, and 0.5/0.75/0.9 GiB stored. These are manual 50/75/90% warning levels. [Firestore quotas](https://firebase.google.com/docs/firestore/quotas)

## Proposed remote test budget

After separate approval, use a dedicated admin, two verified disposable owners and one disposable revocation account. Send one request per path, then up to 20 sequential samples per key route, then bursts of two and four with public reads and protected mutations. Use one five-wallet chunk. Cap the entire run at 200 API requests, concurrency four, 1,000 estimated reads and 100 writes including cleanup. Stop on any unexpected data mutation, repeated 5xx or resource failures, or the 75% daily warning. Track 429s, disconnects, errors, CPU, wall time, requests, observations and upstream counts. Aim for typical CPU median below 5 ms and P95 below 8 ms. Report P95 for at least 15 observations and reserve P99 for at least 100. Record GraphQL window attribution limitations when invocation telemetry returns 403. Retain run-scoped receipts and verify absence after cleanup. The approved run and measured results follow below.

## Phase 8 development measurements

Cloudflare GraphQL returned adaptive execution metrics for controlled UTC windows on December 2. Times are milliseconds. “Sent” counts runner requests, “observed” is Cloudflare's sample size and “estimated” is Cloudflare's request estimate. Report P95 for at least 15 observations. A single observation gives no distribution. Exact invocation telemetry returned 403, so endpoint attribution uses time windows.

| Operation | Sent / observed / estimated | Median CPU | P95 CPU | Max CPU | Median wall |
| --- | ---: | ---: | ---: | ---: | ---: |
| Authenticated GET /api/me | 16 / 16 / 16 | 2.033 | 2.944 | 2.944 | 365.450 |
| GET /api/admin/health | 16 / 16 / 16 | 1.963 | 7.434 | 7.434 | 348.191 |
| Generate one wallet | 1 / 1 / 1 | 6.645 | — | 6.645 | 1192.037 |
| Issue PIN | 1 / 1 / 1 | 13.188 | — | 13.188 | 2672.174 |
| Activate | 1 / 1 / 1 | 5.931 | — | 5.931 | 1879.498 |
| Customer overview | 4 / 4 / 4 | 4.151 | — | 6.238 | 1126.706 |
| Personal profile save | 1 / 1 / 1 | 13.690 | — | 13.690 | 1623.631 |
| Recovery profile save | 1 / 1 / 1 | 15.642 | — | 15.642 | 1686.265 |
| Publish Personal Mode | 1 / 1 / 1 | 5.031 | — | 5.031 | 1091.114 |
| Public Personal Mode | 16 / 15 / 15 | 2.292 | 8.906 | 8.906 | 731.650 |
| Concurrent Lost card and account reads | 4 / 4 / 4 | 1.835 | — | 2.427 | 395.906 |
| Disabled card threshold series | 72 / 66 / 70 | 1.141 | 1.885 | 3.006 | 150.112 |

The two authenticated read series met the median <5 ms and P95 <8 ms engineering targets. Public Personal Mode exceeded the P95 target. Three individual successful mutations exceeded the 10 ms Workers Free CPU budget. A successful short development run cannot establish sustained headroom. The previous successful 22.521 ms Phase 7 peak remains unattributed.

The 16 account reads generated 32 upstream requests, consistent with one fresh account lookup and one Firestore read each. Administrator health generated 34 upstream calls for 16 requests. The 15 observed public Personal Mode requests generated 30 upstream calls, consistent with two Firestore reads each. The Worker serves anonymous card requests without an Auth lookup. Provider-only latency and the incremental CPU cost of revocation cannot be isolated from these aggregates. The Lost Mode mutation completed during hosted browser tests without an isolated timing window.

The primary run had 154 observations and 158 estimated invocations. Across the primary and supplemental time span, Cloudflare reported 180 observations, 184 estimated invocations, three HTTP 429, zero HTTP 5xx, zero resource failures and zero disconnects. The supplemental 429s came from persistent PIN and profile limits. The public edge series returned 200 throughout. [Release gates and test budget](phase-8-remote-validation.md)

## Phase 8.1 Cloudflare measurements

The December 3 UTC series for one disabled wallet ran from 02:27:01 through 02:27:33. Times below are Cloudflare execution measurements in milliseconds. The exact client ledger is separate from adaptive GraphQL observations and estimates. The rounded end of the analytics window overlaps the first protected control. This can contribute to the 200 aggregate. Per-invocation Observability returned HTTP 403.

| Result | Sent / observed / estimated | CPU min / P50 / P95 / max | Wall min / P50 / P95 / max | Estimated upstream fetches |
| --- | ---: | ---: | ---: | ---: |
| HTTP 200 in the disabled-card window | 61 / 58 / 62 | 0.673 / 1.054 / 1.543 / 1.957 | 122.925 / 191.080 / 710.509 / 807.729 | 63 |
| HTTP 429 in the disabled-card window | 2 / 2 / 2 | 0.335 / 0.335 / — / 0.368 | 0.624 / 0.624 / — / 0.721 | 0 |

The two platform observations for HTTP 429 match the two application responses and have zero upstream fetches. The Worker returns before Firestore on that path. The P50 for two observations is Cloudflare's reported quantile. There are too few rejected samples for a tail percentile. Dedicated latency figures for the malformed-ID and post-retry checks were unavailable.

Across the complete retest window, Cloudflare observed 66 invocations and estimated 70. All returned normal Worker execution outcomes. There were zero HTTP 5xx, resource-limit failures or disconnects. This test covered one location and a lightweight read path. It provides no fresh mutation headroom evidence. [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)

### Recovery profile save investigation

The existing HTTP 200 recovery save recorded 15.642 ms CPU, 1,686.265 ms wall time, zero reported startup CPU and five upstream subrequests. The code's normal sequence accounts for five calls: Firebase Auth account lookup, a Firestore wallet eligibility query, transaction start, batched profile and limiter reads, and the atomic commit. That count is consistent with an uncontended save. It cannot attribute CPU to any one operation. Recovery field parsing, transaction serialization and authorization also run in the invocation. Cloudflare excludes time spent waiting on network I/O from CPU. This single observation provides no basis to remove authorization checks, weaken transactions or change privacy. If another approved mutation series reproduces the overrun, compare warm and cold local CPU profiles before changing the code. [Cloudflare CPU and network wait definition](https://developers.cloudflare.com/workers/platform/limits/#cpu-time)

## Phase 8.2 performance review

| Evidence | Interpretation | Measurement before changing code |
| --- | --- | --- |
| Phase 7 maximum of 22.521 ms on a successful HTTP 200 | Endpoint and startup contribution are unknown. This predates Phase 8's authoritative account lookup. | Preserve as unattributed. A future approved benchmark should capture version, route class and startup CPU for the same samples. |
| Phase 8 recovery save at 15.642 ms CPU and 1,686.265 ms wall | One observation, reported startup CPU zero and five upstream calls. Auth lookup, eligibility, transaction handling and parsing occur in the same invocation. | Profile local recovery saves with synthetic snapshots. Compare time in payload validation, Firestore response decoding and commit serialization. Keep the transaction and persistent rate limit intact. |
| Startup on reads and mutations | Phase 7's unactivated-card window included a startup CPU maximum of 12.910 ms. Phase 8 admin health had a separate 7.182 ms startup maximum. Window maxima cannot pair startup and total CPU for an invocation. | Profile module initialization in fresh workerd processes and compare with warmed processes using identical data. Test isolating protected-only initialization from the public route only if the startup profile implicates it. |
| Authoritative Auth overhead | Sixteen account requests produced 32 upstream fetches, consistent with one account lookup and one admin-document read each. Aggregate wall time includes both. | Time certificate loading, OAuth exchange and account lookup separately in local controlled fixtures. Measure coalescing simultaneous cold certificate fetches/key imports and OAuth refreshes in one isolate. Keep per-request signature, authoritative account and role checks. |
| Concurrent operations | Phase 4 observed a 12.619 ms concurrent generation sample. Phase 8's four mixed read observations peaked at 2.427 ms. Neither gives a distribution for concurrent recovery saves. | Use 1/2/4 concurrent local calls with cold and warm caches. Record upstream counts, retries, P50/P95 CPU and wall time, and measure same-owner contention separately from unrelated accounts. Consider avoiding duplicate client fetches or redundant serialization if measurements justify it. |

The mixed-read retest and zero observed resource-limit failures establish bounded development behavior. Production headroom remains unverified against the 10 ms Workers Free CPU budget. Track platform startup CPU separately, and distinguish CPU from upstream wait and coordinator queueing. Use the existing median below 5 ms and P95 below 8 ms targets with adequate independent samples. Record failures, accepted over-budget samples, and actual resource use. New hosted performance runs require separate traffic approval. [Cloudflare CPU limits](https://developers.cloudflare.com/workers/platform/limits/#cpu-time)
