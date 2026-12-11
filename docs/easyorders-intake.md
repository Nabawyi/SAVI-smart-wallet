# EasyOrders intake

This local integration phase brings purchases into the existing private Orders dashboard. An administrator can search for the external order ID, open its details, and inspect the store status and item quantities. Imported orders are read-only during this phase. The existing manual order workflow remains available for manual purchases.

## Connecting a hosted installation

1. Verify the deployed SAVI origin and the release serving it. Append `/api/webhooks/easyorders` to that origin. Only use a host intended to hold customer data.
2. In the EasyOrders seller dashboard, open **Public API → Webhooks → Create Webhook**. Register the HTTPS endpoint for order creation and status changes. Save the generated secrets directly in the corresponding Worker secret bindings.
3. Set `EASYORDERS_STORE_ID` to the seller's store UUID and `EASYORDERS_WEBHOOK_SECRET` to the creation secret. Set `EASYORDERS_STATUS_SECRET` when the status subscription has a separate secret. Set `EASYORDERS_READ_API_KEY` to a key scoped to `orders:read`. For local development these bindings belong in the ignored `.dev.vars`.
4. Verify using a disposable store order. Open **Admin → Orders**, search the external UUID, and check the purchaser, product quantities and provider status. Change its status in the test store and confirm that the same record updates. An HTTP 200 indicates a committed intake transaction or a previously committed event.

The status notification omits the store ID and event time. The Worker fetches the current order from the official API, validates the store and order identity, and compares the provider revision inside the Firestore transaction. It returns an error if the current order cannot be verified. Provider status is independent of SAVI delivery confirmation. [Webhooks](https://public-api-docs.easy-orders.net/docs/webhooks) · [Get order by ID](https://public-api-docs.easy-orders.net/docs/get-order-by-id) · [Provider statuses](https://public-api-docs.easy-orders.net/docs/update-order-status)

## Storage and recovery

The Worker keys an imported order by store and external order UUID. It writes normalized data into the existing private order record, with a separate receipt in `webhookEvents` in the same transaction. Receipts contain an internal order ID, event type, provider revision, outcome and commit time. Existing records require no backfill. The public card API has no access path to purchaser details.

The pre-change source revision is `ed8e65d`. Before any hosted rollout, record the actual deployed Worker version and back up the target data using the existing recovery procedure. To suspend intake after rollout, disable the seller subscriptions and remove the webhook secret. Keep the imported-order guard in any Worker with access to imported records. A pre-integration Worker treats those records as manual purchases.

## Remaining work

Customer duplicate review, physical product mapping, assignment of imported orders, combined WhatsApp delivery, editable templates and production acceptance remain open. SAVI stores a verifier for each issued PIN. A later delivery phase needs an authorized path for unrecoverable PINs and must preserve previously issued physical card destinations. Physical NFC compatibility depends on the URL written to the card and requires a device check.
