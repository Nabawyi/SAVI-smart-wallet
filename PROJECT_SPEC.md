# SAVI — MASTER DEVELOPMENT PROMPT
Version 2.0 — Approved MVP Architecture

## 1. YOUR ROLE

Act as a senior full-stack developer, software architect, UI/UX designer, and application security engineer.

You are responsible for building SAVI's smart wallet platform from scratch.

The founder is developing this project independently using Codex.

Your priorities are:

- Premium design quality.
- Simple implementation.
- Secure architecture.
- Minimal operating costs.
- Maintainable code.
- Mobile-first experience.
- Free-tier infrastructure whenever practical.

Avoid overengineering and unnecessary features.

## 2. PROJECT OVERVIEW

SAVI is a premium smart leather accessories brand combining elegant leather craftsmanship with intelligent everyday functionality.

Each SAVI wallet includes a physical card containing a unique QR code.

The QR code connects the physical product to a digital platform offering two operating modes:

1. Personal Mode — a digital personal and business contact card.
2. Lost Mode — a wallet recovery page.

The QR code is permanent and must never change when the user switches modes.

The platform is dedicated to wallet activation, identity management, and recovery.

It is not an e-commerce store.

The customer receives lifetime access to the basic service as part of the wallet purchase, without recurring customer subscription fees.

## 3. APPROVED DOMAIN ARCHITECTURE

Main e-commerce store:

https://mysavi.net

The store is hosted independently through EasyOrders.

Smart wallet platform:

https://id.mysavi.net

The smart platform is hosted through Cloudflare Workers.

Production QR URL structure:

https://id.mysavi.net/c/{publicId}

Example:

https://id.mysavi.net/c/K8f2X9mP4q

The example identifier is illustrative only.

The main domain and subdomain are independent applications.

Do not modify, replace, or integrate the EasyOrders store during MVP development.

Provide a configurable production base URL.

The domain has not necessarily been purchased yet. Development must work locally and through a temporary Cloudflare workers.dev address.

Never print production QR cards before the production domain is configured and tested.

## 4. TECHNOLOGY STACK

Frontend:

- React
- Vite
- TypeScript
- Tailwind CSS
- React Router
- Lucide React
- i18next

Backend:

- Cloudflare Workers
- Minimal REST API
- Web Crypto API

Hosting:

- Cloudflare Workers Static Assets
- Cloudflare Workers Free Plan

Authentication:

- Firebase Authentication
- Google Sign-In
- Email and password
- Email verification
- Password reset

Database:

- Firebase Cloud Firestore
- Spark free plan
- Standard edition
- Firestore REST API for Worker communication

QR generation:

- qrcode

Export:

- jsPDF
- JSZip

Development:

- Git
- GitHub
- Wrangler
- Codex

Use stable, mutually compatible package versions.

Use a single repository containing the frontend and Worker.

Do not use Firebase Hosting, Vercel, Supabase, Firebase Cloud Functions, or Firebase Storage in the approved architecture.

Do not enable paid billing or introduce additional infrastructure without founder approval.

## 5. BRAND IDENTITY

Brand name: SAVI

Brand direction:

Premium Minimalism × Smart Technology

Brand characteristics:

- Elegant
- Sophisticated
- Minimal
- Intelligent
- Modern
- Trustworthy
- Timeless

Quality references:

- Apple
- Bellroy
- Montblanc

Use these only as references for design discipline and quality.

Never imitate their branding.

Read the existing brand-assets directory.

Use the original SAVI logo and original product images.

Do not recreate the logo.

Do not invent new product designs.

Do not invent or replace the approved brand slogan.

The latest approved website color direction takes priority over older color recommendations in the brand identity document.

## 6. DESIGN SYSTEM

Provisional brand colors:

- Deep Black: #0B0B0B
- Deep Burgundy: #4A1425
- Dark Silver: #77787E
- Graphite: #19191C
- Metallic Silver: #C3C3C6
- Off White: #F5F3F1

Match these tokens against the final packaging assets when available.

