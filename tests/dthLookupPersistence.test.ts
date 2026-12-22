import { beforeEach, expect, it, vi } from 'vitest';
import express from 'express';
const f = vi.hoisted(() => ({ write: vi.fn(), existing: true, result: vi.fn() }));
vi.mock('../server/middleware/auth', () => ({
  verifyAuthToken: async () => ({ uid: 'customer' }), isCallerAdminAuthorized: async () => ({ authorized: false }),
  getAdminFirestore: () => ({ collection: () => ({
    where: () => ({ get: async () => ({ docs: f.existing ? [{ data: () => ({ operator: 'airtel_dth', smartCardNumber: '3045340569' }), ref: { set: f.write } }] : [] }) }),
    doc: () => ({ set: f.write }),
  }) }),
}));
vi.mock('../server/persistence', () => ({ usesFirestore: () => true }));
vi.mock('../server/models/dthLookup', () => ({ dthLookupConfigured: () => true, dthLookupProviders: () => [], lookupDth: vi.fn() }));
vi.mock('../server/models/customerDthLookup', () => ({ customerDthLookup: f.result, LookupLimitError: class extends Error {}, rememberVerifiedCustomerLookup: vi.fn() }));
vi.mock('../server/middleware/ticketProtection', () => ({ ticketProtection: (_req: unknown, _res: unknown, next: () => void) => next() }));
vi.mock('../server/rechargeFeature', () => ({ rechargeGuard: (_req: unknown, _res: unknown, next: () => void) => next() }));
import { dthLookupRouter, persistLookupConnection } from '../server/routes/dthLookup';
beforeEach(() => { vi.resetAllMocks(); f.existing = true; f.write.mockResolvedValue(undefined); });
it('omits missing optional values for existing and new connections', async () => {
  for (const existing of [true, false]) {
    f.existing = existing;
    await persistLookupConnection('customer', 'airtel_dth', '3045340569', { next_recharge_date: '2026-12-31', balance: 'unavailable' });
    const value = f.write.mock.calls.at(-1)![0];
    expect(value.nextRechargeDate).toBe('2026-12-31');
    expect(Object.values(value)).not.toContain(undefined);
    expect(value).not.toHaveProperty('balance');
  }
});
it('returns verified details even when saving the connection fails', async () => {
  f.result.mockResolvedValue({ success: true, details: { next_recharge_date: '2026-12-31', name: 'Customer' } });
  f.write.mockRejectedValue(new Error('storage unavailable'));
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const app = express(); app.use(express.json()); app.use(dthLookupRouter);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/api/dth-lookup`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operator: 'airtel_dth', subscriberId: '3045340569', consent: true }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, details: { name: 'Customer' } });
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); warn.mockRestore(); }
});
