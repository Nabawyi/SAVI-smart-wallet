# SAVI Phase 2 setup and feasibility

## Configure a disposable Firebase project

1. Use a separate Firebase project on Spark. Register a web app. Enable Email/Password and Google in Authentication → Sign-in method and set the support email for the Google provider.
2. Run the app at `http://127.0.0.1:5173`. Add `127.0.0.1` under Authentication → Settings → Authorized domains for Google popup sign-in. Firebase treats `localhost` and `127.0.0.1` as distinct hosts. Keep the registered `authDomain`, typically `<project-id>.firebaseapp.com`. [Google sign-in](https://firebase.google.com/docs/auth/web/google-signin), [authorized domains](https://firebase.google.com/docs/auth/faq-and-troubleshooting)
3. Copy `.env.example` to `.env.local` and fill the public web configuration from Project settings. The app requires the API key, auth domain, project ID, and app ID. Include the sender ID and storage bucket only if present in the web configuration. This step uses no service-account credentials. Restart Vite.
4. Create the default Firestore Standard database in the disposable project. Publish this repository’s deny-all `firestore.rules` to that database before running the live probe. Leave index overrides empty until a query needs one. [Firestore Security Rules](https://firebase.google.com/docs/firestore/security/get-started)
5. In Authentication → Templates, keep the default Firebase action handler for email verification and password reset. SAVI sends both requests without a custom continue URL. After opening the verification link, return to the open SAVI tab and choose **I’ve verified my email**. For reset, choose a new password in Firebase’s handler, then return to SAVI to sign in. Leave `VITE_FIREBASE_AUTH_EMULATOR` unset for real email delivery. The emulator generates local links only. [Default action handler](https://firebase.google.com/docs/auth/custom-email-handler/), [Authentication Emulator](https://firebase.google.com/docs/emulator-suite/connect_auth)

## Run the authenticated local Worker probe

1. Use a dedicated service account in the disposable project and grant Cloud Datastore User (`roles/datastore.user`) on the test database or project, as supported by your IAM setup. This predefined data role covers the read, write, delete, and transaction operations the probe uses. Service-account requests use IAM, which bypasses Firestore rules. Keep this account separate from the user's Firebase Auth identity. [Firestore IAM](https://firebase.google.com/docs/firestore/security/iam), [Firestore REST authentication](https://firebase.google.com/docs/firestore/use-rest-api)
2. Copy `worker/probe/.dev.vars.example` to `worker/probe/.dev.vars`. Set `FIREBASE_PROJECT_ID`, the service-account email and private key, and the verified disposable tester’s Firebase UID as `SAVI_FEASIBILITY_UID`. Enter credentials locally using an editor. Keep key files and environment files out of chat, Git, and command output. The probe UID grants access to this test only.
3. Run `npm run dev:probe` in one terminal. In PowerShell, set `$env:SAVI_ENABLE_FEASIBILITY_PROXY = '1'` and start `npm.cmd run dev` in another. Open the local Vite page and sign in as the verified tester.
4. In the local page's browser console, run this snippet. It prints the HTTP status and Boolean test results. The Firebase ID token goes in the request header to the loopback proxy and stays out of console output.

```js
const { firebaseAuth } = await import('/src/config/firebase.ts');
const tester = firebaseAuth?.currentUser;
if (!tester?.emailVerified) throw new Error('Use the verified test session');
const result = await fetch('/api/feasibility', {
  method: 'POST',
  headers: { Authorization: `Bearer ${await tester.getIdToken(true)}` },
});
console.log(result.status, await result.json());
```

The probe checks the Firebase ID token against Google’s Secure Token keys, exchanges an RS256 service assertion for a scoped OAuth token, and creates one random document with a server timestamp. It reads the document, updates it in a read-write transaction, checks the committed value, and attempts cleanup even on failure. A successful response has all six checks set to true. If cleanup is false, check the disposable `_saviFeasibility` collection for leftovers. Verify that anonymous and regular authenticated Firestore requests receive permission denied against the same database. [Firebase ID token claims](https://firebase.google.com/docs/auth/admin/verify-id-tokens), [Google OAuth service accounts](https://developers.google.com/identity/protocols/oauth2/service-account)

The app Worker has no feasibility route. The separate probe configuration disables public preview endpoints. Remote measurement requires founder approval for an isolated Worker on the Free plan. After approval, configure secrets on that Worker with interactive `wrangler secret put <NAME> --config worker/probe/wrangler.jsonc` prompts and arrange restricted access before sending test requests. Compare cold and warm CPU measurements with the 10 ms limit, including the successful transaction and failure cleanup paths. Remove the remote probe and revoke the disposable key after measurements. Local elapsed time and emulator results do not establish remote CPU compatibility.

## Data and authorization model

| Collection | Document key | Purpose |
| --- | --- | --- |
| `users` | Firebase UID | One shared profile per account, including private account email and separate public contact fields |
| `wallets` | Public card ID | Multiple wallets per owner, independent modes, separate lifecycle and administrative availability |
| `activationSecrets` | Public card ID | Restricted PIN verifier and consumption, attempts, and lockout state |
| `admins` | Firebase UID | Restricted server-managed administrator membership, checked against verified token identity in the future API |
| `rateLimits` | Server-derived key | Window counter for later rate limiting |

The TypeScript models represent decoded values. Persist timestamps using Firestore server timestamps, such as the REST `REQUEST_TIME` transform. Authentication does not create Firestore profile documents. Route guards provide browser navigation. Future Worker endpoints must enforce authorization independently using signed token claims and restricted records. The probe verifies signature and claims but does not query revocation or disabled-account state, so a previously issued token can remain valid until it expires.

## Free-tier limits and decision

- Cloudflare Workers Free currently lists 100,000 requests per day, 50 subrequests per request, and 10 ms CPU per request. A successful cold probe makes up to nine outbound calls, including the key fetch, OAuth exchange, and Firestore operations. Actual remote CPU remains unmeasured. [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- Firestore includes one free database per project with 1 GiB storage, 50,000 reads, 20,000 writes, and 20,000 deletes per day. Spark Auth lists 1,000 address verification emails and 150 password reset emails per day. These are documented quotas for planning. [Firestore quotas](https://firebase.google.com/docs/firestore/quotas), [Firebase Authentication limits](https://firebase.google.com/docs/auth/limits)
- Before Phase 3, confirm the live OAuth and Firestore result, test Google and actual email delivery in the disposable Spark project, and review peak CPU measurements after approval for remote testing. If an organization policy prevents service-account key creation or a required operation exceeds Free limits, record that blocker before changing the approved architecture.
