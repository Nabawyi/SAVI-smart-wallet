# Easy Orders release operations

The authorized existing application is `savi-dev` in the existing Cloudflare account, with Firebase project `savi-smart-platform`. Use `wrangler.savi-dev.jsonc` for every deployment. Do not use the default Worker name or create infrastructure.

## Connection setup

Webhook URL: `https://savi-dev.savi-smart-platform.workers.dev/api/webhooks/easyorders`.

1. In the Easy Orders seller dashboard, open **Public API > Webhooks > Create Webhook**. Register this same HTTPS URL for order-created and order-status-change notifications. Easy Orders sends its generated credential in the `secret` request header. Never put it in the URL.
2. In Cloudflare, open the existing **savi-dev > Settings > Variables and Secrets**. Preserve all current bindings. Add encrypted secrets `EASYORDERS_STORE_ID` (store UUID), `EASYORDERS_WEBHOOK_SECRET` (creation subscription secret), and `EASYORDERS_READ_API_KEY` (API key with `orders:read`). Add `EASYORDERS_STATUS_SECRET` only when the status subscription uses a different secret; otherwise the creation secret is used.
3. Configure `ACTIVATION_DELIVERY_KEY` with an independently generated cryptographically random 32-byte key, encoded as 64 hexadecimal characters, using a protected secret manager and the Worker secret input. This is independent of the existing `ACTIVATION_PIN_SECRET`; never change that verifier secret. Do not paste either key into chat, source, URLs or logs. Retain a protected recovery copy. No key rotation is part of this release.
4. Open **Admin > Settings > Easy Orders integration**. Check intake, status reconciliation and encrypted delivery independently. Missing intake configuration returns HTTP 503 without importing data. Configuration alone does not establish a verified provider connection.
5. Set duplicate windows (same phone/products 1-1440 minutes; matching address 1-24 hours). Defaults are 30 minutes and 24 hours. Review decisions are explicit and do not delete orders.
6. If the store sells non-wallet products, list the wallet product IDs in Settings, one per line. Each mapped unit requires one existing wallet. All variants of a mapped product are included. An empty mapping treats every unit as a wallet. Mapping is recorded on import and retained on later updates for existing product/variant pairs. Check quantities before assignment.
7. Optionally save Arabic and English activation templates. Both `{{customer}}` and `{{wallets}}` are required in a nonempty template. The latter expands into wallet IDs paired with their individual PINs. Blank templates use the localized default. Do not store actual customer details or PINs in templates.
8. Send a disposable store order and verify its single dashboard record, authenticated event history, replay behavior and status reconciliation. Only then consider the external connection verified. Status notifications require a server-side authoritative order read because they omit the store and revision.

Official references: [Webhooks](https://public-api-docs.easy-orders.net/docs/webhooks), [Get order by ID](https://public-api-docs.easy-orders.net/docs/get-order-by-id).

## Operator workflow

Receive order > resolve any Needs Review flag > select an existing physical wallet > Link & Open WhatsApp > review and send the draft > customer activates using the permanent card URL and PIN.

Use original PIN entry to preserve a legacy credential that has no encrypted delivery record. Incorrect entries are rate limited. Explicit reissue replaces only that selected unactivated wallet's PIN; update the physical credential accordingly. Linking never creates a wallet or changes its QR/NFC destination. Link only saves without opening WhatsApp.

For multiple wallets, assign each physical wallet. The final Link & Open WhatsApp prepares one combined message. If the browser blocks the popup, the retained draft has a retry button. Assignment remains committed. Prepare message can reopen a current draft after refresh; no PINs are kept in browser storage. A WhatsApp draft is not proof of sending; sending remains manual.

Canceled/refunded imported orders allow release only after explicit physical recovery confirmation, for an unactivated, unowned wallet. Release withdraws the old verifier and increments its version. Reassignment needs explicit reissue. Owned wallets cannot be released. Returning/in-delivery status is insufficient for release.

## Security, rollout and rollback

Firebase client access remains denied for all private collections. The Worker checks current administrator authorization. Delivery decrypts AES-GCM ciphertext only for eligible linked wallets at the current credential version and verifies it against the wallet-bound PIN verifier. Activated, disabled, stale or closed-order credentials are not disclosed.

The pre-release Cloudflare rollback version observed on December 11 was `79b98970-c38d-45bc-a5c5-dd0a1e4eec5b`, containing `4eaee84`. Source `4e88246` includes that history. Recheck the deployed version immediately before release. Deploy with `npm.cmd run build:remote-dev`, then `npx.cmd wrangler deploy --config wrangler.savi-dev.jsonc --keep-vars`. Existing secrets are preserved; do not upload `.dev.vars` wholesale.

Before intake is enabled, the recorded pre-release version can restore the previous site without a data migration. After imported records exist, prefer a forward fix or a compatible integration version: the old Worker does not understand imported-order restrictions. Code rollback never rolls back Firestore data. Do not delete records, restore exports over live data, rotate keys or alter ownership as part of rollback.

Historical duplicate backfill and advanced batch re-encryption are deferred with founder approval. Existing key-ring decryption remains supported; no existing key may be removed. Historical records outside the duplicate index require manual review. Physical NFC and real WhatsApp handoff require device acceptance; simulated URL checks are not physical testing.
