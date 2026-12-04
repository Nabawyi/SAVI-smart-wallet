# SAVI backend security

## Identity and data access

The Worker verifies RS256 signatures against Google's Firebase certificates. It validates the key ID, issuer, exact audience, subject, expiry, issue time, and authentication time before trusting claims. Public certificates are cached per Worker isolate using Google's cache headers. An unknown key can trigger an early refresh, with a 30-second minimum between miss refreshes to limit upstream traffic. A failed refresh does not extend an expired cache. [Firebase ID token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens)

The deployed Phase 7 release checks signatures. The local Phase 8 Worker also looks up the signed subject on every protected request. It compares the token's original authentication time to Firebase's validSince timestamp, rejects disabled and deleted accounts, and uses both signed and current email verification for verified routes. The Worker caches neither account state nor administrator grants. [Firebase session management](https://firebase.google.com/docs/auth/admin/manage-sessions)

Browser access to every managed collection is denied by Firestore Rules. IAM authorizes the dedicated service account, so the API performs its own checks. OAuth tokens are cached until 60 seconds before expiry and refreshed once if Firestore rejects one. The private key signs short-lived assertions scoped to Datastore and Identity Toolkit on the Phase 8 application Worker. The client fixes the database to `(default)`, limits query fields, blocks administrator writes, validates path segments, and bounds transaction conflict retries to three attempts. Transaction callbacks must have no external side effects. [Firestore REST API](https://firebase.google.com/docs/firestore/use-rest-api)

Backend fetches use Workers' manual redirect mode and reject HTTP 3xx before following any redirect. When an upstream dependency fails, Wrangler logs `savi.backend_unavailable` with the endpoint, operation, diagnostic code, and an upstream status or allowlisted provider code when available. The API returns the generic `UNAVAILABLE` error. The diagnostic logger omits URLs, credentials, upstream bodies, and raw exception text. [Workers Request API](https://developers.cloudflare.com/workers/runtime-apis/request/)

## PIN foundation

PIN helpers use unbiased sampling over eight decimal digits, Web Crypto HMAC-SHA-256, and Web Crypto verification. The verifier binds the candidate PIN to its wallet ID and purpose. Wallet identifiers encode 16 random bytes as unpadded base64url. The activation transaction clears the verifier, marks the secret consumed, and sets `consumedAt` using a Firestore server timestamp.

The Firestore rate-limit utility tracks both the wallet and authenticated UID. Five failed guesses per wallet or ten per account within 15 minutes trigger a 15-minute lock. Scoped document keys hash the identifiers. Activation reads both counters along with the wallet and PIN verifier in a transaction. It commits the failure and lock before returning a rejected response. New failure windows use Firestore server timestamps. [Phase 5 contention and CPU results](phase-5-remote-validation.md)

Phase 4 issues and regenerates PINs in transactions that verify the latest wallet state. A separate regeneration counter and PIN version guard against repeated or racing updates. The verifier and activation-abuse counters stay server-side. Only the issuance and regeneration responses contain new plaintext. Availability mutations use the same wallet record, and public card reads expose a state only. See the [Phase 4 administrator guide](phase-4-admin.md).

Phase 5 derives ownership from the verified Firebase subject. Claiming a wallet commits its ownership and PIN consumption together. A retry by the owner leaves timestamps and consumption intact. Wallet list queries are bounded and scoped to the owner, and private detail requests validate ownership directly against the wallet record. Client-visible data is restricted to explicit field allowlists. See the [Phase 5 activation guide](phase-5-activation.md).

## Customer profile privacy

The Worker derives the profile key from the authenticated, email-verified Firebase subject. A bounded ownership query gates profile writes, and a disabled activated wallet still establishes ownership. Profile endpoints accept no owner selector and apply the same owner policy to administrator accounts.

Each section requires its current version. A Firestore transaction checks the version and records the profile update with its persistent per-account limit of 12 successful saves per minute. The limiter uses a hashed key in a separate namespace from activation PIN counters. Server timestamps and section versions are managed by the Worker. Profile bodies are capped at 16 KiB and restricted to explicit fields. Profile text renders as text, and URLs require HTTPS and undergo platform validation. Contact fields and profile responses stay outside diagnostic logs and shared caches. [Phase 6 dashboard guide](phase-6-customer-dashboard.md)

Live development checks confirmed direct Firestore denial for anonymous, normal-user, and administrator client sessions. A new sign-in preserved the rate limit. Concurrent writes preserved saved values and public cards returned wallet state only. [Remote privacy and concurrency checks](phase-6-remote-validation.md#live-validation)

Before production, require a documented and tested account data-removal procedure. Verify the requester's identity, decide how any linked wallets and recovery obligations will be handled, and inventory records keyed to the account. Include the Firebase Auth identity, shared user profile, rate-limit records, support records, and retention in backups and logs. Approve and verify the deletion workflow before exposing any self-service action.

## Public card privacy

Public card disclosure on the deployed development Worker requires an enabled activated wallet and an owner-confirmed publication marker for its current mode. A preexisting wallet without the marker shows a branded fallback. The Worker reads only the relevant profile fields and validates them before returning a mode-specific projection. Disabled cards return their state before any profile read. The same wallet record arbitrates mode and administrative availability changes in a transaction. A live same-version race returned 200 and 409. In a concurrent publication and disabling check, disabling succeeded and the following public read contained only the disabled state. [Phase 7 security results](phase-7-remote-validation.md#live-functional-and-privacy-checks)

Public card API responses carry `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, and `Referrer-Policy: no-referrer`. The HTML includes a robots directive. Shareable QR links remain accessible to anyone who has the URL. Coordinates for wallet recovery stay in the visitor's current page until the visitor opens the reviewed WhatsApp draft. The visitor controls sending it. [Phase 7 public modes guide](phase-7-public-modes.md)

## Browser security

API and Static Assets responses use MIME sniffing protection, a no-referrer policy, frame protection and a permissions policy. Phase 7 reports the full CSP. The local Phase 8 build enforces explicit source lists, including the development Firebase auth frame. Real provider popup and hosted email-action compatibility require development validation. Frame protection, `object-src` and `base-uri` are enforced. APIs have no CORS allowlist. Vite forwards same-origin development API requests locally. Full CSP enforcement and Firebase ID token revocation validation are mandatory Phase 8 production security gates. Disabled-account validation is also required before production. Exercise Google popup sign-in and account actions against the configured Firebase auth domain and inspect browser CSP violations before enforcing the full policy.

## Free-tier limits

Public health performs zero external reads. A warm verified identity or administrator health request uses one Firestore read. A cold path can also fetch signing certificates and acquire an OAuth token. The documented Workers Free budget is 100,000 requests per day, 50 external subrequests per invocation, and 10 ms CPU. Firestore offers one free database with 50,000 reads, 20,000 writes, and 20,000 deletes per day. The development project's live IAM and data checks passed. The validation reports record CPU headroom and upstream wall time for authenticated and public routes. [Phase 3 timings](phase-3-remote-validation.md#authenticated-performance-gate), [Phase 6 timings](phase-6-remote-validation.md#cloudflare-measurements), [Phase 7 timings](phase-7-remote-validation.md#cloudflare-measurements), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [Firestore quotas](https://firebase.google.com/docs/firestore/quotas)

## Live Phase 3 validation

On 2026-11-30 the founder confirmed that `savi-smart-platform` is the approved Spark development project and contains no production customer data. The private local workerd runner used database `(default)` and run `phase3-8df61ae4-765a-4561-aab0-b0778f290036` in `_phase3_validation`.

- Document creation, retrieval, update, filtered query, server timestamps, and duplicate-create rejection passed against live Firestore.
- An atomic batch and a transaction committed. An explicit rollback succeeded. A transaction that combined an update with a duplicate create was rejected, and both existing records retained their prior values.
- Two concurrent transactions both committed after one live `ABORTED`, and both counters finished at 2. A separate check rolled back each transaction before its commit. Firestore returned `ABORTED` three times, the client stopped at its attempt limit, and the counter stayed at 2.
- Both rate-limit counters reached 5 across client instances. A subsequent attempt honored the wallet lock and left the wallet count unchanged.
- Live unauthenticated REST reads and writes returned HTTP 403. A fresh signed-out Chromium session also received HTTP 403 for both operations.
- All seven run-marked records were deleted with update-time preconditions. Follow-up reads returned HTTP 404 for every deleted record. The application Worker's routes and Firestore policy stayed unchanged.

## Private purchase and manual delivery

The Worker applies the same verified-session and current admin checks to order search, reads, summaries and writes. Exact field allowlists and versioned Firestore transactions protect link, issue, confirm, release and contact edits. Neither public nor customer projections include purchase data. Search uses a POST body and hashed exact-match index tokens. Treat the index as sensitive because common names and phone numbers are guessable. The association never supplies proof of identity. A bearer PIN plus a verified account can claim the wallet. Confirm the recipient before releasing the code.

Only the issuing response carries the plaintext PIN. The selected WhatsApp or mailto handler intentionally receives the recipient and prepared message on explicit action. Clipboard, browser history in that service and message retention are outside SAVI control. Treat suspected misdelivery as a credential incident. Regenerate an unconsumed code and reconfirm the new version. For a consumed code, refer the claim to support. Camera access is same-origin, requires user action and permission, and frames stay in memory. [Founder workflow](admin-order-activation-workflow.md)
