Wallet accounts live in `server_wallets/{uid}` with immutable movements in
`server_wallets/{uid}/entries/{operationHash}`. All amounts are integer paise.
The existing default-deny Firestore rules block direct SDK reads and writes;
customers read their own account through authenticated `GET /api/wallet`.

Trusted service code must call `prepareWalletMovement(db, tx, uid, movement)`
inside its Firestore transaction, finish all order reads, then invoke the returned
`commit()` alongside order writes. The operation ID must be a stable, server-derived
business-event ID. A retry has no additional financial effect; reusing the ID with
different details fails. There is intentionally no arbitrary credit/debit HTTP API.

Credits expire 15 calendar months after issuance. The account tracks remaining
credit lots, consumes oldest first, and writes separate expiry movements when the
wallet is next accessed or used. Expiry does not delete or rewrite historical entries.
The active-lot guard keeps transaction writes and account size bounded, failing
closed at 350 outstanding credit lots. History is paginated, 25 entries per page.

The ledger primitive and Account page are implemented. Referral attribution,
completion-triggered reward issuance and checkout redemption still need integration
with their respective order workflows. These callers must enforce the agreed
₹20/₹100 referral rewards, phone uniqueness, no self-referrals and ₹1,200 monthly
cap; debit amounts must come from the server-calculated total after discounts,
with wallet coverage up to 100%. No cash withdrawal is supported.
