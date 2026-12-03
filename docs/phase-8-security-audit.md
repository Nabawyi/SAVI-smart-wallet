# Phase 8 security audit

## Baseline before implementation

Phase 7 passed 23 founder checks and all recorded development regressions. Protected routes verified signed JWTs and read administrator or ownership records where required. A session revoked after sign-in could continue using its signed token until expiration (high). The static application enforced frame and object restrictions but only reported its full source policy (medium). Well-formed anonymous card requests could consume Firestore quota without an edge throttle (medium). PIN attempts and profile writes already used transactional persistent limits. The Phase 7 maximum CPU was 22.521 ms with zero observed limit failures. These are development measurements.

## Findings and dispositions

| Severity and component | Evidence and impact | Local change and regression evidence | Residual risk |
| --- | --- | --- | --- |
| High · account lifecycle | Phase 7 accepted a valid signed session until expiry following account revocation. | Phase 8 verifies the signature, then performs a fresh privileged account lookup for each protected operation. The emulator checks an old session after password reset, reauthentication, disabling and deletion. Signed JWT tests cover expiry, issuer, project, signature and authentication time. | The deployed development Worker rejected old sessions after revocation, reset, disabling and deletion. Provider-outage handling has local coverage. |
| Medium · browser policy | Static HTML used report-only script and connection restrictions. | Built assets enforce explicit CSP sources, anti-framing, nosniff, HSTS without preload or subdomain inheritance, and same-origin resource policy. A browser test found embedded WOFF2 fonts needed data: in font-src. Inline styles remain permitted for rendered UI/library styles. Inline scripts and eval remain disallowed. | Firebase/Google hosted flows need live compatibility evidence. The Firebase project origin in the policy must be reviewed before changing projects. Noindex discourages indexing and provides no authorization. |
| Medium · public quota | Valid anonymous IDs reached Firestore on every call. | The configured PUBLIC_CARD_LIMIT binding checks the edge-provided network key before the read, locally configured at 60 requests per 60 seconds. Rejection returns 429 and Retry-After. Missing binding fails closed. Tests cover an invalid ID and a rejected valid ID. | Shared networks share capacity. Distributed traffic can consume quota. Application code retains no IP records. The initial trial returned no 429s. Phase 8.1 observed the deployed limiter reject two requests. [Cloudflare binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) |
| High advisory · development tooling | npm identified GHSA-37g9-w4hg-h9qr in ws 8.21.0, inherited through Miniflare and Wrangler. | Pinned Miniflare's ws to 8.23.0. Full installation audit and production dependency audit returned zero known vulnerabilities. | Keep local tools loopback-only and review new advisories at each release. |
| Medium · CPU headroom | Phase 7 included a 22.521 ms successful sample and an unactivated-card window above the Free CPU budget. | Measured baseline documented. No speculative authorization or public-data caching. | Phase 8 observations reached 15.642 ms CPU on a recovery profile save. Aggregate timings cannot isolate Auth provider latency. |
| Informational · recovery | Development had no proven complete Auth and Firestore recovery. | The encrypted bounded Firestore drill restores typed documents to an isolated emulator. | Auth recovery, production key custody and recovery objectives require a separate drill. |

## IAM and failure handling

Use POST https://identitytoolkit.googleapis.com/v1/accounts:lookup with the approved target project and exactly one signed local ID. Project the UID, current email, verification, disabled flag and validSince only. Compare integer seconds against auth_time. The Worker requests https://www.googleapis.com/auth/identitytoolkit alongside the existing https://www.googleapis.com/auth/datastore scope. The approved development project role grants only firebaseauth.users.get to the dedicated Worker identity. Keep the existing Datastore access. The Worker needs no Auth write grant. Provider diagnostics carry only operation, sanitized code and status. [Google lookup reference](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v1/accounts/lookup), [Firebase session management](https://firebase.google.com/docs/auth/admin/manage-sessions)

