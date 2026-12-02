# SAVI threat model

| Boundary and assets | Failure and impact | Controls and verification |
| --- | --- | --- |
| Anonymous QR visitor → Worker → Firestore | Guessing a valid ID or refreshing repeatedly consumes reads. A stale card discloses withdrawn contact details. | Random permanent IDs, shape validation, temporary edge limit, one wallet read, exact published-mode match, masked profile projection, no-store. Phase 7 tested the first subsequent request after withdrawal and disabling. Copies already viewed by visitors cannot be recalled. |
| Customer → protected API | Stolen bearer session or cross-account edit exposes private data. | Signed project-bound token plus fresh account lookup, verified email on sensitive routes, server-derived user path, transactional wallet ownership and mode-version checks. Sign-out alone does not revoke a stolen token. |
| Administrator → wallet management | Compromised admin creates wallets, reveals new PINs or disables cards. | Read the administrator document for every operation, require verified identity, use exact field allowlists and server-owned lifecycle fields. Remove the admin document and revoke sessions during containment. |
| Activation → ownership | Guessing, replay or concurrent claims assign the wrong owner. | Eight-digit CSPRNG PIN, wallet-bound HMAC and Web Crypto verification, atomic consumption and assignment, persistent hashed wallet/account counters. Emulator regression covers rollback, replay and conflicts. |
| Worker → Google | A leaked signing key allows direct database access beyond application ownership controls. | Dedicated service account, encrypted Worker bindings, bounded token lifetime, sanitized errors, restricted direct client rules. Separate production and development identities. |
| Private backup → operator | Theft or incorrect restoration exposes shared profiles, grants privileges or reactivates PINs. | Authenticated encryption, separate offline key, scoped collections, create-only atomic emulator restore, separate Auth recovery and reviewed ownership mapping. |
| Recovery visitor → WhatsApp | Accidental transfer or retention of precise location harms visitor privacy. | Explicit permission, one position call, in-memory review, cancel and manual dispatch. WhatsApp and map providers apply their own privacy practices. No backend coordinate route. |

## Route review

Public health has no dependency read. Public card GET uses the publication gate. Identity GET returns the caller's own fields. Profile and overview reads and section writes use the signed subject. Wallet list, detail and mode change enforce account scope. Activation status and activation require verified email, with the PIN and ownership transaction on submit. Administrator health, stats, wallet list/detail, generation, PIN generation/regeneration and availability all pass the authoritative admin gate. Direct Firestore client access remains denied. The same-origin bearer model requires an explicitly supplied token for private mutations. No route fetches a customer-supplied URL.

Review references include OWASP ASVS authentication, access control and validation requirements and OWASP API risks concerning object authorization, property authorization and resource consumption. This review is scoped to the approved application.
