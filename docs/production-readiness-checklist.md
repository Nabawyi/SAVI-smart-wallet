# Production readiness decision

**Production NO-GO.** Phase 8 is local. The deployed development Worker remains Phase 7. No pilot risk has been accepted.

| Gate | Evidence and remaining decision |
| --- | --- |
| Enforced CSP | Local built application sends enforced source directives and loads the tested routes. Confirm hosted Google popup, email actions, exports and full lifecycle on the approved development origin. |
| Token revocation and account status | Local lookup and Firebase emulator tests cover revocation boundary, password reset, disabled and deleted accounts. Verify a real disposable session before and after revocation, plus admin removal and degraded IAM behavior on development. |
| Authorization and ownership | Existing direct API tests exercise admin access, cross-account denial, single ownership and transaction conflicts. |
| PIN and persistent limits | Existing emulator tests exercise one-time consumption, stale PIN version, persistent counters and lost responses. Review founder-operated key rotation before launch. |
| Public disclosure and location | Phase 7 accepted wallet consent, mode-specific allowlists, disabling precedence, one-time geolocation and manual WhatsApp drafts. Withdrawal applies to the next authoritative read. Visitors may retain prior copies. |
| Edge abuse and capacity | Local rejection checks and dry-run binding declaration. Verify live approximate throttling, quota reserves, actual workload and location distribution. |
| CPU and response time | Phase 7 baseline only. Phase 8 adds an Auth lookup. Actual Phase 8 Cloudflare CPU, wall-time and resource-limit outcomes pending. |
| Critical and high risks | Remediations are local. Close the high revocation release blocker only after approved development validation. Maintain dependency monitoring. |
| Credentials and recovery | Ignore and artifact checks, local authenticated-encryption and emulator restore evidence. Approve key custody, Auth recovery, retention and end-to-end recovery exercise. |
| Regression and device support | Local regression and cross-engine shell checks. Real iPhone Safari and Android Chrome acceptance on this release and provider-specific flows remain pending. |
| Operations and privacy | Founder runbooks cover quota checks, rollback, containment and removal. Require founder acceptance, privacy/legal review, deletion rehearsal and monitoring ownership before production. |

## Development validation proposal

Conditional GO for a bounded development validation after explicit founder approval. Use the existing savi-dev Worker and Spark project. Apply only the read-only Auth permission and temporary per-location rate-limit binding. No additional Firestore index or schema migration is required. Keep existing encrypted secrets. Incomplete IAM configuration would return 503 across private APIs. A CSP incompatibility could prevent sign-in. Verify rollback availability for Phase 7 version dd5b3518-19f1-468b-baac-022c99c6956b before rollout. Reverting reintroduces its documented revocation limitation. Restore the old version if access or sign-in fails and recheck privacy and public health.

Obtain separate approval for the IAM grant, binding, development deployment, bounded traffic, isolated records and revocation of a named disposable account. Preserve founder data and do not back up live data during that exercise. Use 200 requests maximum, concurrency four, 1,000 estimated reads and 100 writes including cleanup. Match the run marker and ownership before deleting records, then verify absence and dispose of temporary Auth accounts. [Detailed stage and stop criteria](phase-8-performance.md)

## Validation record · December 2, 2026

| Local check | Result |
| --- | --- |
| TypeScript, production and development builds, Wrangler dry run | Passed |
| Browser and Worker suite | 31 passed |
| Firebase Auth and Firestore emulator suite | 22 passed in 58.8 seconds on the final run. An earlier interrupted run lost emulator connectivity. |
| Compiled workerd | Eight API cases and public HTML headers passed |
| Built browser CSP | Five desktop configurations passed the four entry routes, localized card fixture and five export formats |
| Isolated backup/restore | Six typed collections matched after restore. Tampering and collision checks passed. |
| Dependency and artifact review | Zero known npm advisories after the scoped fix. Zero configured private matches across 91 release files. |
| Unverified on this release | Physical Android and iPhone, hosted provider flows, live IAM and limiter, Cloudflare timing, Auth restore, operator/legal sign-off |

The two-wallet API lifecycle, browser registration/verification, PIN message, QR export and visitor location interactions are covered by complementary tests. A single unattended cross-provider physical-device journey remains unverified.
