# Phase 3 remote Cloudflare validation

## Scope and preflight

The founder approved a temporary `savi-dev` Worker on Workers Free and confirmed that `savi-smart-platform` is a Firebase Spark development project with no production customer data. Cloudflare preflight found one signed-in account, zero subscriptions, and no existing `savi-dev` Worker. The account had no `workers.dev` subdomain. On 2026-11-30 Cloudflare registered the approved `savi-smart-platform` subdomain and deployed `savi-dev` at [savi-dev.savi-smart-platform.workers.dev](https://savi-dev.savi-smart-platform.workers.dev). The deployment version was `0a737e5f-c211-48fa-b4d2-3f5cfebabe5e`.

The isolated Wrangler configuration builds and uploads the same application Worker with a separate Static Assets build. It keeps API routing ahead of SPA fallback, disables version preview URLs, and enables Workers invocation logs with full sampling and query-string redaction. TypeScript, the development asset build, and the Wrangler dry run passed. The dry run bundled 25 static files and a 65.21 KiB Worker (17.45 KiB gzip). A local scan confirmed the generated files contained no configured private key material, PIN secret, environment files, or private validation runners.

The production build, all 21 browser and Worker regression tests in Brave, and all 5 Firebase emulator tests in `demo-savi` also passed.

## Deployment and secrets

Run these commands from the repository root after confirming the approved account and its `workers.dev` subdomain.

```powershell
npm.cmd exec -- wrangler whoami
npm.cmd run build:remote-dev
npm.cmd exec -- wrangler deploy --dry-run --config wrangler.savi-dev.jsonc
npm.cmd exec -- wrangler deploy --config wrangler.savi-dev.jsonc --name savi-dev --secrets-file .dev.vars.savi-dev
```

Prepare the ignored local `.dev.vars.savi-dev` file with `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, and `ACTIVATION_PIN_SECRET`. Set the project to `savi-smart-platform`. Prefer a disposable key for the dedicated development service account with Cloud Datastore User permissions. Store the complete private key as a quoted PEM value and generate a separate PIN secret with at least 32 random bytes. The deploy command reads these values into Worker Secrets. Keep the file outside the asset output, out of source control, and out of chat and logs. [Cloudflare Worker Secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

For this deployment, Wrangler used the existing dedicated development service-account key and a newly generated 32-byte development PIN secret distinct from the local secret. The temporary upload file was removed after the command. Cloudflare reported all four bindings as `secret_text`, the `workers.dev` route enabled, version previews disabled, and invocation logs enabled with query-string redaction.

## Firebase and browser verification

In the `savi-smart-platform` Firebase project, open **Authentication → Settings → Authorized domains → Add domain** and enter `savi-dev.savi-smart-platform.workers.dev` without a scheme or path. Keep the application’s configured Firebase auth domain `savi-smart-platform.firebaseapp.com`. Verification and password reset both use the default Firebase email action handler with no custom continue URL. Use approved test accounts to verify Google sign-in, email/password sign-in, verification and reset delivery, and sign-out. Exercise the English and Arabic UI and check the same-origin administrator request in the browser without exporting request headers. [Firebase Google sign-in](https://firebase.google.com/docs/auth/web/google-signin) · [Firebase email action handlers](https://firebase.google.com/docs/auth/custom-email-handler/)

## HTTP and invocation measurements

```powershell
$saviDevUrl = 'https://savi-dev.savi-smart-platform.workers.dev'
node scripts/phase3-remote-smoke.mjs $saviDevUrl anonymous
node scripts/phase3-remote-smoke.mjs $saviDevUrl normal
node scripts/phase3-remote-smoke.mjs $saviDevUrl admin
```

The anonymous run checks public health, protected routes with missing and invalid credentials, and direct navigation to the login, card, and administrator routes. For the authenticated runs, use an ignored `.env.savi-dev-test.local` file with `NORMAL_TEST_EMAIL`, `NORMAL_TEST_PASSWORD`, `ADMIN_TEST_EMAIL`, and `ADMIN_TEST_PASSWORD` for approved verified test accounts. The runner keeps tokens in memory and outputs only route, status, matching checks, Cloudflare Ray IDs, and time windows. Google-only browser sign-in is a separate check.

Each run samples one route 15 times and adds the authorization controls. In Cloudflare Workers & Pages → `savi-dev` → Observability, use invocation logs or Query Builder to match the smoke-test time window and Ray IDs. Use `$workers.cpuTimeMs` and `$workers.wallTimeMs` for minimum, median, P95, and maximum. Report the count, status distribution, unexpected errors, and resource-limit outcomes. With 15 requests, nearest-rank P95 is the maximum. Compare cold and warm samples only if runtime evidence identifies them. Workers Free allows 10 ms of CPU per invocation. [Workers invocation timing](https://developers.cloudflare.com/changelog/post/2025-04-09-workers-timing/) · [Query Builder](https://developers.cloudflare.com/workers/observability/query-builder/) · [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)

## Results

| Check | Result |
| --- | --- |
| Temporary deployment and URL | Wrangler exited successfully. Cloudflare confirmed the deployed route and secret bindings. |
| Health | 15 of 15 JSON responses returned HTTP 200. |
| Missing and malformed bearer tokens | Both protected endpoints returned HTTP 401 for each case, 4 of 4. |
| Live Firebase certificate retrieval | A request with a published Firebase key ID and deliberately invalid signature returned HTTP 401. Cloudflare recorded one upstream request, 3.495 ms CPU, and 28.377 ms wall time. Given this route and an invalid signature, the Worker only makes an upstream request for Firebase's public certificates. |
| Direct signed-out browser access to Firestore | A read from the deployed origin of a disposable document path returned HTTP 403 `PERMISSION_DENIED`. The check created no document. |
| Direct SPA navigation | `/login`, `/c/demo-lost`, and `/admin` each served HTML with HTTP 200. |
| Firebase Authorized Domain, email/password sign-in, Google Sign-In | Passed in the founder’s manual tests on the deployed site. |
| Administrator access and normal-user administrator denial | Passed in the founder’s manual tests on the deployed site. |
| Valid Firebase ID token, service-account OAuth, Firestore administrator read | The founder saw the remote administrator success screen. The deployed code displays that screen only after the same-origin API returns HTTP 200 with `firestore: reachable`, which requires a verified token and an OAuth-authorized read of the matching administrator document. |
| Bilingual browser UI and signed-out navigation | Chromium at 320 px displayed English and Arabic sign-in, persisted the Arabic RTL setting, and redirected signed-out `/admin` to sign-in. |
| Cloudflare CPU, wall time, request count, error rate, and resource limits | The client recorded 19 expected API responses. Cloudflare's adaptive dataset returned 17 invocation samples with zero runtime errors. |
| Workers Free compatibility and optimization | Public health and the sampled 401 responses were below the 10 ms invocation CPU budget. The controlled series below covers the authenticated endpoints on the current development release. |

Before production, enforce the full application CSP after browser validation of sign-in and account actions, and implement and validate Firebase token revocation and disabled-account handling. The full CSP is currently report-only. Token verification checks signature, issuer, audience, and expiration. Removing an administrator document takes effect on the next administrator request. See the [Phase 3 security notes](phase-3-security.md).

Cloudflare Workers GraphQL Analytics queried `workersInvocationsAdaptive` for `savi-dev`, grouped by HTTP response and runtime status. Cloudflare reports CPU and wall time in microseconds. The table converts both to milliseconds. The anonymous batch ran from 05:17:24 to 05:17:28 Cairo time.

| Case | Recorded invocations | Status | CPU min / P50 / P95 / max (ms) | Wall min / P50 / P95 / max (ms) | Runtime errors |
| --- | ---: | ---: | --- | --- | ---: |
| `/api/health` | 15 | 200 | 0.168 / 0.230 / 0.313 / 0.313 | 0.355 / 0.586 / 0.657 / 0.657 | 0 |
| Protected routes, anonymous or malformed bearer | 2 of 4 | 401 | 0.209 / 0.209 / — / 0.488 | 0.466 / 0.466 / — / 0.721 | 0 |

Cloudflare reported no isolate-start CPU in the main batch. Two separate health requests recorded isolate starts of 4.271 ms and 5.333 ms. Their invocation CPU was 0.235 ms and 0.332 ms, and their invocation wall time was 0.475 ms and 0.681 ms. Cloudflare reports isolate-start CPU separately from invocation CPU. A follow-up health request had 0.122 ms CPU, 0.319 ms wall time, and no isolate-start CPU. The distinct timings show an isolate start and a request with no recorded start. The graph cannot establish whether the requests used the same isolate.

The 401 group is too small for a meaningful P95. The two remaining 401 responses were verified by the client only. The Workers Observability query API returned HTTP 403 for the Wrangler OAuth session, so the report uses the account's Workers GraphQL Analytics. [Cloudflare Workers GraphQL metrics](https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-workers-metrics/)

## Authenticated performance gate

The founder confirmed Phase 3 validation and authorized Phase 4. The original Phase 3 release has no attributable authenticated timing samples. On 2026-12-01, the isolated runner closed the authenticated timing gap for the same two endpoints on the current `savi-dev` release.

| Endpoint | Cloudflare samples / requests | HTTP | CPU min / median / P95 / max (ms) | Wall min / median / P95 / max (ms) |
| --- | ---: | ---: | --- | --- |
| `GET /api/me`, verified administrator | 19 / 20 | 200 | 0.780 / 1.080 / 1.599 / 1.599 | 154.619 / 210.527 / 311.972 / 311.972 |
| `GET /api/admin/health`, verified administrator | 17 / 20 | 200 | 0.843 / 1.030 / 5.134 / 5.134 | 138.634 / 272.958 / 932.390 / 932.390 |
| `GET /api/admin/health`, verified normal user | 5 / 5 | 403 | 1.022 / 1.201 / — / 6.309 | 148.883 / 302.920 / — / 862.693 |

Both disposable accounts returned the expected role and verified-email state before test data creation. The administrator health response confirmed Firestore reachability on all 20 requests. These requests require Firebase ID token verification and a successful service-account OAuth-authorized Firestore read. Cloudflare GraphQL Analytics supplied the timings from dedicated route windows and reported no CPU or memory limit outcomes. Both authenticated series met the 5 ms median and 8 ms P95 engineering targets. The normal-user control is too small for a meaningful P95. The other Phase 4 routes have separate timing and CPU headroom findings. Full CSP enforcement and Firebase token revocation validation remain mandatory before production. See the [Phase 4 performance and security review](phase-4-remote-validation.md#performance-and-security-hardening-review).

## Cleanup

To take the temporary site offline, disable the `workers.dev` route for `savi-dev` under **Settings → Domains & Routes** in Cloudflare. To remove the Worker and its deployed bindings, use the command below after confirming the selected account and Worker.

```powershell
npm.cmd exec -- wrangler delete savi-dev --config wrangler.savi-dev.jsonc
```

Remove only the temporary Worker hostname from Firebase Authorized domains. Revoke a disposable service-account key by its key ID in Google Cloud IAM. If a shared local development key was used, coordinate its rotation with the local Worker before revoking it. Remove the local remote-secret and test-account files when they are no longer needed. Leave the account-wide `workers.dev` subdomain in place if other Workers use it.
