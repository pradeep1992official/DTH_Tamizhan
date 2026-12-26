# Paid service dispatch

- Verified captured INR 50 service payments activate dispatch atomically with payment confirmation. Customer input cannot activate it. The initial help ticket remains visible to admin before payment, but technicians cannot see or accept it.
- Admin's **Raise request** form defaults to **Waive INR 50 service fee**. The authenticated admin UID, reason and time are recorded with a fee-waiver audit event. These complimentary requests enter the same queue, cancellation and 20-minute timeout flow without setting a fake paid state. Customers cannot request or submit this waiver. Admin can record the operator complaint reference directly for a waived request after timeout.
- The 20-minute deadline starts at server payment confirmation, not when the customer fills the form. Payment/webhook retries do not restart it.
- Durable fan-out creates in-app notifications for all approved, active technicians covering the exact PIN, excluding technicians who cancelled this job. It paginates in batches of 100. These notifications contain request number, PIN and issue category; customer name, phone, address and free-text issue details are excluded. The technician page polls every 15 seconds while visible; it is not an SMS, WhatsApp or background push service.
- Acceptance uses a Firestore transaction and rejects overdue jobs even if maintenance has not run yet. Only the winner receives customer details.
- Technician cancellation records an immutable event and requeues a paid, open request for other technicians, with a fresh 20-minute deadline. The cancelling technician loses contact access and is excluded from accepting the same job. Their cancellation remains in History; the admin sees the reason.
- After two distinct technicians cancel the same job, it immediately moves to `operator_pending` and queues the admin email alert. It is not reoffered to a third technician. Both names/reasons remain visible in admin; repeated cancellation retries never increment the count or duplicate the alert.
- No acceptance by the deadline moves the job to `operator_pending`. Admin sees a persistent operator queue and a durable Brevo email alert is queued for `orders@dthtamizhan.in`. This does not register a complaint with any operator automatically.
- Admin uses **Open complaint** to register manually and save the company reference. Registration removes it from the operator alert queue. Technician completion resolves the source ticket, preventing the previous unplaced-request refund timer from refunding completed work. Automatic refunds skip an assigned job; manual refund remains an admin action.
- A verified legacy payment missing a PIN still records the payment and flags manual review; it never silently fails payment confirmation.

## Deployment prerequisites

The authenticated endpoint `POST /api/internal/tickets/run` owns unified dispatch and notification maintenance. **Schedule that endpoint once per minute in Cloud Scheduler for reliable operation when Cloud Run is scaled to zero or no browser is open.** When `TICKET_SCHEDULER_SECRET` is configured, production server timers default off. Without a scheduler secret, long-running production servers use an in-process fallback. The alert therefore runs around 20 minutes, plus scheduler/worker latency.

Use a strong `TICKET_SCHEDULER_SECRET` as the endpoint's Bearer token. Never put it in client code or a checked-in scheduler configuration. Configure the scheduler request after deploying this backend, using the existing secret through your deployment secret handling. Do not rely on a browser tab or an in-process timer alone in production.

Brevo must be enabled with its verified sender, key and daily allowance. Email work uses leases, a stable provider idempotency key, and a bounded retry window. Ambiguous old attempts become `review`; the persistent admin operator queue remains the source of truth. Notifications may be delayed by provider failures or quota limits.

Service checkout supports configured Razorpay test or live keys; production live ₹50 payments were enabled separately. The maintenance scheduler and FCM job-push function are deployed. Automated tests use mocks and do not charge customers or send production job alerts.

New server-only collections: `server_service_dispatch_events`, `server_technician_job_notifications`, `server_service_operator_alerts`; existing default-deny Firestore rules keep them inaccessible to direct client SDK calls. All access uses authenticated backend routes.

## Admin walk-in requests

In **Technician jobs → Raise request**, choose **New / walk-in customer** for someone who has not signed up. Name, mobile number, PIN, address, brand, subscriber ID and issue are required; email and a Firebase Auth account are not required. These requests use the admin fee waiver and enter the existing dispatch, acceptance, cancellation, push and timeout flow.

Walk-in records use a private, server-generated request owner ID, stable across retries of the same admin request. No Firebase Auth account is created, and a later signup is not automatically linked using an unverified phone number. The ticket and service record explicitly mark the customer as walk-in. Track the request in admin; customer email notifications are skipped. Use **Existing account** to link a registered email or UID, including when payment is required.

## Read quota protection

Unified maintenance checks dispatch and new-connection notifications once per minute. Unpaid expiry, missing receipts, automatic refunds and ticket emails are recovered every five minutes; recovery can therefore add up to five minutes of latency. Payment confirmation and manual actions keep their existing behavior. A shared renewable storage lease prevents concurrent maintenance across server instances, and a durable checkpoint suppresses duplicate successful calls within 55 seconds. Failed stages do not advance the recovery checkpoint.

Local maintenance timers default off. Set `BACKGROUND_MAINTENANCE_ENABLED=true` to opt in, preferably against a separate test database, or for a long-running fallback server. With a scheduler secret configured, verify that the scheduler is enabled; setting a secret alone does not schedule work. The fallback backs off quota errors from 15 minutes to one hour. Recharge reconciliation uses a shared renewable lease and polls every five minutes; payment confirmation and webhooks remain immediate. Configure Cloud Scheduler retries sparingly: each retry is another service request, while durable checkpoints and the next scheduled run preserve recovery.

Manual-review notification events retain their status and skip ticket/Auth lookups. Deferred events skip those lookups until their next attempt. Provider failures retry after five minutes with the existing idempotency key; disabled service test emails are reconsidered after 24 hours, and daily email quota deferrals resume at the next UTC day.

Deploy the maintenance indexes in firestore.indexes.json alongside the backend and wait for them to finish building. Verify scan consumption with Query Explain after the daily quota resets. Indexes and slower polling reduce future reads; they do not restore an already exhausted quota.

At startup, Firestore quota exhaustion (gRPC code 8) logs a dependency-outage warning and allows the HTTP server to start. API quota failures return a non-cacheable 503 with `Retry-After`; server logs include only a route template, error class and sanitized error code. Other storage errors, including credentials and permission failures, still abort startup. The health endpoint is HTTP liveness, not proof of database availability.

Public new-connection browsing uses `/api/new-connection/catalog`: one shared, active-only catalog load per server process every 30 seconds, with explicit public schemas. Admin catalog commits invalidate that process's catalog cache; other processes expire within 30 seconds. Browser and shared HTTP caches may retain public display responses for 30 seconds. Booking validation uses fresh authoritative records.

Firestore display and reporting read failures use a 60-second cooldown. Errors remain errors; no empty success or indefinite stale fallback is returned. Fresh validation readers bypass display caches. Report order snapshots last 30 seconds and preserve payment/fulfillment provenance, but cold refreshes still scan the underlying records. Revenue totals use a filtered Firestore aggregation with per-payment paise rounding; aggregation can still consume read units for scanned data. Deploy the new payment aggregation index with these changes and measure production consumption after rollout.


Tickets automatically close after 30 days without updates during the five-minute recovery pass of `/api/internal/tickets/run`. Customer/admin replies and ticket edits reset `updatedAt`; legacy replies are checked before closing. Eligible statuses are open, in_progress, placed_with_company and resolved. Pending payments, unplaced paid requests, refunds and expired tickets retain their existing recovery workflows. Closing adds an audit history entry and releases only a lock still owned by that ticket. Deploy the backend change and keep the existing scheduler enabled; local maintenance is opt-in as described above.
