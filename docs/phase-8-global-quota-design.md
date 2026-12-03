# Phase 8.2 global Firestore quota design

**Decision proposed for founder review.** Keep the existing edge limiter. Before production, prototype one SQLite Durable Object per environment and Firestore database as a global admission budget for anonymous card reads. The coordinator would cap public read reservations across locations. The 10,000 authenticated allocation and 10,000 reserve would remain planning allocations until those consumers are measured and controlled. Production remains NO-GO.

## Firestore budget

| Proposed allocation | Read units | How to account for it |
| --- | ---: | --- |
| Anonymous card reads | 30,000 | Reserve before Firestore across all Cloudflare locations. |
| Authenticated customer and admin operations | 10,000 | Track eligibility, ownership and admin reads, transaction attempts, page lookahead and aggregates. Track writes and deletes against their own quotas. |
| Safety reserve | 10,000 | Cover operator and recovery traffic, reconciliation lag, unexpected usage, and essential operations during an incident. Approve the split against observed traffic. |

A valid public lookup reads one wallet document. For planning, charge a point lookup even when the ID is absent. A published enabled card can require another lookup with a field mask. Field masks limit returned data. Budget the profile lookup even when the profile is absent, and budget repeated reads and ambiguous attempts. Invalid IDs and edge denials never reach the coordinator or Firestore. Firestore bills qualifying queries for returned documents and index work, with minimum charges for empty queries. Aggregations also incur index reads. Admin statistics can issue six aggregations after authorization. Transaction retries can reread records. An HTTP subrequest count is not a billable-read count. Compare conservative estimates with Firestore usage and query plans where available. [Worker Firestore client](../worker/src/firebase/client.ts) · [Firestore billing](https://firebase.google.com/docs/firestore/pricing) · [Firestore quotas](https://firebase.google.com/docs/firestore/quotas)

The same 10,000 authenticated read units could cover 10,000 one-read account checks or about 370 full administrator wallet pages if each page costs 27 document reads (one role read, 25 results and one lookahead). The page example excludes any billable index entries. Mixed workloads, ordinary profile saves, retries and operational reads reduce those counts. Size the allocation using a route mix and measured reads, and include Firestore writes, deletes and transfer in the launch review.

The 30,000-unit public ceiling covers only the guarded route. Allocate operator console reads, backups, additional services, authenticated APIs and dev workloads explicitly. Alert on direct workload that bypasses the Worker. Retain shared-quota assumptions if dev and production ever share a database. Separate Firebase projects/databases and Durable Object namespaces are the proposed production boundary. This design does not establish overall quota protection until all material read sources are represented.

## Admission and persistence

1. Validate the request and wallet ID. Apply `PUBLIC_CARD_LIMIT` before the coordinator. Valid IDs use one internal admission call, passing no request URL, card ID, account or source address.
2. The coordinator uses a fixed object identity scoped to the database and environment. A synchronous SQLite transaction reads one versioned aggregate state row, expires old buckets, then checks and increments the public reservation total atomically. Commit before returning approval. Denials leave the total intact. Store only coarse UTC hour buckets, counters, schema version and pause state. Retain approximately 28 buckets. [SQLite storage and transactions](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)
3. Reserve two read units per approved lookup for the wallet and possible profile. The first prototype should charge the full reservation even for a miss, a one-read wallet, a cancellation, or a downstream failure. Bound the Firestore attempt count explicitly. The existing REST client can replay a 401 after refreshing OAuth. Either give this anonymous caller a no-replay option or reserve additional units before any replay. A committed reservation stays spent if the response is lost. After an ambiguous coordinator timeout, return 503 without a Firestore read or automatic retry. A later two-stage reservation could recover one-read capacity at the cost of an extra coordinator hop for published cards.
4. Access Firestore using the current wallet path, publication allowlist and masked profile read. Preserve fresh privacy decisions and `no-store`. Expire an admission if the Worker starts Firestore after the approved short deadline. Permit no stale admissions after clock rollback or unusually delayed requests.
5. Use a conservative rolling window of at least 26 hours in the prototype. Expire each hourly bucket 26 hours after its end. This covers the 23–25 hour Pacific calendar days and provides some margin around a reset that Firebase describes as approximate. This assumption needs validation against usage before launch. Cloudflare usage resets at UTC midnight, independently of Firestore's Pacific-time reset. Do not clear reservations at UTC midnight or grant a second allowance across failover. [Firestore reset and quotas](https://firebase.google.com/docs/firestore/quotas) · [Durable Objects daily limits](https://developers.cloudflare.com/durable-objects/platform/pricing/)
6. Maintain the same object identity and ledger across restarts, ramp-up and compatible rollback. Guard first deployment with a known read baseline or a deliberately paused admission window until prior usage is accounted for. Missing or unreadable ledger state after initialization fails closed. Canary versions share compatible storage, schema and reservation rules. An emergency rollback uses a quota-aware version or disables public reads while restoring availability. Rolling back to edge-only would remove the global admission gate. Verify the production rollback before enabling admissions.

The initial fixed cost allows at most **15,000 admissions per reservation window**, even if every wallet lookup needs only one actual read. The rolling sum gives up some daily throughput to avoid an admission surge around midnight. The coordinator stores no visitor identifiers, scan history, contact details, profiles or coordinates.

## Public response and recovery

Return application HTTP 429 with `Retry-After` when the budget denies admission. The full UI should honor retry guidance and display a localized temporary capacity message. Admission RPC timeout, overload, corrupted state or unavailable storage returns 503 with short retry guidance. Neither path reads Firestore or publishes cached contact data. A temporary capacity response must differ from a genuine missing or disabled card. The protocol should avoid automatic retries that amplify a spike. The current card UI has a generic error state. Add distinct capacity handling only with implementation approval. [Current public card UI](../src/pages/CardPage.tsx)

Keep authenticated administration and ownership operations independent of the coordinator so public budget exhaustion cannot block them directly. Shared platform and Firestore ceilings can still affect both. Preserve the permanent QR and offer a safe, non-personal recovery instruction, such as retrying later or contacting SAVI support once that channel is approved. Exhausted public capacity affects legitimate Lost Mode scans as well as automated traffic. Reserve capacity operationally and include availability in the launch decision.

## Alternatives

| Option | What it handles | Limitation |
| --- | --- | --- |
| Existing per-network edge limiter | Repeated requests from one network at one location. Preserves anonymous use with low overhead. | Shared mobile networks can throttle legitimate visitors. Different locations and sources use separate approximate counters. |
| Additional aggregate per-location binding | A constant route key can reduce overall local bursts without storing visitor data. | Busy locations may lose recovery access. Counts remain approximate and distributed. |
| Single SQLite Durable Object | Atomic read reservations across locations plus durable state through eviction. | Extra latency, a central availability dependency, additional Free quotas and possible premature denials from conservative reservations. |
| Aggregate monitoring and operator pause | Lowest implementation cost. Static temporary status and owner/admin prioritization can buy recovery time. | Dashboard lag and staffing make this unsuitable as the sole hard budget. A static fallback can carry no public profile fields. |

Keep the existing edge binding in front of every candidate architecture. Avoid per-scan Firestore writes and public-profile caching. An unknown or valid-looking missing wallet is charged under the same read reservation policy as other valid IDs. No design depends on CAPTCHA for ordinary visitors. [Cloudflare edge counter accuracy](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)

## Free-tier estimate

Example forecast for one UTC day with 30,000 public attempts reaching the coordinator and 15,000 admissions. Edge rejections and invalid identifiers contribute to the Workers invocation allowance even when they require no coordinator work. Other Workers and Durable Objects share applicable account allowances.

| Resource | Design estimate | Published free allowance |
| --- | ---: | ---: |
| Workers requests | At least 30,000 in this example. Add other application calls and edge denials. | 100,000/day per account |
| Durable Object requests | 30,000 with one RPC per attempt | 100,000/day |
| SQLite rows read | About 30,000 at one aggregate state row per RPC | 5 million/day |
| SQLite rows written | About 15,000 at one state update per admission, plus initialization and migrations | 100,000/day |
| SQLite storage | One small state record and SQLite overhead. Initial estimate below 1 MB. | 5 GB total |
| Compute duration | About 76.8 GB-s if 30,000 calls each account for 20 ms at 0.128 GB. Continuous residency for one day would account for about 11,059 GB-s. | 13,000 GB-s/day |

Duration is a model, not a latency measurement. Cloudflare meters active duration and idle time that cannot hibernate. Validate queueing, startup, storage and idle behavior. The small expected state does not remove the coordinator's single-object overload risk. Denied admissions can still consume the Cloudflare request quota. [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) · [Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/limits/) · [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)

## Acceptance and approval

- **Local prototype.** Verify point reads, missing IDs and profiles, masked projection, invalid IDs, edge denial, admission exhaustion, coordinator timeout, provider failures, read retries, stale admission and zero Firestore writes. Prove parallel reservations cannot overspend the remainder. Restart the object and check that committed reservations survive. Test corruption, old-schema rollback, separate dev/prod identity, hour expiry, both Pacific daylight-saving transitions and UTC midnight.
- **Measurement.** Use mocked providers first. Compare current and candidate median/P95 CPU and wall time for warm, cold and concurrent public calls. Capture actual rows read/written, request count, duration, and denied/failed upstream requests. Check recovery when the object or Firestore becomes unavailable. Reconcile missing-document and query costs against read accounting in an approved environment.
- **Release evidence.** A separately budgeted development run must confirm multi-location use of one ledger, bounded resource use, safe public fallback, immediate privacy enforcement and independent protected health. Decide quota reserve thresholds, incident ownership, rollback and supported recovery messaging before launch.
- **Approvals.** Founder approval is required for the implementation or new binding, any deployment or automated traffic, and any production thresholds or emergency rollback that alters quota enforcement. Keep Workers Free and Firebase Spark.
