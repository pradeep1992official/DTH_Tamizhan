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

`server.ts` runs dispatch maintenance every 15 seconds while the process is alive. The authenticated existing endpoint `POST /api/internal/tickets/run` also runs it. **Schedule that endpoint once per minute in Cloud Scheduler for reliable operation when Cloud Run is scaled to zero or no browser is open.** The alert therefore runs around 20 minutes, plus scheduler/worker latency.

Use a strong `TICKET_SCHEDULER_SECRET` as the endpoint's Bearer token. Never put it in client code or a checked-in scheduler configuration. Configure the scheduler request after deploying this backend, using the existing secret through your deployment secret handling. Do not rely on a browser tab or an in-process timer alone in production.

Brevo must be enabled with its verified sender, key and daily allowance. Email work uses leases, a stable provider idempotency key, and a bounded retry window. Ambiguous old attempts become `review`; the persistent admin operator queue remains the source of truth. Notifications may be delayed by provider failures or quota limits.

Service checkout supports configured Razorpay test or live keys; production live ₹50 payments were enabled separately. The maintenance scheduler and FCM job-push function are deployed. Automated tests use mocks and do not charge customers or send production job alerts.

New server-only collections: `server_service_dispatch_events`, `server_technician_job_notifications`, `server_service_operator_alerts`; existing default-deny Firestore rules keep them inaccessible to direct client SDK calls. All access uses authenticated backend routes.

## Admin walk-in requests

In **Technician jobs → Raise request**, choose **New / walk-in customer** for someone who has not signed up. Name, mobile number, PIN, address, brand, subscriber ID and issue are required; email and a Firebase Auth account are not required. These requests use the admin fee waiver and enter the existing dispatch, acceptance, cancellation, push and timeout flow.

Walk-in records use a private, server-generated request owner ID, stable across retries of the same admin request. No Firebase Auth account is created, and a later signup is not automatically linked using an unverified phone number. The ticket and service record explicitly mark the customer as walk-in. Track the request in admin; customer email notifications are skipped. Use **Existing account** to link a registered email or UID, including when payment is required.