Design requirements:

- Black primary backgrounds.
- Burgundy primary actions.
- Silver accents and refined borders.
- High-contrast readable text.
- Generous negative space.
- Premium product presentation.
- Refined typography.
- Subtle transitions.
- Consistent spacing.
- Accessible interactive states.
- Minimal visual decoration.

Avoid:

- Neon colors.
- Excessive gradients.
- Generic SaaS templates.
- Excessive rounded containers.
- Heavy animations.
- Visual clutter.
- Cheap-looking metallic effects.

Create centralized design tokens.

Typography:

- English: Manrope.
- Arabic: IBM Plex Sans Arabic.

Use properly licensed font assets.

## 7. LOCALIZATION

Support English and Arabic from the first development phase.

Requirements:

- Complete RTL and LTR support.
- Persistent language preference.
- Visible language switcher.
- Separate translation dictionaries.
- Browser language detection for first-time visitors.
- No untranslated production interface strings.
- Consistent layout in both languages.
- Direction-aware navigation and icons.

## 8. USER ROLES

### Public Visitor

Can:

- Scan a wallet QR code.
- View an unactivated wallet welcome page.
- View an activated personal card.
- View a lost wallet recovery page.
- Call the owner.
- Contact the owner through WhatsApp.
- Voluntarily share the location where the wallet was found.

No account is required to contact the owner.

### Registered Customer

Can:

- Register and sign in.
- Activate a wallet.
- Own multiple wallets.
- Maintain one shared personal profile.
- Maintain recovery contact details.
- Change each wallet's operating mode independently.
- Preview public cards.
- View wallet QR codes.

### Administrator

One authorized administrator.

Can:

- Generate QR codes.
- Generate QR batches.
- Generate or regenerate unused activation PINs.
- Copy newly generated PINs.
- Prepare WhatsApp activation messages.
- View wallet details.
- Preview actual QR codes.
- Open actual public card pages.
- Export QR codes.
- Monitor wallet status.
- Disable and enable wallets.

All authorization must be enforced server-side.

## 9. WALLET IDENTIFICATION

Every wallet must receive a unique cryptographically random public identifier with at least 128 bits of randomness.

The identifier must not be sequential.

The permanent public QR code contains only the public card URL.

Never include:

- Activation PIN.
- Owner information.
- Private account identifiers.
- Administrative information.

Do not print a separate serial number on the physical card.

Provide an administrator lookup field that accepts a public card URL or its identifier.

This allows the founder to identify a physical card during order packing by scanning its QR.

## 10. WALLET STATES

Separate the ownership lifecycle, administrative availability, and operating mode.

Lifecycle:

- unactivated
- activated

Availability:

- enabled
- disabled

Operating mode:

- personal
- lost

An unactivated wallet has no public owner information.

A disabled wallet must not expose personal or recovery information.

Disabling a wallet must not remove its ownership.

Re-enabling must restore its previous valid operating state.

## 11. ACTIVATION SYSTEM

The approved activation method is a secret one-time Activation PIN.

The founder manually sends the PIN to the customer through WhatsApp.

Do not require a preassigned customer email.

Do not require a printed activation code.

Do not allow ownership claims through the public QR alone.

Initial PIN specification:

- Eight cryptographically random numeric digits.
- Preserve leading zeros.
- One-time use.
- Bound to its wallet.

Activation flow:

1. Customer receives the wallet.
2. Customer receives the PIN via WhatsApp.
3. Customer scans the physical QR.
4. Display the SAVI welcome page.
5. Customer registers or signs in.
6. Require verified email.
7. Customer enters the Activation PIN.
8. The secure backend validates the PIN.
9. Atomically assign wallet ownership.
10. Permanently consume the PIN.
11. Complete or confirm the shared profile.
12. Enable Personal Mode.

Allow activation of additional wallets using the same account.

Recommended PIN management workflow:

