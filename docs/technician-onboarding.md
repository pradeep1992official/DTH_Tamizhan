Technician onboarding is available at `/technician/signup`, linked from My Account
and the footer. It uses the existing Firebase Auth signup and sign-in methods.
Applicants provide name, phone, city, experience, 3–10 unique
six-digit service PIN codes, ID type/name/number, separate required ID front and
back uploads, a required
profile photo, and a required toolkit photo. Biography and service-selection fields are not requested;
existing saved values remain compatible. Aadhaar accepts only the last four digits; the form asks
for a masked copy. Applicants consent to verification before submission.

Applications start pending and inactive. `/admin/technicians` is owner-only,
using the existing fixed root identity and verified-email admin authorization.
Ordinary approved admins cannot view identity documents or approve technicians.
Approval requires all three manual review checks (phone, identity, profile) and
a matching phone number verified through Firebase Auth. The applicant can link
the phone in the existing sign-in methods dialog. Approval claims the verified
phone transactionally so two technician accounts cannot share it.

The application, operational registry, phone claim and audit transition commit
together in Firestore. `server_technicians/{uid}.active` is the authoritative
activation flag; users cannot set it through profile data or submitted payloads.
Rejecting a pending application requests changes. Pausing an approved profile
deactivates it. Rejected and paused applicants can resubmit, which resets all
checks and requires a new approval. Approved profiles cannot self-edit. Revision
checks prevent an owner from approving stale details after an applicant edit.
This flow does not grant administrator privileges or access to customer jobs.

Identity data lives in `server_technician_applications`; the operational registry
contains only service/profile fields. The existing default-deny Firestore and
Storage rules protect these server-only paths. Files use `technician-private/`
in the existing Firebase Storage bucket, without public URLs or download tokens.
Only the applicant and owner can download them through authenticated endpoints.
List responses omit ID fields. Downloads are attachments with no-store/nosniff.
Uploads validate MIME/signature and size (2 MB profile, 5 MB toolkit/ID) and are capped
at 20 per account per UTC day. Storage must be enabled with server credentials
permitted to write the configured bucket. Uploads do not activate profiles.

Tests use simulated Firestore transactions, Firebase Auth and Storage to cover
pending-to-approved activation, owner-only review, field-injection rejection,
document privacy, ownership, phone verification/uniqueness, stale revisions,
rejection/resubmission, suspension, PIN limits and upload restrictions. No actual
technician is approved or activated by these tests.
