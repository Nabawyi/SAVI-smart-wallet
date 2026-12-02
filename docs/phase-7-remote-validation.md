# Phase 7 remote validation

The founder approved wallet-level publication consent, deployment of Phase 7 to [savi-dev](https://savi-dev.savi-smart-platform.workers.dev), and isolated live development fixtures. Publication of existing customer or founder information requires that owner's explicit consent.

## Preflight

- Local TypeScript and both builds passed. The browser and Worker suite passed 28 tests, and the Firebase Auth and Firestore emulator suite passed 20.
- Eight compiled API checks and the workerd public shell check passed. Wrangler dry run packaged 46 assets and a 108.05 KiB Worker bundle, 27.86 KiB gzip. A scan of 91 artifact files found zero configured credential or private artifact matches.
- The approved Cloudflare account had zero paid subscriptions. The Phase 6 rollback version was `1a53c933-b436-4c5c-9b83-4b10962681b3`, with four existing encrypted bindings.
- A metadata-only review of the `savi-smart-platform` Spark database found 12 existing wallets, one enabled activated card, zero profile documents, and zero publication markers. The dedicated test owner's wallet and profile baseline was empty.
- Phase 7 uses document reads and masked projections for public state and profiles. The existing indexes support the owner queries, and optional wallet fields default to hidden publication and version zero. Firestore rules, index definitions, and existing records were preserved.

## Development release

Cloudflare confirmed version `dd5b3518-19f1-468b-baac-022c99c6956b` serving 100% of traffic on `savi-dev`, with the four encrypted bindings present and the Phase 6 rollback version available. Deployment used `wrangler.savi-dev.jsonc`. Public health returned HTTP 200. The database was `savi-smart-platform/(default)` on Firebase Spark. [Development site](https://savi-dev.savi-smart-platform.workers.dev)

## Live functional and privacy checks

### Founder acceptance

On December 2, 2026, the founder confirmed **23 of 23 manual tests passed** on the deployed development site. The numbers below follow the founder's checklist.

| Checks | Founder-confirmed passes |
| --- | --- |
| 1–4 | Mobile QR scanning, Personal Mode, explicit publication consent, and display of the personal name and biography. |
| 5–7 | Telephone action, WhatsApp contact action, and email and social media links. |
| 8–12 | Lost Mode, personal data isolation in Lost Mode, recovery contacts, optional reward display, and the wallet recovery message. |
| 13–16 | Voluntary location sharing, permission denial with contact alternatives preserved, return to Personal Mode, and complete profile hiding. |
| 17–20 | Independent modes across wallets, shared profile updates across wallets, administrator disabling with public data protection, and permanent QR identity. |
| 21–23 | Anonymous visitor access, Arabic and English interfaces, and mobile responsiveness. |

### Technical checks on the development release

| Area | Result on the deployed development application |
| --- | --- |
| Existing and new wallets | The existing enabled, activated wallet returned its private fallback. Two newly activated test wallets stayed private after the owner saved a synthetic profile. Owner confirmation published only the selected wallet and section. |
| Application workflows | The dedicated accounts signed in. Administrator health and statistics returned 200 for the administrator and 403 for the normal user. The browser opened both dashboards, decoded the permanent QR, confirmed the Lost Mode disclosure, and loaded the saved personal and recovery editors. Real generation, PIN issuance, activation and profile saves succeeded. |
| Public states | The anonymous API returned 404 for a valid-format missing wallet. Unactivated, disabled, and hidden Personal cards returned only their state. Both published modes returned their exact expected profile. Removing optional fields removed them from the next read. An empty recovery section returned an empty profile and disclosed no personal contact fallback. |
| Personal Mode | Full name, initials, title, text biography, normalized telephone, WhatsApp, contact email, HTTPS website and a supported social link were checked with synthetic values. Markup rendered as text. The Worker rejected an unsafe URL scheme and a lookalike social host. The public projection excluded recovery details and account metadata. |
| Lost Mode | The response contained only the supplied recovery contacts and optional owner reward. The browser showed the reward notice and a manual WhatsApp contact draft. A second wallet could still show the shared Personal profile while the first showed Lost Mode. |
| Consent and caching | The dashboard disclosed what anyone with the QR link could see before confirming a switch. The decoded QR and the View link had the same permanent address. Public responses used `no-store`. Fresh reads reflected edits, mode changes, hiding, disabling and re-enabling. A hidden wallet stayed hidden after re-enabling. |
| Authorization | Anonymous mutation returned 401. Unverified and cross-account callers, including an administrator acting as a non-owner, received 403. Invalid modes and extra fields returned 400. Disabled-wallet and stale-version edits returned 409. Direct client Firestore reads and writes using the normal user's token returned 403. |
| Concurrency | Two edits using the same version produced one 200 and one 409. Each racing public read returned one coherent mode projection. In a targeted disable race the administrator received 200, the owner's publication received 409, and the next public read returned only the disabled state. Ownership, public ID, activation timestamp, PIN state and batch metadata were preserved. |

## Location, mobile and accessibility

A Chromium browser exercised the live site at 320 CSS pixels in English LTR and Arabic RTL. The page fit the viewport in both languages. The QR was decoded from the rendered image. Phone camera scanning and the native device permission sheet were outside this browser run.

Opening the location explanation made zero geolocation calls. After explicit confirmation and a test browser permission grant, the page made one position request and zero watch requests. The visitor could review or cancel the draft. Network inspection detected no synthetic coordinates sent to SAVI, Firestore, analytics or logs. Neither local storage nor session storage contained the coordinates. Cancel removed the draft, and the page reopened without one. The browser intercepted the visitor-initiated WhatsApp navigation and checked the prepared message without sending it externally.

Simulated permission denial, unavailable position and timeout each produced the corresponding localized feedback and retained ordinary contact actions. A separate check held a card request to verify the loading heading, simulated a network failure, and used keyboard activation on Retry to reach a real 404 fallback. Local browser tests also checked focus restoration after cancel. Native WhatsApp delivery and a full assistive-technology audit remain outside this evidence.

## Cloudflare measurements

The main run sent **124 controlled requests** across ten timing windows on December 1, 2026, between 19:03 and 19:07 UTC. The table uses Cloudflare Workers GraphQL analytics for the script, wall-clock window and status. The invocation telemetry endpoint returned HTTP 403 for the available identity, so exact route-to-Ray-ID attribution was unavailable. The reader should interpret rows as timings for those windows. Second-level boundaries can include other traffic, and adaptive sampling can change request estimates. Median wall time includes upstream waits. P95 is shown for windows with at least 15 observations. [Cloudflare sampling documentation](https://developers.cloudflare.com/analytics/graphql-api/features/confidence-intervals/)

| Operation | Sent | Observations | Estimated requests | Median CPU ms | P95 CPU ms | Max CPU ms | Median wall ms | Expected Firestore document reads per request |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Missing wallet, HTTP 404 | 16 | 14 | 14 | 1.328 | — | 1.826 | 229.534 | 1 |
| Unactivated wallet | 16 | 16 | 16 | 1.093 | 16.367 | 16.367 | 354.654 | 1 |
| Hidden profile | 16 | 14 | 14 | 1.182 | — | 4.334 | 189.663 | 1 |
| Published Personal | 16 | 16 | 16 | 1.795 | 6.813 | 6.813 | 740.569 | 2 |
| Published Lost | 16 | 18 | 18 | 1.962 | 7.225 | 7.225 | 732.106 | 2 |
| Disabled wallet | 16 | 14 | 14 | 1.114 | — | 1.925 | 157.854 | 1 |
| Same-version edit, HTTP 200 | 1 | 1 | 1 | 3.238 | — | 3.238 | 566.248 | 1 on first attempt |
| Same-version edit, HTTP 409 | 1 | 1 | 1 | 6.146 | — | 6.146 | 941.468 | 1 per transaction attempt |
| Authenticated mode switch | 10 | 10 | 19 | 3.138 | — | 4.514 | 531.486 | 1 on first attempt |
| Publish or hide current mode | 10 | 10 | 10 | 3.041 | — | 6.303 | 932.102 | 1 on first attempt |
| Concurrent public read and mode switch, mixed | 6 | 6 | 6 | 1.844 | — | 3.660 | 305.808 | 2 for published read, 1 per edit attempt |

The Worker reads one wallet document for a well-formed ID and one additional profile document with a mode-specific field mask for a published card. Malformed IDs are rejected before a read. Warm telemetry corroborates the read path. For example, the 16 Personal observations recorded 32 outbound subrequests, and the 14 hidden observations recorded 14. A successful uncontended owner edit uses three Firestore REST calls to begin, read and commit. OAuth acquisition and transaction retries can add subrequests. Cloudflare reports all outbound subrequests together, so these counts cannot serve as a Firestore billing ledger.

Across the full main run, including setup and browser traffic, Cloudflare retained **184 observations** and estimated **193 invocations**, with **zero resource-limit failures, HTTP 5xx responses or client disconnects**. Public median CPU ranged from 1.093 to 1.962 ms. The unactivated-card window reached 16.367 ms CPU and included a 12.910 ms startup CPU maximum. The full run reached 22.521 ms on a successful HTTP 200 invocation whose endpoint could not be identified. The workload ran on Workers Free, but these samples exceed its 10 ms CPU budget. Sustained cold-start or concurrent load remains a performance risk. [Workers Free limits](https://developers.cloudflare.com/workers/platform/limits/)

## Cleanup and Phase 8 readiness

The primary run generated three synthetic wallets and activated two. A follow-up Firestore check found all 16 tracked paths absent and performed zero deletes. Inventory returned to 12 existing wallets, zero profile documents and zero publication markers. The existing activated card still returned its hidden fallback.

The supplemental run removed one wallet, one activation secret, one generation receipt, one synthetic profile and one rate-limit record. All eight tracked paths were absent afterward. It deleted its temporary unverified Firebase Auth account and Firebase rejected a subsequent token lookup. Each cleanup matched the run label, ownership or dedicated account baseline and used update-time preconditions. Both dedicated test accounts and the founder's demonstration wallets were preserved.

On December 2, the founder independently checked Firebase Console and confirmed that zero unverified `savi-phase7-` test accounts remained. This closes Auth cleanup for the primary run, whose final terminal receipt was lost at the interruption. The supplemental run also has its own deletion and rejected-lookup evidence.

Phase 7 development validation and founder acceptance are complete. The final review used the existing release evidence and the founder's mobile results. The database inventory before the automated run contained zero profile documents. Protection of a populated private profile was exercised with an isolated synthetic profile. The founder also confirmed complete profile hiding. The telemetry covers the observed workload on Workers Free and Firebase Spark. The 22.521 ms CPU peak remains unattributed.

Phase 8 is ready for an explicit founder decision. Full CSP enforcement and Firebase ID token revocation validation are mandatory Phase 8 production security gates. Disabled-account validation and a tested account data-removal procedure also remain required before production.
