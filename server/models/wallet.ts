import { createHash } from 'node:crypto';
import { FieldPath, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { getAdminFirestore } from '../middleware/auth';
import { creditExpiry, type WalletEntry, type WalletPage } from '../../src/lib/wallet';

interface Lot { id: string; remainingPaise: number; expiresAt: string }
interface Wallet { balancePaise: number; lots: Lot[] }
export interface WalletMovement {
  operationId: string;
  type: 'credit' | 'debit';
  amountPaise: number;
  reason: string;
  reference: string;
}
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
function validateUid(uid: string) {
  if (!uid || uid.includes('/') || uid.length > 128) throw new Error('INVALID_WALLET_OWNER');
}

/** Trusted server callers only. Call before other transaction writes; never expose as a generic HTTP mutation.
 * The returned writer lets the caller finish order reads before committing wallet and order together. */
export async function prepareWalletMovement(db: Firestore, tx: Transaction, uid: string, movement?: WalletMovement, now = new Date()) {
  validateUid(uid);
  if (movement && (!Number.isSafeInteger(movement.amountPaise) || movement.amountPaise <= 0 ||
    !['credit', 'debit'].includes(movement.type) || !movement.operationId?.trim() || movement.operationId.length > 256 ||
    !movement.reason?.trim() || movement.reason.length > 200 || !movement.reference?.trim() || movement.reference.length > 256)) throw new Error('INVALID_WALLET_MOVEMENT');
  const account = db.doc(`server_wallets/${uid}`);
  const ledger = account.collection('entries');
  const snapshot = await tx.get(account);
  const state = (snapshot.data() || { balancePaise: 0, lots: [] }) as Wallet;
  if (!Number.isSafeInteger(state.balancePaise) || state.balancePaise < 0 || !Array.isArray(state.lots) ||
    state.lots.some(lot => !Number.isSafeInteger(lot.remainingPaise) || lot.remainingPaise <= 0 || !Number.isFinite(Date.parse(lot.expiresAt))) ||
    state.lots.reduce((sum, lot) => sum + lot.remainingPaise, 0) !== state.balancePaise) throw new Error('WALLET_RECONCILIATION_REQUIRED');
  const at = now.toISOString();
  const entries: WalletEntry[] = [];
  let balance = state.balancePaise;
  let lots = state.lots.filter(lot => {
    if (lot.expiresAt > at) return true;
    balance -= lot.remainingPaise;
    entries.push({ id: `expiry_${lot.id}`, type: 'expiry', amountPaise: lot.remainingPaise, balanceAfterPaise: balance, reason: 'Credit expired after 15 months', reference: lot.id, createdAt: at, expiresAt: null });
    return false;
  }).map(lot => ({ ...lot })).sort((a, b) => a.expiresAt.localeCompare(b.expiresAt) || a.id.localeCompare(b.id));
  let duplicate = false;
  if (movement) {
    const id = hash(movement.operationId);
    const previous = await tx.get(ledger.doc(id));
    const fingerprint = hash(JSON.stringify(movement));
    if (previous.exists) {
      if (previous.data()?.fingerprint !== fingerprint) throw new Error('WALLET_IDEMPOTENCY_CONFLICT');
      duplicate = true;
    } else {
      if (movement.type === 'credit') {
        if (lots.length >= 350) throw new Error('WALLET_ACTIVE_CREDIT_LIMIT');
        balance += movement.amountPaise;
        if (!Number.isSafeInteger(balance)) throw new Error('WALLET_AMOUNT_OVERFLOW');
        lots.push({ id, remainingPaise: movement.amountPaise, expiresAt: creditExpiry(now) });
      } else {
        if (movement.amountPaise > balance) throw new Error('INSUFFICIENT_WALLET_CREDITS');
        let remaining = movement.amountPaise;
        for (const lot of lots) { const used = Math.min(remaining, lot.remainingPaise); lot.remainingPaise -= used; remaining -= used; }
        lots = lots.filter(lot => lot.remainingPaise > 0);
        balance -= movement.amountPaise;
      }
      entries.push({ id, type: movement.type, amountPaise: movement.amountPaise, balanceAfterPaise: balance, reason: movement.reason, reference: movement.reference, createdAt: at, expiresAt: movement.type === 'credit' ? creditExpiry(now) : null });
    }
  }
  return { balancePaise: balance, duplicate, commit: () => {
    if (!entries.length) return;
    for (const entry of entries) tx.create(ledger.doc(entry.id), { ...entry, ...(movement && entry.type !== 'expiry' ? { fingerprint: hash(JSON.stringify(movement)) } : {}) });
    tx.set(account, { balancePaise: balance, lots, updatedAt: at });
  } };
}

export async function getWallet(uid: string, cursor?: string): Promise<WalletPage> {
  const db = getAdminFirestore();
  const balancePaise = await db.runTransaction(async tx => {
    const prepared = await prepareWalletMovement(db, tx, uid); prepared.commit(); return prepared.balancePaise;
  });
  let query = db.collection(`server_wallets/${uid}/entries`).orderBy('createdAt', 'desc').orderBy(FieldPath.documentId(), 'desc').limit(26);
  if (cursor) {
    const decoded = JSON.parse(Buffer.from(cursor, 'base64url').toString());
    if (!Array.isArray(decoded) || decoded.length !== 2 || typeof decoded[0] !== 'string' || !Number.isFinite(Date.parse(decoded[0])) || typeof decoded[1] !== 'string' || !/^[\w-]{1,128}$/.test(decoded[1])) throw new Error('INVALID_CURSOR');
    query = query.startAfter(...decoded);
  }
  const rows = await query.get();
  const entries = rows.docs.slice(0, 25).map(row => {
    const { type, amountPaise, balanceAfterPaise, reason, reference, createdAt, expiresAt } = row.data();
    return { id: row.id, type, amountPaise, balanceAfterPaise, reason, reference, createdAt, expiresAt } as WalletEntry;
  });
  const last = entries.at(-1);
  return { balancePaise, entries, nextCursor: rows.size > 25 && last ? Buffer.from(JSON.stringify([last.createdAt, last.id])).toString('base64url') : null };
}
