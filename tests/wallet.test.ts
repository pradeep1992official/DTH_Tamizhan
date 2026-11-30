import { describe, expect, it, vi } from 'vitest';
vi.mock('../server/middleware/auth', () => ({ getAdminFirestore: vi.fn() }));
import { prepareWalletMovement } from '../server/models/wallet';
import { creditExpiry } from '../src/lib/wallet';

function store() {
  const records = new Map<string, any>();
  const ref = (path: string): any => ({ path, collection: (name: string) => ({ doc: (id: string) => ref(`${path}/${name}/${id}`) }) });
  const db: any = { doc: ref };
  const tx: any = { get: vi.fn(async (r: any) => ({ exists: records.has(r.path), data: () => records.get(r.path) })), create: vi.fn((r: any, data: any) => { if (records.has(r.path)) throw new Error('duplicate'); records.set(r.path, structuredClone(data)); }), set: vi.fn((r: any, data: any) => records.set(r.path, structuredClone(data))) };
  async function move(operationId: string, type: 'credit' | 'debit', amountPaise: number, at = '2026-01-01T00:00:00Z') {
    const result = await prepareWalletMovement(db, tx, 'customer', { operationId, type, amountPaise, reason: 'Test reward', reference: 'order-1' }, new Date(at));
    result.commit(); return result;
  }
  return { db, tx, records, move };
}
describe('wallet ledger', () => {
  it('records every movement with the balance, spending oldest credits first', async () => {
    const s = store();
    await s.move('reward1', 'credit', 2000);
    await s.move('reward2', 'credit', 10000, '2026-02-01T00:00:00Z');
    expect((await s.move('order1', 'debit', 2500, '2026-03-01T00:00:00Z')).balancePaise).toBe(9500);
    expect(s.records.get('server_wallets/customer').lots).toEqual([expect.objectContaining({ remainingPaise: 9500 })]);
    expect([...s.records.keys()].filter(key => key.includes('/entries/'))).toHaveLength(3);
  });
  it('does not double-credit retries and rejects changed amounts', async () => {
    const s = store(); await s.move('reward', 'credit', 2000);
    expect((await s.move('reward', 'credit', 2000)).duplicate).toBe(true);
    expect(s.tx.create).toHaveBeenCalledTimes(1);
    await expect(s.move('reward', 'credit', 2100)).rejects.toThrow('IDEMPOTENCY_CONFLICT');
  });
  it('rejects overdrafts and fractional paise without writes', async () => {
    const s = store();
    await expect(s.move('order', 'debit', 1)).rejects.toThrow('INSUFFICIENT');
    await expect(s.move('reward', 'credit', 1.5)).rejects.toThrow('INVALID');
    expect(s.tx.set).not.toHaveBeenCalled();
  });
  it('expires only remaining credits with a separate debit entry exactly once', async () => {
    const s = store(); await s.move('reward', 'credit', 2000); await s.move('order', 'debit', 500);
    const expiry = await prepareWalletMovement(s.db, s.tx, 'customer', undefined, new Date('2027-04-01T00:00:00Z'));
    expect(expiry.balancePaise).toBe(0); expiry.commit();
    const expired = [...s.records.values()].filter(row => row.type === 'expiry');
    expect(expired).toHaveLength(1); expect(expired[0].amountPaise).toBe(1500);
    (await prepareWalletMovement(s.db, s.tx, 'customer', undefined, new Date('2027-04-02T00:00:00Z'))).commit();
    expect([...s.records.values()].filter(row => row.type === 'expiry')).toHaveLength(1);
  });
  it('rejects spending a credit at the exact expiry boundary without creating a debit', async () => {
    const s = store(); await s.move('reward', 'credit', 2000);
    const expiry = creditExpiry(new Date('2026-01-01T00:00:00Z'));
    await expect(s.move('expired-spend', 'debit', 1, expiry)).rejects.toThrow('INSUFFICIENT_WALLET_CREDITS');
    expect([...s.records.values()].filter(row => row.type === 'debit')).toHaveLength(0);
    const expired = await prepareWalletMovement(s.db, s.tx, 'customer', undefined, new Date(expiry)); expired.commit();
    expect(expired.balancePaise).toBe(0);
  });
  it('clamps expiry to the last day of the target month', () => {
    expect(creditExpiry(new Date('2026-01-31T12:00:00Z'))).toBe('2027-04-30T12:00:00.000Z');
  });
  it('restores cancelled-booking credits with original deadlines and immediately expires overdue returns', async () => {
    const s = store();
    const restored = await prepareWalletMovement(s.db, s.tx, 'customer', { operationId: 'refund', type: 'credit', amountPaise: 3000, reason: 'Cancelled booking', reference: 'order', restoredLots: [{ amountPaise: 1000, expiresAt: '2026-01-01T00:00:00.000Z' }, { amountPaise: 2000, expiresAt: '2027-01-01T00:00:00.000Z' }] }, new Date('2026-11-01T00:00:00Z'));
    restored.commit(); expect(restored.balancePaise).toBe(2000);
    expect(s.records.get('server_wallets/customer').lots).toEqual([expect.objectContaining({ remainingPaise: 2000, expiresAt: '2027-01-01T00:00:00.000Z' })]);
    expect([...s.records.values()].filter(row => row.type === 'expiry')).toHaveLength(1);
  });
  it('handles fifteen months of maximum referral credits without exceeding transaction write limits', async () => {
    const s = store(); const lots = Array.from({ length: 900 }, (_, i) => ({ id: `reward_${i}`, remainingPaise: 2000, expiresAt: '2026-01-01T00:00:00.000Z' }));
    s.records.set('server_wallets/customer', { balancePaise: 1800000, lots });
    const expired = await prepareWalletMovement(s.db, s.tx, 'customer', undefined, new Date('2026-11-01T00:00:00Z')); expired.commit();
    expect(expired.balancePaise).toBe(0); expect(s.tx.create).toHaveBeenCalledTimes(1);
    const entry = [...s.records.values()].find(row => row.type === 'expiry');
    expect(entry.amountPaise).toBe(1800000); expect(entry.expiredLots).toHaveLength(900);
  });
  it('stages writes so the calling order transaction can still perform reads', async () => {
    const s = store();
    const result = await prepareWalletMovement(s.db, s.tx, 'customer', { operationId: 'a', type: 'credit', amountPaise: 20, reason: 'Reward', reference: 'order' });
    expect(s.tx.set).not.toHaveBeenCalled(); expect(s.tx.create).not.toHaveBeenCalled();
    result.commit(); expect(s.tx.create).toHaveBeenCalledTimes(1); expect(s.tx.set).toHaveBeenCalledTimes(1);
  });
});
