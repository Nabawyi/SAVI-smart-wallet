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
| `ACTIVATION_PIN_SECRET` | 32 cryptographically random bytes represented as 64 hex characters for future PIN helpers |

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

Future wallet and profile mutation routes must validate an exact JSON schema before mapping to explicit Firestore fields. Wallet routes must read the authoritative wallet record under the transaction used for ownership-sensitive mutations. Public card routes must construct a public field allowlist from the current wallet mode and availability. QR issuance and activation will use create-only writes and preserve permanent wallet identifiers. Their full product contracts remain in `PROJECT_SPEC.md`.

## Tests and structure

Run `npm run typecheck`, `npm test`, and `npm run build`. With Java and Firebase CLI installed, run `firebase emulators:exec --only auth,firestore --project demo-savi "npm run test:emulator"`. The Worker router is in `worker/src/index.ts`, authorization in `authorization.ts`, and the backend Firestore client and value codecs in `worker/src/firebase/`.

### Private live Firestore validation

Confirm the selected Spark project is approved for development testing and contains no production customer data. From the checkout, run:

```sh
node scripts/phase3-live-validation.mjs --approved-development-project <project-id>
```

The runner requires the matching project ID in `.dev.vars` and `.env.local`. It uses the existing Firestore client in a separate local workerd instance and a fresh signed-out Chromium session. Set `SAVI_BROWSER_PATH` to an installed Chromium-based browser executable if needed. The runner logs the project ID, unique run ID, and sanitized results.

A private transport maps the client's typed fixture paths into `_phase3_validation`. The app Worker's collection allowlist stays unchanged. The runner's delete check uses the same authenticated REST transport with an update-time precondition after matching the run marker. If an interruption prevents cleanup, use the logged run ID to identify and manually remove only its marked records.
