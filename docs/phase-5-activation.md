# Phase 5 wallet activation

## Customer flow

Scan an unactivated SAVI card to open the welcome page at `/c/:id`. Continue to `/activate/:id` and sign in or register. SAVI carries that exact activation route through authentication and email verification. The PIN field is available to a verified customer after SAVI issues a PIN for the wallet. Both English and Arabic layouts accept eight digits, preserve leading zeroes, and support keyboard submission. The Arabic form also accepts Arabic-Indic digits.

Successful activation links the wallet to the signed-in account and places the wallet in Personal Mode. The confirmation identifies the wallet and links to My Wallets at `/dashboard`. The dashboard shows the account's owned-wallet count and paginated list, activation dates, availability, and read-only operating modes. The customer can scan another wallet and activate it with the same account. The complete dashboard and shared profile editing belong to Phase 6. Live public profile and recovery data belong to Phase 7.

After a conflict or an interrupted response, the browser checks activation status without sending the PIN again. If the transaction committed, only the owner receives the activation confirmation. The same confirmation works after a reload, including if an administrator subsequently disabled the wallet. A well-formed POST replay by that owner returns the same success with no writes, and a competing account receives HTTP 409. If the status request fails, the browser asks the customer to check status before it accepts another PIN.

## Transaction and privacy

The Worker verifies the Firebase ID token and requires a verified email for both activation routes. The wallet URL identifies the wallet. Ownership comes from the verified token. The request accepts one field, `pin`, as an eight-digit string in a bounded JSON body.

The transaction reads the wallet, its current activation secret, and the wallet and account rate-limit records together. It checks wallet availability and the persisted lockouts before comparing the wallet-bound HMAC verifier with Web Crypto. A successful commit assigns the owner, sets the lifecycle to activated, switches to Personal Mode, sets the PIN status to consumed, and clears the stored verifier. Firestore uses server timestamps for activation, wallet update, and PIN consumption. Failed commits leave ownership and the secret unchanged.

Five failed guesses in 15 minutes lock the wallet and ten lock the account. A lock lasts 15 minutes from the triggering guess. The Worker commits the failure and lock before returning the error. The two scopes are independent, and regeneration preserves attempt history. During a lock the API returns HTTP 429 with `Retry-After`. Malformed requests and unavailable wallets are rejected before comparing a PIN.

Both customer activation and administrator PIN or availability changes read the current wallet in a transaction. A successful activation blocks regeneration and further claims. A committed regeneration makes the old PIN invalid. A committed disable blocks subsequent activation. When the claim commits first, a later disable leaves ownership and PIN consumption intact. Contention retries re-read authoritative state and are bounded by the existing three-attempt transaction policy.

The browser clears the PIN field on submission. The PIN is sent only in the request body and is excluded from navigation, storage, responses, and logs. The status route returns only its state, and the public card API still returns only the public card state. Owner queries filter by the verified token subject and activated lifecycle. List and detail responses allow only the wallet ID, activation timestamp, availability, and operating mode. A detail request for another customer's wallet returns HTTP 403 without exposing who owns it. Firestore Security Rules continue to deny direct clients access to managed documents.

## API and request budget

| Route | Successful response | Firestore requests with warm credentials and no conflicts |
| --- | --- | ---: |
| `GET /api/wallets/:id/activation` | `{state}` with `ready`, `pendingPin`, `missing`, `disabled`, `claimed`, `unavailable`, or owner-only `activated` | 1 |
| `POST /api/cards/:id/activate` | `{ "state": "activated" }` | 3 |
| `GET /api/me/wallets` | Up to 12 owned wallets, a continuation cursor when available, and the owned count on the first page | 1 normally, 2 on a first page with more results |
| `GET /api/me/wallets/:id` | One owned-wallet summary | 1 |

The POST uses transaction start, a single batch of four document reads, and commit. A new activation writes two records. A failed guess writes the two rate-limit records and the wallet's activation secret counters. The Worker verifies the Firebase token on every request and reuses the existing certificate and OAuth caches. It also reuses its imported HMAC key for the same secret. These routes require no administrator document lookup. The wallet list uses document-name ordering with equality filters and reads at most 13 records per page, including lookahead. A first page with more results uses a separate Firestore count aggregation. The equality, cursor, and count queries passed on live Firestore with the existing indexes. [Firestore indexes](https://firebase.google.com/docs/firestore/query-data/index-overview)