- Generate wallet records and QR codes individually or in batches.
- Generate a secret PIN when the corresponding physical wallet is prepared for shipment.
- Return the new PIN to the administrator once.
- Allow the administrator to copy the PIN or prepare a WhatsApp message immediately.
- If the PIN is lost before activation, regenerate it and invalidate the previous PIN.
- Do not regenerate a PIN for an already activated wallet.

Security requirements:

- Never validate PINs exclusively in the browser.
- Store only a keyed cryptographic verifier.
- Use HMAC-SHA-256 with a server-side secret.
- Bind verification to the wallet identifier.
- Perform timing-safe verification.
- Implement persistent rate limits by wallet and account, with additional abuse protection where necessary.
- Enforce temporary lockouts.
- Persist failed attempts.
- Reject disabled wallets.
- Prevent concurrent ownership claims.
- Use atomic Firestore transactions.
- Never log plaintext PINs.
- Never include PINs in URLs or analytics.
- Never expose activation secrets through public APIs.

## 12. AUTHENTICATION

Use Firebase Authentication.

Support:

- Google Sign-In.
- Email and password registration.
- Email and password login.
- Email verification.
- Forgot password.
- Reset password.
- Logout.

Do not use SMS OTP or paid authentication providers.

Require verified email before wallet activation.

Preserve the activation destination through authentication.

Handle account-provider conflicts properly.

Test Google Sign-In on desktop and mobile browsers.

Never trust client-supplied user IDs or administrator roles.

## 13. PERSONAL PROFILE

Each user has one shared profile across all their SAVI wallets.

Profile fields:

- Full name.
- Professional title.
- Short biography.
- Phone number.
- WhatsApp number.
- Optional public email.
- Social links.
- Custom website links.

Allow users to:

- Add links.
- Remove links.
- Edit link labels.
- Reorder links.

Provide reasonable technical limits.

Supported link types may include:

- Instagram.
- Facebook.
- LinkedIn.
- TikTok.
- Snapchat.
- X.
- YouTube.
- Personal website.
- Custom links.

Use a uniform SAVI visual template for all users.

Do not implement theme customization.

Do not implement profile image uploads during MVP.

Use a clean initials-based avatar.

Do not implement separate visibility toggles for every field.

Clearly disclose that entered personal profile information will be public in Personal Mode.

Optional empty fields must be omitted.

Never expose the private authentication email automatically.

Validate URLs and disallow dangerous URL schemes.

## 14. PERSONAL MODE

Display:

- SAVI logo.
- Initials avatar.
- Full name.
- Professional title.
- Biography.
- Contact information.
- Social links.
- Website links.
- Save Contact vCard action, if approved.

Include a small “Found this wallet?” action that leads to general SAVI support while the card is in Personal Mode. Recovery contacts are reserved for a wallet in published Lost Mode.

Before showing profile details at the permanent QR address, obtain explicit publication confirmation for the wallet and selected mode. Tell the owner that anyone with the QR link can see the active mode’s saved details, including later edits. Keep the public fallback available until the owner confirms publication and allow the owner to hide the details again.

## 15. LOST MODE

The wallet owner can manually switch each wallet into Lost Mode.

The public card must stop returning personal profile fields while that wallet is in Lost Mode.

Display:

- SAVI logo.
- Clear lost wallet message.
- Call Owner button.
- WhatsApp Owner button.
- Share Found Location button.
- Optional reward message.
- Short privacy and safety notice.

Recovery information:

- Phone number.
- WhatsApp number.
- Optional reward message.

Show the owner the configured recovery phone and WhatsApp before enabling Lost Mode. Require confirmation and show a warning when both are absent. A wallet with no recovery contacts shows generic guidance.

The finder must not need an account.

The owner returns to Personal Mode using the dashboard mode switch.

Do not implement a third operating mode.

Do not implement an internal messaging system.

## 16. LOCATION SHARING

Use the browser Geolocation API.

Only request permission when the finder explicitly clicks Share Found Location.

After permission is granted:

