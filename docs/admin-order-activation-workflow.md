# Orders & Activation

Open **Admin → Orders & Activation**. This local workflow uses private Firestore purchase records. Enter the reference from EasyOrders manually. A verified SAVI administrator records each delivery decision.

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

## Local implementation and deployment

The admin pages are `/admin/orders` and `/admin/orders/:id`. Wallet details link back to the order. Standalone wallets retain the original issuance workflow. Recoverable errors require a fresh read before an administrator retries. Changing PINs has the existing limit of three regenerations per wallet in 15 minutes.

No new composite index or infrastructure is required. Search uses a single automatic array index and a document-name cursor. Before a separately approved savi-dev rollout, confirm automatic indexing for `orders.filterKeys`, existing Worker bindings, denial of direct Firestore access, built HTML camera policy and budget for a disposable end-to-end smoke test. Check a physical iOS and Android camera and configured external handlers. Existing production, quota and recovery gates still apply. Obtain founder approval before deployment or any live index change.

A rollback to a build unaware of order links can bypass delivery gating and leave counts stale. Pause issuance and block affected unactivated wallets before such a rollback. Reconcile links, verifiers and reporting projections before reopening operations.

[API contracts](phase-3-api.md#private-order-api) · [Operations](operations-runbook.md#orders-and-activation) · [Recovery and removal](backup-and-recovery.md#private-purchase-records)
