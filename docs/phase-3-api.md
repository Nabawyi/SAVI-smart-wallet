# SAVI Phase 3 API

## Local development

Run `npm run build` followed by `npm run dev:worker`. This serves static assets and the API on `http://127.0.0.1:8787`. For frontend hot reload, also run `npm run dev` and open `http://127.0.0.1:5173`. Vite proxies `/api` on that origin to Wrangler. Use `npm.cmd` in PowerShell if script execution is disabled.

```sh
curl http://127.0.0.1:8787/api/health
curl -i http://127.0.0.1:8787/api/me
curl -i http://127.0.0.1:8787/api/unknown
```

Expect HTTP 200, 401, and 404 respectively, even without Worker secrets. All three respond with JSON. For authenticated smoke checks, sign in to the disposable Firebase project through the app and open `/admin`, or call `apiGet('/api/me')` from the Vite version of the app through `/src/auth/apiClient.ts`. Avoid printing tokens and private identity fields.

Copy `.env.example` to `.env.local` if needed. Use the same Firebase project for the public web configuration and the Worker. `VITE_PUBLIC_BASE_URL` is the local app origin. `VITE_QR_PRODUCTION_BASE_URL` reserves the future QR origin. The production domain is unnecessary for local testing.

Copy `.dev.vars.example` to the repository-root `.dev.vars`. Fill in the following values locally. Wrangler only binds the declared server variables. For an approved remote environment, use interactive Wrangler secret prompts. [Wrangler secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

| Name | Value |
| --- | --- |
| `FIREBASE_PROJECT_ID` | Disposable Spark project ID |
| `FIREBASE_CLIENT_EMAIL` | Dedicated service account under the test project |
| `FIREBASE_PRIVATE_KEY` | Service account PKCS#8 PEM key from its key file |
| `ACTIVATION_PIN_SECRET` | 32 cryptographically random bytes represented as 64 hex characters for wallet PIN issuance and verification |

Use dotenv syntax for `.dev.vars`. Write one assignment per line and end quoted values at the closing quote. A quoted PKCS#8 key may contain literal or escaped newlines. Restart local Wrangler after editing the file if the running Worker still has the previous bindings.

Create a default Firestore Standard database in the disposable project and apply `firestore.rules`. Give the dedicated service account only the IAM permissions required for Firestore entity reads, writes, and transactions. Prefer a narrowly scoped custom role where supported. The predefined Cloud Datastore User role is the documented data-access fallback for the disposable project. [Firestore IAM](https://firebase.google.com/docs/firestore/security/iam)

Firebase Auth emulator tokens are unsigned. Use Firebase-signed tokens from the disposable project for live Worker authorization checks. Emulator integration tests use isolated data and explicitly mocked backend authorization where needed.

## Administrator bootstrap

1. With the founder's approval, sign in to the disposable Firebase project as the intended administrator and verify the account's email.
2. In Firebase Console, open Authentication → Users and copy that account's UID.
3. With authorized console access, create `admins/{UID}` in Firestore. Set field `uid` to that exact UID as a string and `createdAt` to a Firestore timestamp. Confirm there is only one administrator document.
4. Sign in to SAVI as that account and open `/admin`. Confirm ordinary accounts receive HTTP 403 from the administrator health route. Remove the document to withdraw application administrator access.

The API has no administrator creation or promotion route. The administrator check reads the Firestore record on every authorization check.

## Contracts

Every response is JSON and carries `Cache-Control: no-store`. Send `Authorization: Bearer <Firebase ID token>` for authenticated requests. The API derives identity exclusively from the verified token.

| Method and route | Permission | Success data |
| --- | --- | --- |
| `GET /api/health` | Public | `{"status":"ok"}` |
| `GET /api/me` | Authenticated | `uid`, `email`, `emailVerified`, `displayName`, `isAdmin`. The email and display name can be null. |
| `GET /api/admin/health` | Verified email and matching administrator record | `{"status":"ok","firestore":"reachable"}` |

Success uses `{success:true,data:…}`. Errors use `{success:false,error:{code,message}}`. Status 401 means authentication is missing or invalid. Status 403 means the required permission is absent. Status 503 means a required configuration or dependency is unavailable. An unknown route returns 404 and the wrong method on a defined route returns 405. Reusable error handling also provides 400, 409, 413, 415, 429, and 500.

### Phase 4 wallet contracts

Administrator endpoints require a valid Firebase ID token, verified email, and matching administrator record. Write requests require JSON and reject unknown or missing fields. Public card reads return a state allowlist.

| Method and route | Input and success data |
| --- | --- |
| `GET /api/admin/stats` | Counts `total`, `activated`, `unactivated`, `lost`, `disabled`, `pinsIssued` |
| `GET /api/admin/wallets` | Optional exact `id`, or one `filter` and `value` pair, optional `limit` (1–25) and `cursor`. Returns `wallets` and `nextCursor`. Filters are `batchId`, `lifecycleStatus`, `mode`, `isEnabled`, and `pinStatus`. |
| `GET /api/admin/wallets/:id` | Wallet ID, batch ID and label, creation and activation dates, lifecycle, mode, availability, PIN state and version |
| `POST /api/admin/wallets/generate` | `requestId`, `batchId`, optional `batchLabel`, and `quantity` (1–5). Returns the batch ID and confirmed wallet IDs. Use random canonical wallet-ID-format values for the request and batch IDs. Keep payload stable on retry. |
| `POST /api/admin/wallets/:id/generate-pin` | Empty object. Returns the new `pin`, `pinStatus` and `pinVersion`. |
| `POST /api/admin/wallets/:id/regenerate-pin` | `confirm: true` and the current `pinVersion`. Returns the new `pin`, `pinStatus` and `pinVersion`. HTTP 409 means stale version or ineligibility. HTTP 429 means the regeneration limit is active. |
| `PATCH /api/admin/wallets/:id/availability` | `isEnabled` boolean and `confirm: true`. Returns the updated wallet summary. |
| `GET /api/cards/:id` | Public. Returns `state` of `unactivated`, `activated`, or `disabled`. Invalid or unknown IDs receive HTTP 404. |

See the [Phase 4 administrator guide](phase-4-admin.md) for the operational workflow.

### Phase 5 activation contracts

| Method and route | Input and success data |
| --- | --- |
| `GET /api/wallets/:id/activation` | Returns `{state}` with `ready`, `pendingPin`, `missing`, `disabled`, `claimed`, `unavailable`, or `activated`. The last state is available only to the verified owner. |
| `POST /api/cards/:id/activate` | JSON with exactly one `pin` field, an eight-digit string. The Worker assigns ownership to the verified Firebase subject and returns `{state:"activated"}` after committing. An owner replay returns the same result without writing. |
| `GET /api/me/wallets` | Up to 12 owned wallets with `publicId`, `activatedAt`, `isEnabled`, and `mode`. The first page returns `total`. Pass `nextCursor` as the sole optional `cursor` parameter. |
| `GET /api/me/wallets/:id` | The same summary for a single owned wallet. Unknown or foreign wallets return HTTP 403. |

All four routes require a valid Firebase ID token and a verified email. Only the wallet list accepts a query parameter. The POST returns HTTP 422 `INVALID_PIN` after recording a failed guess, HTTP 429 `RATE_LIMITED` with `Retry-After` when a lock applies, or HTTP 409 `CONFLICT` for an ineligible wallet or exhausted transaction contention. On a conflict or a lost response, check status before another PIN entry. See the [Phase 5 activation guide](phase-5-activation.md).

### Phase 6 customer profile contracts

All three routes require a verified Firebase account. The Worker reads the verified subject to find the profile, and it sets `Cache-Control: no-store` for both success and error responses. Profile reads return `personal`, `recovery`, `eligible`, `versions`, and `readiness`. A verified account without an activated wallet can read its own profile view and receives HTTP 403 `PROFILE_INELIGIBLE` on a save.

| Method and route | Input and success data |
| --- | --- |
| `GET /api/me/profile` | Returns the profile view. The sole optional query `overview=1` adds `counts.total`, `counts.enabled`, `counts.disabled`, and up to four owned-wallet summaries. |
| `PATCH /api/me/profile/personal` | JSON with the current personal `version` and one or more editable fields, `fullName`, `professionalTitle`, `bio`, `phone`, `whatsapp`, `publicEmail`, `website`, `socialLinks`, or `hiddenPersonalContacts`. Each link has `platform`, `label`, `url`, and optionally `visible`. Returns the updated profile view. |
| `PATCH /api/me/profile/recovery` | JSON with the current recovery `version` and one or more of `recoveryPhone`, `recoveryWhatsapp`, `rewardMessage`, or `hiddenRecoveryContacts`. Returns the updated profile view. |

The hidden-contact arrays accept only contact keys within their profile section. An empty array makes all populated contacts in that section eligible for publication. A social link marked `visible: false` is available to the owner and omitted from anonymous reads. Existing records inherit their saved publication choice. Public card responses omit the visibility metadata and require the active wallet mode's publication marker. Keep the visibility-aware Worker when rolling back frontend assets, since older Worker versions do not filter these private preferences.

The local MVP refinement adds optional `publication: { walletId, modeVersion }` to either profile PATCH. The verified subject must own the enabled, activated wallet, and its current mode must match the section. Publishing recovery details requires a recovery contact. A single Firestore transaction checks the section version, wallet mode version, and persistent write limit. It saves the section, advances the counter and sets the selected wallet’s publication marker if needed. Its response includes the updated owner-only `publishedWallet` summary. A stale version, mode mismatch, or disabled wallet returns 409. Cross-account targets return 403. Rejection commits no changes.

Omitted fields stay at their saved values. An empty optional string or empty link array clears that value. Unexpected properties and invalid fields return HTTP 400. An oversized body returns HTTP 413. A stale version returns HTTP 409 and the caller can reload and review. The persistent account limit returns HTTP 429 with `Retry-After`. The wallet list's first-page total uses a Firestore aggregation. Subsequent pages retain cursor-based pagination.

The Phase 6 development release returns wallet state on public card requests. Its profile, overview, wallet list, and wallet detail queries passed with the existing development indexes. [Phase 6 dashboard guide](phase-6-customer-dashboard.md), [Live contract results](phase-6-remote-validation.md#live-validation)

### Phase 7 wallet modes

| Method and route | Input and success data |
| --- | --- |
| `PATCH /api/me/wallets/:publicId/mode` | Requires a verified Firebase account and an enabled activated wallet it owns. JSON with required `mode` of `personal` or `lost`, optional current `version`, and optional boolean `publish` defaulting to true. When publishing Lost Mode, the owner interface includes the `recoveryVersion` it displayed for review. A changed version or missing recovery contact then returns `409` before any wallet update. Returns the owner's wallet summary. |
| `GET /api/cards/:publicId` | Public state and, for an enabled activated wallet whose owner published its current mode, only that mode's explicitly provided profile fields. Missing or invalid wallets return HTTP 404. |

Owner wallet summaries now include `modeVersion` and `profilePublished`. Clients use `version` to reject an edit against a newer wallet mode. A request without a version applies to the current authorized wallet state in the transaction. For `publish: false`, send the current `mode` to hide profile details while retaining that mode. Unexpected fields or invalid values return 400. An unverified or non-owner request returns 403. A stale version or disabled wallet returns 409. Admin statistics also include the count of wallets in Personal Mode.

Disabled and unactivated responses contain only `state`. Activated Personal Mode with details hidden returns only `state: "activated"`. An activated Lost Mode card with details hidden also includes `mode: "lost"`. A published profile uses the `profile` object for its mode. Empty optional fields are omitted. There is no public profile selector, coordinate endpoint, or alternate query-based mode. [Public response examples](phase-7-public-modes.md#public-response-contract)

The deployed Phase 7 contract passed live status, projection and conflict checks. Explicitly hidden wallets stayed hidden after an administrator disabled and re-enabled them. The deployed API provided cache controls on public lookups and rejected direct cross-account mode edits. [Phase 7 live contract results](phase-7-remote-validation.md#live-functional-and-privacy-checks)

## Tests and structure

Run `npm run typecheck`, `npm test`, and `npm run build`. With Java and Firebase CLI installed, run `firebase emulators:exec --only auth,firestore --project demo-savi "npm run test:emulator"`. The Worker router is in `worker/src/index.ts`, authorization in `authorization.ts`, and the backend Firestore client and value codecs in `worker/src/firebase/`.

### Private live Firestore validation

Confirm the selected Spark project is approved for development testing and contains no production customer data. From the checkout, run:

```sh
node scripts/phase3-live-validation.mjs --approved-development-project <project-id>
```

The runner requires the matching project ID in `.dev.vars` and `.env.local`. It uses the existing Firestore client in a separate local workerd instance and a fresh signed-out Chromium session. Set `SAVI_BROWSER_PATH` to an installed Chromium-based browser executable if needed. The runner logs the project ID, unique run ID, and sanitized results.

A private transport maps the client's typed fixture paths into `_phase3_validation`. The app Worker's collection allowlist stays unchanged. The runner's delete check uses the same authenticated REST transport with an update-time precondition after matching the run marker. If an interruption prevents cleanup, use the logged run ID to identify and manually remove only its marked records.


## Phase 8 local API changes

Protected routes add one authoritative Firebase Auth account lookup before role or ownership checks. Revoked, disabled and deleted sessions receive 401, and sensitive routes require the current email and signed claim to agree. A provider/configuration failure returns 503. Public health and anonymous card scans skip the account lookup. Well-formed anonymous card reads use the edge rate-limit binding before Firestore and return 429 with a 60-second Retry-After on rejection. Direct malformed IDs return 404. [Local security audit](phase-8-security-audit.md)

## Private order API

All routes under `/api/admin/orders` use the existing signed Firebase token, authoritative account check and current verified administrator document. Responses are no-store. Use JSON bodies for search and mutations. An order ID is a 32-character lowercase hexadecimal digest of the normalized immutable reference. API paths contain only opaque identifiers.

| Method and path relative to /api/admin/orders | Request and result |
| --- | --- |
| POST / | reference, customer, phone and optional email, notes. Returns id. Duplicate normalized references conflict. |
| POST /search | Optional search, delivery, state, cursor. Returns up to 20 administrator-only rows with id, reference, customer, phone, delivery, walletCount, updatedAt and states, plus nextCursor. Search details stay in the body. |
| GET /summary | Four current counts with units defined in the founder guide. One batch of eight fixed summary shards. |
| GET /:id | Purchase fields, server timestamps, version, delivery and per-wallet allowlisted state, availability, PIN version/status and confirmed channel. Reads one bounded order snapshot. |
| PATCH /:id | version and either delivery alone or customer, phone, email and notes. Closed orders reject edits. Delivered orders can close. Contact changes conflict after issuance. |
| POST /:id/link | version, walletId, pinVersion from preview. Validates association, ownership, availability and capacity. Withdraws an existing standalone verifier. |
| POST /:id/generate-pin, /:id/regenerate-pin | version, walletId and pinVersion. Regeneration additionally requires confirm=true. One successful response contains pin, pinVersion and pinStatus. |
| POST /:id/confirm-sent | version, walletId, pinVersion, channel (whatsapp/email). Requires a current issued PIN and an eligible delivered wallet. Email requires an order email. |
| POST /:id/release | version, walletId, pinVersion, recovered=true. Requires closed order and an unactivated wallet. Removes current verifier and clears association atomically. |

Private collections are `orders` (purchase, active wallet IDs, version, server timestamps, creating/last editing admin, counts and hashed search keys), `orderReleases` (order and wallet IDs, prior version, administrator and server time), and `orderTotals` (eight fixed count shards). Wallets gain only the active order ID and current sending metadata. Previously generated wallets with missing fields remain standalone. The order's counts and filter keys are transactional reporting projections. Detail views derive each wallet's status directly from canonical lifecycle, availability, PIN and sending fields plus manual delivery. Customer activation, administrative disabling and generation/regeneration update projections in the same transaction.

Single-field array indexing supports combined exact search, delivery and activation filters. A query retrieves at most 21 projected documents ordered by name, with an exclusive document-name cursor. The list derives its state labels from the existing transactional filter keys without reading wallet documents per row, and the response omits the keys themselves. Links are bounded to 20 per order. A transaction may read the linked wallets in one batch. Summary reads stay bounded as the number of orders grows. Existing admin wallet issuance endpoints now conflict on order-linked wallets. The original customer activation endpoint checks delivered status inside its transaction. Public and customer response field allowlists are unchanged. [Founder guide](admin-order-activation-workflow.md)


## Easy Orders release settings

`GET /api/admin/integrations/easyorders` requires the current administrator identity and returns an explicit allowlist of settings, configuration booleans, missing secret names, the same-origin webhook URL, and sanitized activity timestamps/outcomes. It never returns secret values. `PATCH` accepts exactly `version`, `duplicateMinutes` (1-1440), `addressHours` (1-24), `walletProducts` (up to 50 whitespace-separated product IDs), `messageEn` and `messageAr` (up to 2000 characters each). Nonempty templates must contain `{{customer}}` and `{{wallets}}`. Concurrent stale saves return 409. Settings use private `integrationSettings/easyorders`; bounded activity uses `integrationEvents/easyorders`. Existing deny-all client rules cover both.

`POST /api/admin/orders/:id/prepare-delivery` additionally returns the saved bilingual templates alongside current, verified wallet/PIN pairs. Mapped wallet quantities determine completeness. All delivery endpoints require eligible order and wallet state. The frontend allowlist includes review, imported assignment, delivery preparation and settings routes.