Only cached Google credentials and certificate keys are reused. A 401 from the lookup provider triggers one fresh OAuth exchange for the read. Backend timeout, IAM denial, malformed revocation boundary or unavailable certificates deny the protected request. Sign-out clears the client session. Server revocation requires a backend account operation. Firestore conflicts retain existing bounded retries. Generation receipts and activation recovery address lost responses. Reconcile authoritative state before retrying an uncertain PIN issue.

## Exposure review

The three local credential/config files are Git-ignored. The reachable Git object scan found zero private-key or signed-bearer signatures in 236 blobs. Compiled browser outputs contained zero public source maps. The artifact scan checks configured private key fragments, test account credentials and token patterns. Firebase web project settings are public. Scans have pattern and coverage limits. The development service account is distinct from any future production account. All live IAM, key, secret and backup decisions require explicit approval.

## Local validation scope

The build policy harness loaded the application in Chromium (Brave), desktop Chrome, desktop Edge, Firefox and WebKit. It checked four direct entry routes, a synthetic Personal/Lost response at the same card URL, Arabic RTL overflow at 320, 375, 768 and 1280 CSS pixels, the permission-denied contact alternative and keyboard focus after cancellation. It exercised the application's QR export source under the enforced policy using an intercepted local test module. PNG, SVG, PDF, PNG ZIP and SVG ZIP downloads completed in each browser. This is desktop engine coverage. Physical devices, the real Google popup and hosted Firebase email actions still require development acceptance.

The public card flow requests geolocation only inside the Lost Mode consent interaction. The document policy allows same-origin geolocation because client-side navigation can enter a card without fetching a new document. The API response policy denies geolocation. No change to address identity, profile publication or backup retention was applied remotely.

## Files involved

- Worker session and account checks use `worker/src/index.ts`, `authorization.ts`, `env.ts`, `backendDiagnostics.ts`, `http.ts` and `firebase/{account,serviceAccount,token}.ts`.
- Static headers and binding declarations use `public/_headers`, `wrangler.jsonc` and `wrangler.savi-dev.jsonc`. The package manifest and lockfile carry the scoped development dependency fix.
- Regression and recovery checks are in `tests/phase8.spec.ts`, `tests/firebase-emulator.spec.ts` and the three `scripts/phase8-*.mjs` files. The backup extension is ignored in Git.
- The project specification, README, progress log, API and security guides link the [threat model](phase-8-threat-model.md), [capacity model](phase-8-performance.md), [backup procedure](backup-and-recovery.md), [operations runbook](operations-runbook.md) and [production checklist](production-readiness-checklist.md).

## Phase 8 remote findings

**PASS** for genuine token expiry, real revocation, reset invalidation, disabling, deletion, administrator removal, public field allowlists and persistent PIN/profile throttles. The read-only Auth grant is active on the development Worker. Browser checks confirmed enforced CSP, hosted password sign-in, QR export and consent-triggered location behavior. Complete Google and email action continuations, physical devices and a live lookup-outage check remain unverified.

**FAIL** in the initial public edge throttle test. All 72 requests to a disposable disabled card returned HTTP 200 in 17.086 seconds at one reported edge location. Local rejection and pre-read ordering remain covered. Production quota protection requires further evidence. [Development release gates](phase-8-remote-validation.md)

## Phase 8.1 disposition

**PASS** for the controlled deployed edge limiter retest. The unchanged version verified namespace 8701 and the 60-per-60-second configuration. Requests 62 and 63 returned 429 with Retry-After: 60. Access resumed after the retry window. Customer and administrator routes retained their existing status and normal-user administrator denial returned 403. Missing and throwing bindings failed closed in local routing checks.

**NOT VERIFIED** for the cause of the initial overrun and for launch quota protection. One TLS connection and one reported location support stable ingress in the retest. Runtime key values and Cloudflare's internal counters were outside available telemetry. The platform uses approximate location-scoped counters, so the retest does not establish a strict daily ceiling. [Phase 8.1 results and design review](phase-8-remote-validation.md#phase-81--public-card-limiter-retest)