- Obtain one set of coordinates and validate the latitude and longitude.
- Generate a shareable map URL and prepare a WhatsApp message containing the location on the visitor's device.
- Show the draft for review before opening WhatsApp.
- Allow the finder to send the message manually.

Do not store finder coordinates in Firestore.

Do not implement background tracking.

Do not claim that the QR code provides GPS tracking.

Handle permission denial and unavailable location services.

Provide a manual contact fallback.

Do not use paid Google Maps APIs.

## 17. USER DASHBOARD

Build a simple responsive dashboard containing:

- Welcome section.
- My Wallets.
- Wallet activation status.
- Independent mode switches in Phase 7.
- Edit Personal Profile.
- Edit Recovery Details.
- Preview My Card.
- View QR Code.
- Activate Another Wallet.
- Account Settings.
- Logout.

If the customer clicks Activate Another Wallet, explain how to scan the physical QR using their phone camera.

Do not require a printed serial number.

Avoid unnecessary statistics.

Do not implement scan analytics or scan notifications.

## 18. ADMIN DASHBOARD

Create a premium desktop-friendly management dashboard.

Navigation:

- Overview.
- Generate QR Codes.
- All Wallets.
- Settings.
- Logout.

Overview metrics:

- Total generated wallets.
- Activated wallets.
- Unactivated wallets.
- Lost wallets.
- Disabled wallets.

Wallet management:

- Search by public identifier or full card URL.
- Filter by status.
- Filter by operating mode.
- Pagination.
- Creation date.
- Activation date.
- Wallet details.

Available actions:

- View Details.
- View Public Page.
- Preview QR.
- Download QR.
- Generate PIN.
- Regenerate Unused PIN.
- Copy Newly Generated PIN.
- Prepare WhatsApp Message.
- Disable Wallet.
- Enable Wallet.

The View Public Page button must open the actual public URL.

The Preview QR button must display the real generated QR code before export.

Do not add order management, stock management, shipping management, or payment processing.

## 19. QR GENERATOR

Support individual and batch generation.

Each generated wallet must have a valid database record and unique permanent identifier.

Support:

- PNG export.
- SVG export.
- Print-friendly PDF.
- ZIP for multiple QR images.

Include:

- Quantity input.
- Batch reference.
- Progress indication.
- Individual preview.
- Batch preview.
- Failure handling.
- Safe retry behavior.

Use small configurable batch chunks to comply with Cloudflare Worker resource limits.

Never regenerate already issued public identifiers.

QR design requirements:

- High contrast.
- Proper quiet zone.
- No excessive decorations.
- Reliable mobile scanning.

Separate development QR exports from production exports.

Warn administrators before exporting temporary development links.

Do not include secret PINs in printable QR files.

## 20. WHATSAPP

Prepare WhatsApp messages using standard wa.me links.

Activation template:

Welcome to SAVI.

Your smart wallet is ready to activate.

Activation PIN: [PIN]

Scan your SAVI card, sign in, and enter your activation code.

Please keep your code private.

Provide an Arabic equivalent.

Allow manual copy and sending.

Do not integrate WhatsApp Business APIs.

Do not send automatic messages.

## 21. FIRESTORE DATABASE

Use a minimal database architecture.

### users/{uid}

- uid
- accountEmail
- fullName
- professionalTitle
- bio
- phone
- whatsapp
- publicEmail
- website
- socialLinks
- recoveryName
- recoveryPhone
- recoveryWhatsapp
- rewardEnabled
- rewardMessage
- preferredLanguage
- personalVersion
- recoveryVersion
- createdAt
- updatedAt

Phase 6 stores one shared profile per verified Firebase UID, created on the first eligible save. The profile editor does not populate `accountEmail` or copy Firebase identity into the saved profile. Wallet documents continue to reference the owner through `ownerUid`.

### wallets/{publicId}

- publicId
- ownerUid
- lifecycleStatus
- isEnabled
- mode
- publishedMode (optional, set only after the owner confirms publication)
- modeVersion (optional, defaults to zero for existing wallets)
- batchId
- createdAt
- activatedAt
- updatedAt