## Local validation on 2026-12-01

| Check | Result |
| --- | --- |
| TypeScript, production build, and `savi-dev` build | Passed |
| Browser and Worker suite | 24 passed after the Firestore contention correction, including signed-token rejection, same-origin continuation, and streamed transaction error handling |
| Firebase Auth and Firestore emulator suite | 14 passed, including seven Phase 5 cases |
| Local workerd smoke | All six route checks passed. Health returned 200, protected anonymous requests returned 401, and GET on the submit route returned 405 with `Allow: POST`. |
| Wrangler deployment dry run | Passed on `wrangler.savi-dev.jsonc`. The corrected Worker bundle was 92.94 KiB and 23.91 KiB compressed. The scan covered 35 files and found no private validation files or bundled credential material. |

The emulator verified one-time PIN consumption, leading zeros, rejection of another wallet's PIN, persistent wallet and account locks, simultaneous invalid attempts, competing claims, and both commit orders for activation versus regeneration and disabling. Same-owner concurrent requests both returned success with one consumption. A simulated upstream conflict forced a real emulator rollback on each of three attempts and left no partial writes. A separate rejected Firestore commit preserved the original owner and verifier state.

The browser started at a QR destination, registered and verified a local email/password account, and recovered a dropped activation response through the authenticated status route without re-sending the PIN. It also exercised Arabic-Indic paste, keyboard submission, the new dashboard's error recovery and empty and populated states, and EN and AR layouts at 320 px. A separate Auth emulator test used a verified Google-provider fixture and verified activation, two pages of owned wallets, exclusion of a foreign wallet, and fresh administrator statistics. The Auth emulator issues unsigned tokens. Signed-token tests ran separately with a local RSA key. [Firebase Auth emulator behavior](https://firebase.google.com/docs/emulator-suite/connect_auth)

The Phase 4 emulator regressions also passed for card generation, QR preview, PNG, SVG, PDF and ZIP export, PIN issuance and regeneration, availability, and the Control Center.

## Files

- Created `worker/src/activation.ts`, `worker/src/ownedWallets.ts`, `src/pages/WalletActivation.tsx`, `src/pages/MyWallets.tsx`, and this guide.
- Updated Worker routing, the Firestore REST client, API errors and request validation, PIN and rate-limit utilities, and shared wallet types.
- Updated the React card and account pages, API client, English and Arabic dictionaries, and wallet list styles. The existing `/c/:publicId`, `/activate/:publicId`, and `/dashboard` URLs handle the Phase 5 workflow.
- Updated the emulator and Worker tests, project spec, progress log, README, API and security references, and Phase 4 administrator guide.

## Release gate

The implementation uses the existing wallet, activation-secret, and rate-limit documents. The repository has no new Firestore index configuration, rule, Worker secret, service, or billing change. The founder approved development deployment and isolated remote validation for `savi-dev`. On 2026-12-01, the founder confirmed all 18 manual acceptance checks on the deployed application, including live Google authentication continuation and mobile QR activation. The automated live suite used disposable email/password accounts, and the local emulator exercised a Google-provider fixture. See the [founder checklist and remote validation evidence](phase-5-remote-validation.md#founder-acceptance).

The founder accepted Phase 3 and Phase 4 remote development validation. Authenticated timings on the original Phase 3 release are unavailable, and the Phase 4 release supplied replacement evidence for those routes. Phase 4's concurrent-generation CPU spike of 12.619 ms remains a documented risk. Phase 5 development validation is complete on Workers Free and Firebase Spark. Phase 6 awaits explicit founder approval. See the [Phase 3 results](phase-3-remote-validation.md#authenticated-performance-gate), [Phase 4 results](phase-4-remote-validation.md#performance-and-security-hardening-review), and [Phase 5 technical review](phase-5-remote-validation.md#final-technical-review).

Full CSP enforcement and Firebase ID token revocation and disabled-account validation remain mandatory before production.
