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

After separate approval, use a dedicated admin, two verified disposable owners and one disposable revocation account. Send one request per path, then up to 20 sequential samples per key route, then bursts of two and four with public reads and protected mutations. Use one five-wallet chunk. Cap the entire run at 200 API requests, concurrency four, 1,000 estimated reads and 100 writes including cleanup. Stop on any unexpected data mutation, repeated 5xx or resource failures, or the 75% daily warning. Track 429s, disconnects, errors, CPU, wall time, requests, observations and upstream counts. Aim for typical CPU median below 5 ms and P95 below 8 ms. Report P95 for at least 15 observations and reserve P99 for at least 100. Record GraphQL window attribution limitations when invocation telemetry returns 403. Retain run-scoped receipts and verify absence after cleanup. Phase 8 remote measurements await approval.
