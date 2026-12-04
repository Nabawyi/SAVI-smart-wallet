# Founder operations

| Event | Action and verification |
| --- | --- |
| Daily health and quotas | Check public health, public fallback and dedicated administrator health, current release version, GraphQL CPU and wall time, resource failures, 429s and 5xx. Review Firebase daily usage against the 50/75/90% thresholds. Record aggregates only. |
| Outage or suspected abuse | Identify whether certificate retrieval, OAuth, account lookup or Firestore failed using sanitized operation and status. Pause generation and nonessential tests at 75% quota. At 90% defer nonessential writes. Edge throttles are approximate per location and shared networks can receive 429. Honor Retry-After. Distributed traffic can still exhaust quota. |
| Deployment regression | Record active and last validated version, review security consequences, obtain founder authorization, use Wrangler rollback on savi-dev, verify version, public and protected health. Returning to Phase 7 restores the earlier revocation limitation. Keep compromised accounts and affected access isolated during rollback. |
| Admin compromise | Remove the exact admin record, disable the Firebase account and revoke refresh tokens. Review generated cards and availability changes with minimum data. Verify old-session denial and normal-user denial before restoring any access. |
| Service key compromise | Contain access. Inventory affected environments and secrets, authorize a new dedicated key, update encrypted bindings, verify OAuth, protected health and rollback compatibility, then retire the old key. Keep development and production credentials separate. |
| PIN lost or signing secret compromised | Regenerate only for the authorized unactivated enabled wallet. Regeneration replaces its old verifier. For rotation inventory outstanding PIN versions, introduce a versioned verification key ring or coordinate reissuance first. Revoke compromised keys and replace affected PINs under an approved plan. |
| Customer removal | Verify the requester through a fresh authenticated session and a separate support confirmation. Inventory owned wallets. Hide or administratively disable public cards, disable the account and revoke sessions. Verify public fallback. Remove unnecessary profile fields, preserve consumed and owned states, and record the decision about retaining identity references. Never recycle a permanent QR automatically. Escalate disputed ownership to the founder. Review retention with counsel, reapply deletions on restores and expire backups on schedule. |
| Backup or recovery | Obtain written scope, budget, operator and destination approval, verify encrypted storage and separate key recovery, then follow the isolated recovery procedure. |
| Domain or launch | Before future purchase assign a renewal owner, enable renewal reminders and verify registrar recovery. For launch require approved domain ownership, complete release checklist, tested rollback and explicit founder authorization. |

[Capacity thresholds](phase-8-performance.md) · [Recovery drill](backup-and-recovery.md)

## Development incident and rollback record

Phase 8 version `6d034fac-a0ac-43ff-917c-ce4f377c0f5d` serves development. Public health, verified customer access and admin health passed after the scoped IAM grant. For the approved critical security regression or widespread authentication failure procedure, target `npm.cmd exec -- wrangler rollback dd5b3518-19f1-468b-baac-022c99c6956b --config wrangler.savi-dev.jsonc`. Confirm traffic allocation, both health checks, normal-user denial and public fallback afterwards. Phase 7 restores the earlier revocation limitation. The observed limiter failure did not trigger rollback.

Until an edge rejection is demonstrated, budget for Firestore reads on every valid public card request. Monitor aggregate public traffic, quota, 429 and resource outcomes. Keep separate counts for application PIN/profile 429s. Retain aggregate counts and timing without account identifiers, addresses or contact data. Founder acceptance of incident ownership, escalation and privacy procedures remains open. [Live results](phase-8-remote-validation.md)

## Orders and activation

Use the [founder workflow](admin-order-activation-workflow.md) for delivery, sending, returns and release. On an ambiguous write or dropped PIN response, refresh the order, inspect the current version and explicitly decide whether regeneration is needed. A click on a draft link provides no sending evidence. Verify the channel before recording confirmation.

For a disputed purchase, check purchaser authorization separately from the verified wallet owner. Record only the information needed for support. On a removal request locate private purchase records, order index tokens, confirmations and release audits in addition to profile and Auth data. Apply the approved retention and erasure decision with an authorized operator and reapply it on restore. Coordinate changes to references and projections in a maintenance window. [Backup and removal](backup-and-recovery.md#private-purchase-records)
