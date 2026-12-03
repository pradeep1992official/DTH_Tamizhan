# Technician app installation and job push

The footer offers **Install app**. Chromium uses its native install prompt; Safari shows Home Screen instructions. The app opens `/technician/jobs`. Installing and opting into notifications are separate actions. On iPhone/iPad, install from Safari before enabling alerts.

The service worker is bundled locally from `src/pwa-sw.ts` during `npm run build`. It caches only the offline information page and app icons. It never caches authenticated pages, API responses, payments or customer data. Requests and acceptance still require an internet connection.

Approved, active technicians can choose **Enable alerts** on their jobs page. Permission is requested only after choosing this button. Browser FCM tokens are registered through authenticated server endpoints, capped at ten devices per account, and refreshed on return visits. Logout removes the device subscription before changing accounts. A token ownership record prevents an old account's stored token from receiving alerts after another account registers that browser.

`FIREBASE_MESSAGING_VAPID_KEY` is the public Firebase web-push key, served by `/api/push/config`. Its private counterpart remains with Firebase. Browser tokens and subscription documents are server-only under the existing default-deny Firestore rules.

The existing service-dispatch worker creates one `server_technician_job_notifications` record for each eligible technician after verified ₹50 payment or an audited admin fee waiver. Requeued jobs receive a new notification for their queue round. The `technicianJobPush` second-generation Cloud Function triggers on these records in the named Enterprise database. Queue fan-out runs on the existing one-minute maintenance schedule; push follows notification creation.

The function rechecks active approval, both approved PIN lists, exclusions, queue round, payment/waiver and the acceptance deadline. Payloads contain only a request reference, PIN, issue category and expiry. No customer name, address, phone number or free text is sent. Notifications open the jobs list; the normal transaction lock controls acceptance and access to contact details.

Delivery uses a transaction lease, per-device delivery markers, retryable function events and stable browser notification tags. Invalid tokens are removed; devices not refreshed for 30 days are skipped. Push delivery is best effort: permission, browser/OS settings, network conditions and battery restrictions can delay or suppress alerts. The in-app queue remains authoritative. An ambiguous send can be retried; the notification tag collapses duplicates rather than claiming exactly-once delivery.

Deploy the function with `npx firebase-tools deploy --only functions:technician-push --project gen-lang-client-0168639596`. Deploy the app backend with the public VAPID environment setting, then Firebase Hosting including `sw.js`, icons, offline page and manifest. The function uses the runtime service account's Firestore and Firebase Messaging permissions; no browser service-account credentials are used.

Validation covers eligibility, unpaid/accepted/expired/requeued requests, admin waivers, retries, duplicate events, token ownership, token cleanup and registration limits. Device-level QA: install on a supported phone, sign in as an approved technician, enable alerts, background the app, then create a paid or waived request in an approved PIN. Verify tap opens jobs and acceptance reveals contacts only after the lock succeeds. Do not create fake production customer jobs merely to test delivery.
