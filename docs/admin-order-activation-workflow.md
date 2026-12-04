# Orders & Activation

Open **Admin → Orders & Activation** on savi-dev. This workflow uses private Firestore purchase records. Enter the reference from EasyOrders manually. A verified SAVI administrator records each delivery decision.

## From purchase to activation

1. Select **Create order**. Enter the external reference, purchaser name and phone. Optionally add an email and a short operational note. Keep identity documents, payment information and codes out of notes. Egypt is the default. Select the country for another national number or enter an international number.
2. Under **Link a wallet**, enter the wallet ID, paste its existing SAVI card URL or choose **Scan with camera**. Compare the displayed QR and identifier with the physical card, then confirm. Repeat for additional wallets. Linking an already-issued, unactivated wallet withdraws its previous PIN. Camera frames are decoded on the device and the camera stops after a scan or on close.
3. Choose **Shipped** or **Delivered** after you confirm the physical status, then save. Preparing and shipped orders can be edited. Once a code has been issued, the contact details are locked while that wallet remains linked. The reference is permanent. Internal notes remain editable until closure.
4. On a delivered order, choose **Generate PIN** on the matching wallet. Verify the contact against the purchaser or their authorized recipient. Each wallet has an independent eight-digit code. Keep leading zeros. The code authorizes the first verified account that successfully redeems it. Purchase contact details do not establish account ownership.
5. Choose Arabic or English and open **Send via WhatsApp** or **Send via Email**. Opening a draft intentionally passes the recipient and plaintext message to the selected external service. Send it manually there. **Copy message** also works with a manually opened email app. Protect device and clipboard history. SAVI keeps the code in memory for this interaction and cannot show it again.
6. After sending, choose the channel and **Confirm Code Sent**. A confirmation records an administrator's action. Courier, app delivery and read receipts are unavailable. If the window was closed after you sent the code, use the confirmation beside that wallet. If the code was lost before sending, explicitly regenerate it. This invalidates the old code and clears its sending confirmation.
7. The recipient scans the permanent card QR, signs in or creates and verifies an account, then enters the code. Order details refresh on return to the tab and every minute while visible. **Refresh details** reads immediately. An activated wallet remains bound to its owner.

## Search, cancellation and returns

Search by exact reference, full name, a complete name word or normalized phone. Combine delivery and activation filters. A multi-wallet order matches if a linked wallet has the selected state. Preparing and shipped orders also match awaiting delivery before any wallet is linked. List pages contain up to 20 orders. Each order supports up to 20 active wallet links.

Record **Cancelled** or **Returned** to close an order. Outstanding codes cannot activate wallets on a closed order. The wallet stays associated until physical recovery is confirmed. On the matching unactivated wallet, choose **Release wallet**, check that it is physically recovered or under SAVI control and confirm. Release withdraws the verifier, clears sending metadata and frees the existing identifier in one transaction. An activated return needs manual support. The order workflow cannot transfer or reset its ownership.

The overview counts preparing and shipped **orders**, eligible delivered **wallets** awaiting a code, linked **wallets** with manual sending confirmation for the current code version, and all activated **wallets** still linked to an order. A wallet can count as both confirmed sent and activated. The last measure includes activated returns and disabled activated wallets. These are present-state counts.

## Development deployment

The admin pages are `/admin/orders` and `/admin/orders/:id`. Wallet details link back to the order. Standalone wallets retain the original issuance workflow. Recoverable errors require a fresh read before an administrator retries. Changing PINs has the existing limit of three regenerations per wallet in 15 minutes.

Search uses the inherited `orders.filterKeys` array index and a document-name cursor. The December 4 savi-dev release uses the existing encrypted bindings, runtime permissions, Cloudflare Workers Free plan and Firebase Spark project. Check a physical iOS and Android camera and configured external handlers before depending on them for delivery. Existing production, quota and recovery gates still apply. Obtain founder approval before any production deployment or live index change.