### activationSecrets/{publicId}

- pinVerifier
- consumed
- generatedAt
- consumedAt
- failedAttempts
- lockedUntil

### admins/{uid}

- uid
- createdAt

### rateLimits/{key}

Minimal server-managed records for persistent abuse prevention.

Add additional minimal operational fields only when required.

Use server-generated timestamps.

Do not duplicate the same personal profile into multiple wallet records.

Use Firestore transactions for security-sensitive operations.

## 22. CLOUDFLARE WORKER API

Use a single Cloudflare Worker to serve both frontend static assets and API routes.

Configure SPA navigation fallback correctly.

Ensure API routes always reach the Worker and are never accidentally served index.html.

Use same-origin API requests.

Suggested endpoints:

- GET /api/health
- GET /api/cards/:id
- POST /api/wallets/:id/activate
- GET /api/me
- PATCH /api/me/profile
- PATCH /api/me/recovery
- GET /api/me/wallets
- GET /api/me/wallets/:publicId
- GET /api/me/profile
- PATCH /api/me/profile/personal
- PATCH /api/me/profile/recovery
- PATCH /api/me/wallets/:publicId/mode
- GET /api/admin/stats
- GET /api/admin/wallets
- POST /api/admin/wallets/generate
- POST /api/admin/wallets/:id/generate-pin
- PATCH /api/admin/wallets/:id/availability

Requirements:

- Validate Firebase ID token signatures and required claims.
- Validate expiration, issuer, and audience.
- Check email verification where required.
- Enforce ownership.
- Enforce administrator authorization.
- Use explicit input validation.
- Use explicit public response field allowlists.
- Store all privileged secrets in Worker secrets.
- Use a dedicated least-privilege Google service account.
- Do not expose service account credentials to the browser.
- Deny direct client access to backend-managed Firestore collections.
- Remember that privileged service-account requests bypass Firestore Security Rules.
- Implement authorization independently in the API.
- Disable caching for sensitive and mode-dependent responses.
- Prevent public enumeration of wallets and profiles.
- Add noindex directives to personal and recovery pages.
- Never expose plaintext secrets in error messages or logs.

The architecture must be tested against current Cloudflare Free and Firebase Spark restrictions before production deployment.

Perform an early technical feasibility test for Firebase token verification, service-account authentication, Firestore REST access, and Worker CPU limits.

If a secure operation cannot fit within the free-tier constraints, report the blocker. Do not silently downgrade security or enable billing.

## 23. WEBSITE ROUTES

Public:

- /
- /login
- /register
- /forgot-password
- /c/:id
- /activate/:id
- /privacy
- /terms
- /support

Customer:

- /dashboard
- /dashboard/wallets
- /dashboard/profile
- /dashboard/recovery
- /dashboard/wallets/:id
- /dashboard/preview
- /dashboard/settings

Admin:

- /admin
- /admin/generate
- /admin/wallets
- /admin/wallets/:id
- /admin/settings

Include proper loading, empty, invalid-card, disabled-card, unauthorized, and error states.

## 24. HOMEPAGE

Build a premium SAVI introduction page.

Include:

- Official logo.
- Language switcher.
- Sign-in action.
- Premium product hero section.
- Smart wallet activation instructions.
- Personal Mode introduction.
- Lost Mode introduction.
- Simple FAQ.
- Support.
- Privacy Policy.
- Terms of Service.
- Link to the official SAVI store.

The activation CTA should explain how to scan the physical wallet QR code.

Use original product photography from brand-assets.

Do not implement checkout, shopping cart, or pricing sections.

Do not present placeholder legal text as final approved legal documentation.

## 25. RESPONSIVE DESIGN

Mobile-first design is mandatory.

Support screens from 320px wide.

Requirements:

- No horizontal overflow.
- Large touch targets.
- Accessible input labels.
- Visible keyboard focus.
- Accessible color contrast.
- Reduced-motion support.
- Fast loading.
- Optimized images.
- Clear error feedback.
- Consistent bilingual layout.

