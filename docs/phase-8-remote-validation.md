# Phase 8 remote development validation

December 2–3, 2026 · **Production NO-GO.** Phase 8 serves 100% of development traffic on [savi-dev](https://savi-dev.savi-smart-platform.workers.dev). The initial public edge trial returned no 429s. Phase 8.1 observed enforcement on the same release. The recorded authentication, privacy and cleanup results support retaining the development release.

## Deployment and release gates

| Gate | Status | Evidence |
| --- | --- | --- |
| Release preflight | PASS | TypeScript, production and development builds, 31 browser/Worker tests, 22 Auth/Firestore emulator tests, eight compiled API cases, five browser configurations, dependency audit, 91-file credential scan and Wrangler dry run passed for the candidate. |
| Runtime IAM | PASS | Before the change the Worker had the existing Datastore role. The custom project role `saviDevAuthLookup` added only `firebaseauth.users.get`. Effective permission checks confirmed the existing Datastore get/update permissions and the new Auth read. Auth create, update, delete and password-hash configuration access were absent in the checked set. Real account lookup succeeded. |
| Deploy and rollback availability | PASS | `wrangler.savi-dev.jsonc` deployed version `6d034fac-a0ac-43ff-917c-ce4f377c0f5d` with four existing encrypted secrets. No schema or index change was required. Phase 7 version `dd5b3518-19f1-468b-baac-022c99c6956b` remains the compatible rollback target. Public and authenticated health passed. No rollback trigger occurred. |
| Authoritative sessions and authorization | PASS | Protected calls accepted verified accounts, rejected an invalid bearer with 401 and rejected an unverified profile request with 403. Tokens from before explicit revocation, password reset, disabling and deletion returned 401. Fresh sign-in after revocation succeeded. Removing a disposable administrator grant changed the health response from 200 to 403. Dedicated normal-user health was denied. |
| Genuine token expiry | PASS | On December 3 at 04:18 Cairo time, GET /api/me returned HTTP 401 for a genuine Firebase token three seconds after its provider-assigned expiry. The test used the verified dedicated normal account and retained the token in runner memory only. The interrupted first attempt had no final receipt. |
| Auth lookup outage | NOT VERIFIED | Local failure-path checks deny access. Inducing a provider or IAM outage on the shared development deployment would also disrupt unrelated sessions. |
| Enforced hosted CSP and password sign-in | PASS | The deployed HTML returned an enforcing CSP. Automated hosted Chromium completed customer and administrator password sign-in, dashboard navigation, owner mode confirmation and both public modes. |
| Google continuation and hosted email actions | BLOCKED | Google opened the genuine account chooser. Hosted registration submitted and Firebase accepted the verification-send request. An operator verification-action request then returned HTTP 400 `TOO_MANY_ATTEMPTS_TRY_LATER`. Completed Google sign-in, inbox verification and browser password-reset continuation remain unverified on this release. A real backend reset separately invalidated an existing session. The primary lifecycle fixture had its verification flag set by the operator during setup. Subsequent checks used existing verified accounts. |
| Public disclosure and location | PASS | Run-owned hidden and disabled cards omitted profile data. Published responses matched mode-specific allowlists without UID or automatic Auth-email disclosure. Owner publication preceded disclosure. The QR decoded to its permanent development URL. Hosted browser checks observed a single consent-triggered location read, retained contact alternatives on three simulated errors, and found no fixture coordinates in SAVI requests or browser storage. WhatsApp draft navigation was intercepted before external delivery. Public card responses used no-store. |
| Hosted exports and localization | PASS | Download contents matched PNG, SVG, PDF and both PNG/SVG ZIP formats. Hosted 320-pixel Arabic RTL and English LTR layouts passed. Physical-device handling remains a separate gate. |
| Anonymous edge limiter installation | PASS | Workers Free accepted `PUBLIC_CARD_LIMIT`, namespace 8701, 60 requests per 60 seconds keyed by Cloudflare's connecting IP. Counters are approximate per location. Shared networks share the key. Application code stores no scan or IP history and performs no anonymous rate-limit writes. |
| Initial excessive public traffic trial | FAIL | All 72 sequential requests to one isolated disabled card returned 200 in 17.086 seconds. Every response identified the same Cloudflare location (MRS). No per-key counter or stable egress-key evidence was available. An invalid identifier returned 404. Local checks place invalid-ID and limiter rejection ahead of Firestore, but no live edge rejection was observed to verify its read savings or Retry-After. |
| Persistent PIN and profile throttles | PASS | Four wrong PINs returned 422, the fifth returned 429, and a correct PIN after a new sign-in still returned 429 with Retry-After. Twelve profile saves succeeded. After sign-in the next save returned 429 with Retry-After. |
| Free development operation | PASS | Firebase Spark and the existing Workers Free account served the bounded workload. Cloudflare reported zero paid subscriptions. No observed resource-limit failures. Three measured mutation windows exceeded 10 ms CPU. Sustained capacity remains unverified. |
| Field devices | NOT VERIFIED | Hosted Chromium and local cross-engine automation do not establish physical-device acceptance. See checklist below. |
| Firestore recovery | PASS | Prior six-collection encrypted emulator restore passed integrity, collision and tamper checks. |
| Firebase Auth recovery | NOT VERIFIED | UID-preserving full recovery, provider sign-in and password recovery await the isolated exercise below. |
| Operations and privacy sign-off | NOT VERIFIED | Founder acceptance of monitoring, incident ownership, retention, data removal, recovery key custody and privacy/legal review remains open. |
| Isolated cleanup | PASS | Authoritative follow-up reads checked run-owned Firestore paths across all stages. Both created Auth identities and the identity associated with an interrupted setup attempt were confirmed absent. The temporary admin grant was removed. Founder records were outside the mutation and cleanup scope. |

## Traffic and data ledger

| Operation | Bounded use | Approved ceiling |
| --- | ---: | ---: |
| Application API | 194 confirmed, 195 charged conservatively including the interrupted probe | 200 |
| Concurrent requests | Explicit mixed burst of 2, configured ceiling 4 | 4 |
| Firestore reads | 907 estimated including direct setup and cleanup checks | 1,000 estimated |
| Firestore document mutations | Approximately 79 including 16 deletes, reconstructed from successful operations | 100 including cleanup |
| Firestore deletes | 6 primary, 5 export/PIN, 5 profile-limit | Included above |
| Firebase Authentication | 31 client requests including both expiry-test sign-ins, 12 operator requests, 1 preflight lookup, 94 expected Worker lookups | Separately counted |

Firestore estimates are application-level accounting. The mutation reconstruction includes generation receipts, secrets, wrong-PIN counters, profile limiters, wallet changes, the disposable admin grant and its removal. The Auth backend counts combine client/operator instrumentation with expected Worker calls derived from protected requests. Google OAuth and Cloudflare control-plane reads are separate. Three run-owned wallets were removed. Pre-existing dedicated sign-in accounts were retained.

## Cloudflare evidence

Over 14:18:10–14:33:11 UTC, Cloudflare Workers GraphQL reported 180 observations, 184 estimated invocations, three HTTP 429 responses, zero HTTP 5xx, zero resource failures and zero disconnects. All three 429s matched the persistent-limit tests. This Worker-wide window includes setup and browser traffic and excludes the later expiry probe. Exact invocation telemetry returned HTTP 403. Single-operation windows and platform sample sizes are documented in the [performance report](phase-8-performance.md#phase-8-development-measurements).

## Follow-up scope

The founder separately approved Phase 8.1 with a fresh budget of 80 application requests, concurrency four, 100 estimated reads and eight mutations including cleanup. The retest used the existing release and threshold. Results are recorded below. Provider and device checks remain open.

## Founder device checks

On iPhone Safari and Android Chrome where available, use disposable accounts to complete Google sign-in, email verification and password reset from delivered messages. Scan a development QR, activate one wallet, edit a synthetic profile, publish and hide both public modes, open a WhatsApp draft, grant and deny location permission, and download QR exports. Record device, OS/browser version and outcome without account or contact details.

## Auth recovery exercise proposal

Use two isolated empty emulator projects, synthetic Auth identities and typed wallet fixtures. Encrypt the source snapshot before durable storage. Restore original UIDs and provider links into the empty target, restore the Firestore records and verify ownership, public consent, disabled cards, account status and admin membership. Test each supported sign-in provider and verify that old sessions cannot regain access. A cloud drill requires separate approval for the destination, operator permissions, retention, key custody and cleanup. No live backup or restore was performed. [Backup procedure](backup-and-recovery.md)

## Phase 8.1 · Public card limiter retest

On December 3, 2026, Cloudflare reported Phase 8 version `6d034fac-a0ac-43ff-917c-ce4f377c0f5d` at 100% traffic. Both version metadata and active settings returned `PUBLIC_CARD_LIMIT` as a rate-limit binding in namespace `8701` with a limit of 60 and a period of 60 seconds. The account reported zero paid subscriptions. The run used the existing Spark project. It required no configuration or code deployment.

| Check | Result | Evidence |
| --- | --- | --- |
| Deployed binding | PASS | Cloudflare returned the intended name, type, namespace, threshold and period. |
| Ordinary access and live threshold | PASS | A run-owned disabled card returned the exact disabled fallback for 61 requests. Requests 62 and 63 returned application HTTP 429 with `RATE_LIMITED`, `Retry-After: 60` and `Cache-Control: no-store`. The 63-request series took 32.355 seconds on one reused TLS connection at the reported MRS edge. |
| Key and invocation | PASS for controlled behavior | The single TLS connection and consistent edge support stable ingress. The code uses `CF-Connecting-IP`, falling back to the shared key `local` if absent. No visitor address or derived identifier was logged. The two application 429s establish that the live binding returned a rejection. Raw header equality and exact counter state were outside the available telemetry. |
| Invalid identifiers and fail-closed routing | PASS | The invalid identifier returned 404. Nine local cases confirmed malformed identifiers and unsupported methods bypass the limiter and Firestore. A valid disabled card invokes the limiter before its wallet read. Missing binding returns 503. A missing method or thrown invocation returns 500 before Firestore. A false decision returns 429 before Firestore. |
| Local verification | PASS | TypeScript and nine focused route checks passed. |
| Protected routes | PASS | Customer `/api/me` and administrator health returned 200 before and after the series. The normal account received 403 from administrator health. |
| Previous overrun | NOT VERIFIED | The earlier run allowed all 72 requests in 17.086 seconds. The current result rules out a consistently missing binding or disabled-card bypass on the same release. The previous run lacked connection and key evidence. Differences in pacing and Cloudflare's eventually consistent counters are plausible explanations. The data do not isolate either as the cause. |

Cloudflare checks locally cached counters and propagates updates in the background. Counts are separate by location, and requests using the same key in one location can pass before those counters converge. An exact cutoff at request 61 is not a release criterion. An IP-based key can also group legitimate users on shared mobile, office or public networks. [Cloudflare rate-limit behavior](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)

Every valid public card GET awaits the limiter before opening the Firestore path. A disabled or unactivated state returns only after the wallet read. A published card can read one additional field-masked profile. Anonymous requests perform no Firestore writes or Firebase Auth lookups. A valid but incorrect numeric binding can weaken the effective threshold, so release verification includes active metadata. Cloudflare GraphQL saw both 429 responses with zero upstream fetches. Per-invocation Observability returned HTTP 403. [Worker routing](../worker/src/index.ts) · [Card lookup](../worker/src/wallets.ts)

## Phase 8.1 budget and cleanup

| Operation | Used | Approved ceiling |
| --- | ---: | ---: |
| Application API requests | 70 total · 66 HTTP 200, 2 HTTP 429, 1 HTTP 404, 1 HTTP 403 | 80 |
| Estimated Firestore reads | 70 · 62 successful card reads, 5 protected-route reads, 3 direct fixture reads or absence checks | 100 |
| Firestore mutations | 2 · 1 create and 1 delete | 8 |
| Peak concurrency | 1 | 4 |
| Firebase Authentication and Google OAuth | 2 test sign-ins, 5 expected Worker account lookups and 1 direct service-account token exchange | Counted separately |

One request after the retry window returned 200 on the same TLS connection and at the same reported edge. The runner removed the single disabled test wallet after checking the run marker, ownership and Firestore update time. A follow-up read verified absence. There were no new Auth accounts, profiles, activation secrets or generation receipts. [Cloudflare measurements](phase-8-performance.md#phase-81-cloudflare-measurements)

## Phase 8.1 protection design

**The current limiter is adequate for reducing repeated reads in the observed single-location scenario. Launch quota protection remains NOT VERIFIED.** Ordinary QR scans and legitimate recovery still depend on Firestore capacity. Random wallet IDs reduce the likelihood of guessing an existing card. Each well-formed lookup that passes the edge can still reach Firestore. Separate locations and network keys share no strict global budget. At two document reads per published scan, 25,000 scans would consume the full 50,000-read daily quota before operational reads. Reserve capacity for verified owners and administrators. [Firestore free quota](https://firebase.google.com/docs/firestore/quotas)

| Option | Benefit | Trade-off |
| --- | --- | --- |
| Keep the current binding and monitor aggregate 429 and Firestore quota | Preserves anonymous recovery and immediate profile withdrawal. Uses the existing deployment and performs no additional database work. | Shared networks can see false positives. Distributed traffic and delayed counter updates can exhaust daily quota. |
| Add a second route-wide limit per location | Caps aggregate bursts from that location even when incoming network keys differ. The constant key stores no visitor history. | Still approximate. One busy location can throttle unrelated legitimate visitors and a daily global ceiling remains unenforced. |
| Add a global admission budget with a Workers Free SQLite Durable Object | Reserve read units before Firestore and protect a quota allocation for authenticated operations. Store only aggregate counters, with no visitor identity, scan history, profile cache or per-scan Firestore write. | Extra network hop, serialization and separate Free-plan request/storage limits. Requires approval, a combined capacity test, reset handling aligned to Firestore's quota window, and a localized fallback if public admissions pause. |

Retain the existing binding for development. Before launch, choose the quota reserve and decide whether to implement the global admission budget. If operators need proof of key stability in a further isolated test, add temporary aggregate counters for allow, deny, missing-key and invocation failure, with distinct-key counting in memory for the test window and only the count emitted. Log no addresses, hashes or card identifiers. Require approval before deploying instrumentation or changing the binding. [Cloudflare strict limits](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/#strict-limits) · [Durable Objects Free limits](https://developers.cloudflare.com/durable-objects/platform/pricing/)

## Phase 8.2 · Founder acceptance and reliability plans

### Accepted Phase 8.1 evidence

The deployed `PUBLIC_CARD_LIMIT` binding allows 60 requests per 60 seconds before approximate edge enforcement. Requests 62 and 63 returned HTTP 429. Cloudflare recorded zero upstream fetches on both responses. Ordinary access resumed after the retry window. Customer and administrator controls passed, including normal-user denial. Cloudflare observed 66 invocations with zero resource-limit failures. The earlier 72-request result remains unexplained. Production-wide Firestore protection remains unresolved. [Phase 8.1 retest](#phase-81--public-card-limiter-retest) · [Quota design](phase-8-global-quota-design.md)

### Hosted authentication review

The built Firebase client uses the development project's `savi-smart-platform.firebaseapp.com` Auth domain. SAVI uses `signInWithPopup` and can resume an allowlisted destination after login. Its enforcing CSP permits Google API scripts, the Firebase helper frame and the required Firebase Auth network origins. Previous hosted testing covered password login and reached the real Google chooser. Complete the account selection and return to the app to verify popup handoff with normal browser privacy settings. Firebase documents popup sign-in as one option for off-Firebase hosting where sign-in redirects would otherwise depend on third-party storage. Switching to redirects would require its own validated hosting configuration. [CSP source](../public/_headers) · [Google sign-in](https://firebase.google.com/docs/auth/web/google-signin) · [Firebase redirect guidance](https://firebase.google.com/docs/auth/web/redirect-best-practices)

Registration awaits Firebase's verification send. The verification screen refreshes the Firebase user and forces an ID-token refresh. Password reset uses the same Firebase project and the app's generic reset confirmation gives no delivery evidence. Both send paths omit `ActionCodeSettings`. Firebase normally opens its hosted action handler, with the generated link destination determined by the project email template. SAVI also has an `/auth/action` route that can handle verification and reset when the project template points to it. The test must follow the actual link from the inbox. Since neither send includes a continuation URL, automatic navigation back to SAVI is unverified and isn't guaranteed by this implementation. Record the handler hostname and whether the return was manual or automatic. If an explicit return link is required, propose a fixed, authorized development continuation destination and test it separately. Avoid arbitrary redirect inputs. [Auth page](../src/pages/AuthPage.tsx) · [Email action page](../src/pages/EmailActionPage.tsx) · [Firebase user management](https://firebase.google.com/docs/auth/web/manage-users) · [Firebase email action handlers](https://firebase.google.com/docs/auth/custom-email-handler) · [Continue URL guidance](https://firebase.google.com/docs/auth/web/passing-state-in-email-actions)

### Founder checklist

Use the [approved development site](https://savi-dev.savi-smart-platform.workers.dev), one disposable email/password account with a real inbox, a disposable Google account, and a designated development wallet. Use full Safari on iPhone and full Chrome on Android. When opening a mail app link, check which browser handled it. Results from an in-app browser, WebKit automation or Chromium emulation are separate from a test on the physical device.

| Test | Pass criteria |
| --- | --- |
| Complete Google sign-in | Choose the account, complete any Google prompts, and return to the SAVI dashboard or the original allowlisted activation screen as a usable signed-in user. |
| Register and receive mail | Submit registration once. Confirm the verification screen. Find the actual verification message in the disposable inbox, checking spam if needed. |
| Verify email and refresh | Open the delivered link and finish verification. Return to the original SAVI tab or reopen the development site in the same browser. In the original session select **I’ve verified my email**. Confirm a verified-only screen opens. If email opened in a different browser, sign in there or resume the original session. Record whether return was manual. |
| Reset password and sign in | Sign out, submit the reset form once, and confirm actual delivery. Open the received link, set a new password, return to the development site, and sign in with the new password. Record whether return was manual. |
| Permanent QR and activation | Scan the designated development QR with the phone camera. Confirm the same canonical card address before and after activation. Complete activation only once per wallet and check that it appears in the account. On a second phone, rescan the same QR after activation. A second activation needs another expressly designated fixture. |
| Profiles and modes | Edit synthetic profile fields, publish Personal Mode, then switch to Lost Mode. In a separate signed-out browser view confirm only the fields for the active mode. Hide the profile and recheck the same QR. |
| WhatsApp and location | Open and review a contact draft. Cancel it before sending. Test both grant and denial of location permission using site settings or separate browser sessions. Confirm the contact alternative remains usable after denial. |
| Mobile exports and localization | Use an approved development admin on mobile to preview and save the available QR formats. Open PNG, SVG, PDF and ZIP downloads and rescan the test QR. Switch Arabic RTL and English LTR and check controls, labels and horizontal fit. |

Use one verification send and one reset send per complete password journey. Firebase lists Spark limits of 1,000 verification emails and 150 reset emails per day. Short-term throttling can occur below these project limits. For the second device, coordinate if a second fresh account and message pair are needed to establish independent link handling. Wait for delivery and check spam before invoking a resend. The SAVI cooldown is 60 seconds. If Firebase reports throttling, stop and schedule a later attempt. Record only OS/browser version, date, result, sanitized error label and handler hostname. Keep credentials, inbox addresses, URLs containing action codes, tokens, PINs and private contact details out of shared notes. Clear any run-only profile or publication and record cleanup before deleting a test account that owns a test wallet. [Firebase email limits](https://firebase.google.com/docs/auth/limits)

### Bounded recovery and outage exercises

Each exercise starts locally with synthetic data. Hosted execution requires a separately approved target, identities, traffic and service scope. Reuse the encrypted Firestore emulator restore as the established baseline.

| Exercise | Scope and acceptance |
| --- | --- |
| Auth recovery, local rehearsal | Two isolated emulator projects. Use up to four synthetic identities covering password, Google provider metadata, a disabled user and a disposable administrator. Capture the UID, provider links, account state and owner relationships in a private encrypted snapshot. Restore into an empty destination. Refuse duplicate UIDs and provider conflicts and verify that a second restore cannot overwrite data. Confirm expected account state and reject source-project sessions at the destination. Emulator provider metadata and emulator password sign-in cannot establish cloud Google or password-hash portability. |
| Firestore ownership recovery, local rehearsal | Use up to 30 synthetic documents across the six previously tested application collections. Freeze writes, record counts and verify authenticated encryption and checksum. Restore Auth first, then the ownership-linked Firestore data. Verify every wallet owner resolves to the same UID, consumed PINs remain unusable, disabled and hidden cards disclose nothing, explicit publication applies only to the intended wallet, and non-owners and normal users are denied. Check collision refusal, tampered payload rejection, cleanup and elapsed time against proposed recovery objectives. |
| Cloud Auth recovery proof | Request a synthetic-only source and empty destination, up to four identities and the bounded fixture set above. Approve a separate short-lived recovery operator and encrypted key custody before any export. Test password sign-in with the expected hash parameters, completion of Google sign-in under the restored UID, disabled-account denial, a reviewed administrator record, revocation/fresh sign-in, and fixture destruction. Keep credentials and signing material separate from the archive under authorized custody. Verify provider setup, cleanup, and session invalidation independently. Keep export/import permissions off the runtime identity. [Firebase Auth import](https://firebase.google.com/docs/auth/admin/import-users) · [Firebase CLI export](https://firebase.google.com/docs/auth/import-export-users-cli) |
| Provider outage and public safety | Propose up to 24 API requests, concurrency two, 30 estimated Firestore reads and zero data mutations during the fault phase. Start with local mocks for certificate timeout, OAuth denial, account-lookup errors, Firestore wallet and profile read errors, and recovery. Use fixtures separately inventoried under authorized setup and cleanup. A later hosted drill needs a dedicated isolated Worker or an equally isolated test environment with synthetic records. Protected APIs must deny access or return a sanitized 503 without revealing private data or performing unauthorized changes. Auth-only outages should leave anonymous card lookups working when the shared OAuth and Firestore paths remain healthy. Firestore lookup failure should return a sanitized unavailable response with no stale profile or contact data. Restore normal behavior and compare health, no-store responses and diagnostics. |
| Monitoring and sign-off | In a tabletop drill, assign the monitor, incident lead and rollback decision-maker. Review public and protected health, provider errors, edge and application 429s, 5xx/resource limits, CPU/wall time, Firestore consumption and available quota. Walk through separating an Auth outage from Firestore exhaustion, pausing public reads while preserving authorized access, logging aggregate status and recovering a known-good release. Obtain approval for data removal, backup retention, privacy/legal review, key custody, and incident communications. No founder identities or production backups are part of the drills. |

Local validation can test fault paths with injected provider responses. A live provider-outage gate remains open until an approved isolated exercise provides hosted evidence. The original live development project is outside all restore targets. [Backup and recovery baseline](backup-and-recovery.md) · [Founder operations](operations-runbook.md)
