import express from 'express';
import { beforeEach, expect, it, vi } from 'vitest';
import { defaultRewardsSettings } from '../src/lib/rewards';
const f = vi.hoisted(() => ({ writes: [] as any[], previous: undefined as any, reads: 0 }));
vi.mock('../server/middleware/auth', () => ({
  verifyAuthToken: async (req: any) => req.headers.authorization ? { uid: req.headers.authorization } : null,
  isCallerAdminAuthorized: async (req: any) => ({ authorized: req.headers.authorization === 'admin', email: 'approved@example.com' }),
  getAdminFirestore: () => ({ doc: (path: string) => ({ path, get: async () => { f.reads++; return { data: () => f.previous }; } }), collection: () => ({ doc: () => ({ path: 'audit' }) }), runTransaction: async (fn: any) => fn({ get: async () => ({ data: () => f.previous }), set: (...args: any[]) => f.writes.push(args), create: (...args: any[]) => f.writes.push(args) }) }),
}));
vi.mock('../server/middleware/rateLimiter', () => ({ adminLimiter: (_req: any, _res: any, next: any) => next(), orderCreateLimiter: (_req: any, _res: any, next: any) => next() }));
import { rewardsRouter } from '../server/routes/rewards';
import { clearPublicRewardsSettings, readPublicRewardsSettings, readRewardsSettings } from '../server/models/rewards';
beforeEach(() => { clearPublicRewardsSettings(); f.writes = []; f.previous = undefined; f.reads = 0; });

it('deduplicates public display reads while financial readers stay fresh and admin saves invalidate', async () => {
  await Promise.all(Array.from({ length: 100 }, () => readPublicRewardsSettings()));
  expect(f.reads).toBe(1);
  const updated = { ...defaultRewardsSettings, enabled: false };
  f.previous = { settings: updated };
  expect((await readRewardsSettings()).enabled).toBe(false); expect(f.reads).toBe(2);
  expect((await readPublicRewardsSettings()).enabled).toBe(true);
  expect((await request('/api/admin/rewards/settings', 'admin', updated)).status).toBe(200);
  const response = await request('/api/rewards/settings');
  expect(response.body.settings.enabled).toBe(false);
  expect(response.cacheControl).toBe('public, max-age=30, s-maxage=30');
  expect(f.reads).toBe(3);
});
async function request(path: string, token?: string, body?: unknown) {
  const app = express(); app.use(express.json()); app.use(rewardsRouter); const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  try { const response = await fetch(`http://127.0.0.1:${(server.address() as any).port}${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: response.status, cacheControl: response.headers.get('cache-control'), body: await response.json() }; }
  finally { await new Promise<void>(resolve => server.close(() => resolve())); }
}
it('exposes only public policy defaults without authentication', async () => {
  const result = await request('/api/rewards/settings'); expect(result.body).toEqual({ success: true, settings: defaultRewardsSettings });
  expect((await request('/api/referrals')).status).toBe(401);
});
it.each([undefined, 'customer', 'revoked-admin'])('blocks non-admin settings and wallet writes (%s)', async token => {
  expect((await request('/api/admin/rewards/settings', token, defaultRewardsSettings)).status).toBe(403);
  expect((await request('/api/admin/rewards/wallet/adjust', token, { uid: 'victim', amountPaise: 100000 })).status).toBe(403);
  expect((await request('/api/admin/rewards/retry', token, { uid: 'victim', kind: 'connection' })).status).toBe(403);
  expect(f.writes).toHaveLength(0);
});
it('saves validated settings and an audit entry under the authenticated administrator', async () => {
  const result = await request('/api/admin/rewards/settings', 'admin', { ...defaultRewardsSettings, connectionDiscountPaise: 9000 });
  expect(result.status).toBe(200); expect(f.writes).toHaveLength(2);
  expect(f.writes[1][1]).toMatchObject({ by: 'approved@example.com', settings: { connectionDiscountPaise: 9000 } });
});
it('rejects negative, fractional and unknown policy fields', async () => {
  for (const invalid of [{ rechargeReferralPaise: -1 }, { rechargeSixMonthPaise: 1.5 }, { balance: 100000 }]) expect((await request('/api/admin/rewards/settings', 'admin', { ...defaultRewardsSettings, ...invalid })).status).toBe(400);
  expect(f.writes).toHaveLength(0);
});