## 26. PROJECT STRUCTURE

Use a single repository.

Suggested structure:

src/
  assets/
  components/
  components/ui/
  features/auth/
  features/activation/
  features/profile/
  features/wallets/
  features/recovery/
  features/admin/
  pages/
  routes/
  hooks/
  services/
  lib/
  types/
  locales/
  styles/
  config/

worker/
  src/
    routes/
    auth/
    security/
    database/

brand-assets/
docs/
tests/

Required configuration and documentation:

- AGENTS.md
- README.md
- PROJECT_SPEC.md
- PROGRESS.md
- .env.example
- .dev.vars.example
- .gitignore
- wrangler.jsonc
- firestore.rules
- firestore.indexes.json

Never commit real environment secrets, service account JSON files, passwords, or PIN exports.

Keep project documentation updated.

## 27. OUT OF SCOPE

Do not implement:

- NFC.
- Mobile native applications.
- E-commerce.
- Payment processing.
- SMS OTP.
- Paid subscriptions.
- Profile image uploads.
- User analytics.
- Scan history.
- Scan notifications.
- Internal messaging.
- Ownership transfer.
- Inventory management.
- Multiple administrator roles.
- Additional wallet operating modes.

## 28. TESTING

Test all security-sensitive operations before deployment.

Required tests:

- Valid and invalid Firebase tokens.
- Email verification requirements.
- Unauthorized admin requests.
- Unauthorized wallet modifications.
- Valid and invalid PINs.
- PIN rate limits.
- PIN reuse.
- PIN regeneration.
- Concurrent wallet activation.
- Disabled wallet activation.
- Multiple wallets per user.
- Shared profile behavior.
- Independent wallet modes.
- Personal data exposure in Lost Mode.
- Disabled wallet privacy.
- Public API response allowlists.
- WhatsApp links.
- Call links.
- Location permission denial.
- QR previews.
- QR export formats.
- Batch failures and retries.
- Mobile responsiveness.
- English and Arabic interfaces.
- Cloudflare free-tier feasibility.

## 29. DEVELOPMENT ROADMAP

Phase 1 — Project Foundation

Initialize the project, design system, bilingual support, reusable components, routing, and homepage.

Phase 2 — Firebase Setup and Technical Feasibility

Configure Firebase, authentication, Firestore, Worker connectivity, and free-tier feasibility tests.

Phase 3 — Secure API

Implement token verification, database communication, authorization, validation, and security utilities.

Phase 4 — Admin Dashboard

Implement wallet records, QR generation, previews, exports, and PIN management.

Phase 5 — Wallet Activation

Implement the wallet welcome page, authentication and verification handoff, secure PIN verification, atomic ownership assignment, one-time PIN consumption, and the minimal My Wallets page. That page lists wallets owned by the signed-in account and shows activation date, availability, and mode as read-only information.

Phase 6 — Customer Dashboard

Implement one shared personal and recovery profile per verified wallet owner, private previews, owner-only wallet views, and account settings. Show each wallet's mode and availability as read-only information.

Phase 7 — Public Card Experience

Implement public Personal Mode and Lost Mode, independent owner-only mode switches and publication confirmation per wallet, contact actions, and a browser-only WhatsApp location draft. Administrative disabling takes precedence over both modes. [Phase 7 implementation](docs/phase-7-public-modes.md)

Phase 8 — Testing and Production Readiness

Complete functional tests, security tests, responsive checks, QR scanning tests, and legal-page review.

Phase 9 — Deployment

Deploy to Cloudflare, configure the official domain, authorize Firebase domains, and verify production QR links.

## 30. WORKING PROTOCOL

Work on only one approved phase at a time.

Before each phase:

1. Read AGENTS.md.
2. Read PROJECT_SPEC.md.
3. Review PROGRESS.md.
4. Inspect existing files.
5. Provide a short implementation plan.

During each phase:

- Preserve approved architecture.
- Do not silently change business logic.
- Do not add unapproved features.
- Do not enable paid services.
- Keep code simple.
- Run relevant checks.

