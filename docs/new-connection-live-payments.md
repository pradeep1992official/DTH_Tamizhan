New connection bookings support live Razorpay payments when
`NC_RAZORPAY_LIVE_ENABLED=true` and the shared Razorpay credentials use an
`rzp_live_` key. Test keys continue to require `NC_RAZORPAY_TEST_ENABLED=true`.
An enable flag for one mode does not enable the other. Catalog payment settings
must also enable Razorpay and select full or partial payment.

This supersedes the test-only restrictions in the original booking guide.
Order snapshots and checkout responses record the actual key mode. Verification,
reconciliation and refunds retain server-side order/owner/amount/currency binding;
a persisted booking cannot be settled using credentials for the other mode.
Only captured payments are recorded as paid. Live bookings do not show test banners.

The shared Razorpay webhook uses `/api/webhooks/recharges` and the existing
`RAZORPAY_RECHARGE_WEBHOOK_SECRET`. Configure the matching live dashboard webhook
using the existing deployment URL. Browser confirmation and status reconciliation
also verify payments directly with Razorpay.
