Wallet accounts live in `server_wallets/{uid}` with immutable movements in
`server_wallets/{uid}/entries/{operationHash}`. All amounts are integer paise.
The existing default-deny Firestore rules block direct SDK reads and writes;
customers read their own account through authenticated `GET /api/wallet`.

Trusted service code must call `prepareWalletMovement(db, tx, uid, movement)`
inside its Firestore transaction, finish all order reads, then invoke the returned
`commit()` alongside order writes. The operation ID must be a stable, server-derived
business-event ID. A retry has no additional financial effect; reusing the ID with
different details fails. Customers cannot request arbitrary credits or debits.
Approved admins can record adjustments through `/api/admin/rewards/wallet/adjust`;
every adjustment requires an amount, reason and idempotency key, and the ledger
reference records the authenticated administrator.

Credits expire 15 calendar months after issuance. The account tracks remaining
credit lots, consumes oldest first, and writes separate expiry movements when the
wallet is next accessed or used. Expiry does not delete or rewrite historical entries.
The active-lot guard keeps transaction writes and account size bounded, failing
closed at 1,500 outstanding credit lots (covering 15 months at the default monthly
referral maximum). Expired lots are grouped into an expiry debit with their source
lot details retained, so expiration cannot exceed Firestore's transaction write
limit. History is paginated, 25 entries per page.

Booking checkout supports wallet coverage up to 100% of the server-calculated
total after discounts. The wallet debit, booking and booking payment ledger entry
commit together. Cancellation returns wallet payments automatically in the same
transaction as the cancelled status; returned lots keep their original expiry.
Overdue returned credits create explicit expiry entries immediately. Wallet-funded
payments cannot be refunded as cash through the admin refund API.

Referral codes are assigned deterministically per Firebase Auth UID. Signup
attribution is immutable and can be applied within 24 hours of Auth account creation.
Referral links use `/?ref=CODE`; signup also accepts the code manually. Attribution
and reward states live in server-only `server_referrals`. Rewards remain pending
until an admin completes a recharge or marks a new connection installed. Test
orders do not generate rewards. Auth-verified phone numbers (never profile or
booking phone fields) enforce one award per phone per service kind, globally.
Self-referral checks compare both UID and verified phone. The default rewards are
₹20 for the first completed recharge and ₹100 for a completed connection; both
can be earned. Monthly counters use the Asia/Kolkata calendar month and share
the wallet transaction, with a default ₹1,200 cap per referrer. Rewards awaiting
phone verification or monthly capacity can be rechecked by an approved admin
against the persisted completed order. No cash withdrawal is supported.

`/admin/rewards` manages reward amounts and instant discounts (default ₹30 for
exactly six months, ₹60 for twelve months, ₹100 once per new connection booking).
Settings writes create audit records in `server_rewards_audit`. Prices and reward
amounts are calculated on the server; existing order snapshots are preserved.
Recharge payment records retain both the original recharge face value and the
discount, so staff can distinguish the operator recharge value from cash collected.