A rollback to a build unaware of order links can bypass delivery gating and leave counts stale. Pause issuance and block affected unactivated wallets before such a rollback. Reconcile links, verifiers and reporting projections before reopening operations.

## December 4 live validation

Savi-dev serves version `42e29654-5741-40a5-ad4f-82375ad2dccc` at 100%. Version `c74ee824-d5e7-43ed-88cf-e6b00635255c` is available for rollback. The hosted order list, order detail and administrator shells opened under enforced CSP. The mobile order journey used password sign-in and a 375 CSS-pixel viewport with zero CSP violations. A verified customer and an anonymous caller were denied order access. A direct Firestore order read using the customer token was denied.

| Live workflow | Result |
| --- | --- |
| Order and wallet association | Created two private orders, edited purchase notes, and ran a combined reference, delivery and activation-state query on the inherited index. Linked two generated wallets to one order and rejected a second active association. |
| Delivery and sending | Both PIN routes rejected issuance before delivery. The order screen issued a PIN after delivery. Both draft URLs were intercepted and validated before any external navigation. Manual confirmation applied only to the current version. Regeneration cleared it and the old code was rejected. |
| Customer and public views | The new PIN activated the owner and the order reported the authoritative state. Existing dashboard data and Save & Publish worked. Personal and Lost Mode exposed only the expected profile fields. Disabling reduced the public response to the disabled state. No purchase details appeared in the checked customer or public responses. |
| Return and release | Release failed for the activated wallet and without recovery confirmation. Confirmed release of the returned, unactivated wallet withdrew its activation verifier and cleared the link. Its previous PIN was rejected. The inspected records contained no plaintext PINs or drafts. |
| Counters and cleanup | Preparing, delivered, sent and activated counts matched the known test contributions. One atomic cleanup commit removed 12 disposable documents and reconciled two newly created shards by subtracting the test orders' contributions. Fifteen disposable document paths and the temporary Auth account were confirmed absent. The dashboard returned to its four zero baseline counts. Founder demonstration records were outside the write set. |

The run used 49 of 60 application API requests, 291 of 300 estimated Firestore reads and 67 of 80 Firestore document mutations, including cleanup. It made six HTML navigations and two temporary Firebase Auth mutations separately. Application requests ran at concurrency one. Live order search completed against the inherited automatic index. Cloudflare confirmed Workers Free and Firebase reported billing disabled.

### Cloudflare performance

The client was active from 04:40:37 to 04:42:12 Cairo time. Cloudflare GraphQL returned status groups totaling 32 requests in that window. Those groups reported zero errors and zero resource-limit outcomes. Successful responses had a median of 5.454 ms CPU and 1,337.135 ms wall time. Invocation-level Observability returned HTTP 403, so the representative figures below refer to timing windows. [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)

| Operation | Worker CPU / wall time | Client round trip |
| --- | ---: | ---: |
| Primary order creation | 11.881 ms / 1,818.668 ms, one HTTP 200 | 1,871 ms |
| First wallet link | 6.419 ms / 1,902.427 ms, maxima across two HTTP 200 responses in the window | 1,953 ms |
| Second wallet link | 5.650 ms / 1,337.135 ms, one HTTP 200 | 1,388 ms |
| Delivery-count summary | No GraphQL sample in the request window | 953 ms |
| Browser PIN issuance | 10.126 ms / 3,025.907 ms, one HTTP 200 | 3,082 ms |
| Second PIN issuance | 5.991 ms / 1,314.608 ms, one HTTP 200 | 1,377 ms |
| PIN regeneration | 7.121 ms / 2,768.097 ms, maxima across two HTTP 200 responses in the window | 2,831 ms |

Creation and browser PIN issuance exceeded the 10 ms Workers Free CPU reference in their sampled windows even though the requests completed. Production CPU headroom remains an open gate alongside physical camera checks and actual WhatsApp and email handler behavior.

[API contracts](phase-3-api.md#private-order-api) · [Operations](operations-runbook.md#orders-and-activation) · [Recovery and removal](backup-and-recovery.md#private-purchase-records)