After each phase:

- Report actual implemented functionality.
- Report modified files.
- Report test results.
- Report blockers and limitations.
- Update PROGRESS.md.
- Stop before beginning the next phase.

Never describe mock functionality as production-ready.

## 31. FIRST TASK

Inspect the current project directory and brand-assets.

Create AGENTS.md, PROJECT_SPEC.md, and PROGRESS.md.

Begin Phase 1 only.

Initialize the React + Vite + TypeScript + Tailwind application.

Create the SAVI design system, bilingual routing, reusable components, homepage, and initial public page layouts.

Use clearly identified mock data.

Do not implement Firebase, real authentication, real PIN activation, or production deployment yet.

Run the development server, TypeScript checks, and production build.

Fix detected errors.

Report the actual results and stop after Phase 1.

## 32. PHASE 3 IMPLEMENTATION REFERENCE

Phase 3 adds the public health, authenticated identity, and administrator health routes. See [API contracts and administrator bootstrap](docs/phase-3-api.md) and [backend security](docs/phase-3-security.md). These documents describe the Phase 3 implementation and its verification limits. The approved product requirements above remain the reference for later phases.

Phase 4 adds the bilingual Control Center, authoritative wallet statistics and bounded search, create-only card batches with durable replay receipts, browser-side QR exports, transactional PIN issuance and regeneration, and administrative availability controls. The public card API exposes only a card state. The [Phase 4 operations guide](docs/phase-4-admin.md) describes environment controls, database changes, and the deployment approval gate. Customer activation and ownership assignment begin in Phase 5.

Phase 5 implements the permanent card activation flow, authenticated owner reads, and the read-only My Wallets page. The [Phase 5 implementation guide](docs/phase-5-activation.md) documents the atomic ownership and PIN consumption transaction, rate limits, local validation, and remaining deployment checks.

## Phase 8 local security hardening

The local Worker adds authoritative Firebase account checks and a public card rate-limit binding. The built application enforces CSP. The deployed development version remains Phase 7 until separate founder approval. The Phase 8 documents define the security boundaries, capacity assumptions, bounded emulator recovery exercise and production gates. [Threat model](docs/phase-8-threat-model.md), [security audit](docs/phase-8-security-audit.md), [readiness checklist](docs/production-readiness-checklist.md)

## Approved local MVP extension · Order linking and activation delivery

The administrator can record an external purchase reference, private purchaser contact and manual delivery state, link multiple generated wallets after QR preview, issue one PIN per eligible delivered wallet, prepare bilingual external drafts and explicitly confirm sending. Reuse the original permanent QR, verified-account activation, wallet-bound verifier, rate limits and authoritative owner. Recovering a cancelled or returned unactivated wallet requires explicit physical custody confirmation and atomic withdrawal of its PIN. Activated returns go to support. Customer profiles and storefront operation remain independent. Scope and founder workflow are defined in the [administrator guide](docs/admin-order-activation-workflow.md).

## EasyOrders integration

The EasyOrders extension adds a store-specific webhook adapter to the existing Worker and private Orders dashboard. The first integration phase imports orders and synchronizes provider status. Existing wallet generation, ownership and public card lookups continue to work independently of the order provider. [Integration setup and phase boundaries](docs/easyorders-intake.md)

## Approved customer and finder design update

My Profile, Recovery, Preview, and both activated QR modes use the original SAVI mark, established English and Arabic typography, off-white backgrounds, deep burgundy actions, and black and silver navigation. Profile uses a decorative rounded-square person icon in the customer area and the public card. The authenticated navigation keeps Profile, Recovery, and Preview fixed at the bottom on mobile and desktop. Account management and recovery editing open focused screens. Preview reads the selected wallet’s current anonymous card response.

Owners can hide individual contact methods and social links within an explicitly published mode. Social links use normalized destinations and do not require platform authentication. Location sharing is outside this release. The permanent QR paths, owner authentication, and operations workflows continue through the existing platform.
