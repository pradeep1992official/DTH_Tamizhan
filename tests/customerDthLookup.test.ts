import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import express from 'express';
import { createHash } from 'node:crypto';
const f = vi.hoisted(() => ({ records: new Map<string, any>(), provider: vi.fn(), auth: true, protections: 0, contacts: 0, tail: Promise.resolve() as Promise<unknown>, commitFailure: false }));
vi.mock('../server/persistence', () => ({
  documentKey: (value: string) => createHash('sha256').update(value).digest('hex'),
}));
vi.mock('../server/models/dthLookup', () => ({ dthLookupConfigured: () => true, lookupDth: f.provider }));
vi.mock('../server/middleware/auth', () => ({ verifyAuthToken: async () => f.auth ? { uid: 'route-user' } : null, isCallerAdminAuthorized: async () => ({ authorized: false }),
  getAdminFirestore: () => ({
    collection: (name: string) => ({ doc: (id: string) => { expect(name).toBe('server_runtime'); return { id }; } }),
    runTransaction: (action: any) => {
      const run = f.tail.then(async () => {
        const writes: { id: string; value: any }[] = [];
        const result = await action({
          get: async (ref: any) => { if (writes.length) throw new Error('Read after write'); return { data: () => structuredClone(f.records.get(ref.id)) }; },
          set: (ref: any, value: any) => writes.push({ id: ref.id, value: structuredClone(value) }),
        });
        if (f.commitFailure) throw new Error('Commit failed');
        for (const write of writes) f.records.set(write.id, write.value);
        return result;
      });
      f.tail = run.catch(() => {}); return run;
    },
  }),
}));
vi.mock('../server/middleware/ticketProtection', () => ({ ticketProtection: (_req: unknown, res: any, next: () => void) => {
  f.protections++; res.status(403).json({ success: false, error: 'App verification required.' });
} }));
import { customerDthLookup, rememberVerifiedCustomerLookup } from '../server/models/customerDthLookup';
import { dthLookupRouter } from '../server/routes/dthLookup';
import { customerLookupInput, lookupOperatorId } from '../src/lib/dthLookup';
const input = { operator: 'airtel_dth' as const, subscriberId: '3012012012' };

const budgetKey = (scope: string) => createHash('sha256').update(`dth-lookup:${scope}:${new Date().toISOString().slice(0, 10)}`).digest('hex');
it('leaves an existing user allowance unchanged when the application budget is exhausted', async () => {
  vi.stubEnv('DTH_CUSTOMER_LOOKUP_DAILY_LIMIT', '1');
  const day = new Date().toISOString().slice(0, 10);
  f.records.set(budgetKey('user:atomic-denied'), { count: 7, day });
  f.records.set(budgetKey('app'), { count: 1, day });
  await expect(customerDthLookup('atomic-denied', input)).rejects.toThrow('Daily lookup limit');
  expect(f.records.get(budgetKey('user:atomic-denied'))).toEqual({ count: 7, day });
  expect(f.records.get(budgetKey('app'))).toEqual({ count: 1, day });
  expect(f.contacts).toBe(0);
});

it('spends neither allowance when the transaction commit fails', async () => {
  const day = new Date().toISOString().slice(0, 10);
  f.records.set(budgetKey('user:atomic-write-failure'), { count: 3, day });
  f.records.set(budgetKey('app'), { count: 8, day }); f.commitFailure = true;
  await expect(customerDthLookup('atomic-write-failure', input)).rejects.toThrow('Commit failed');
  expect(f.records.get(budgetKey('user:atomic-write-failure'))).toEqual({ count: 3, day });
  expect(f.records.get(budgetKey('app'))).toEqual({ count: 8, day }); expect(f.contacts).toBe(0);
});

it('increments both budgets together and prevents concurrent users exceeding the application allowance', async () => {
  vi.stubEnv('DTH_CUSTOMER_LOOKUP_DAILY_LIMIT', '1');
  const results = await Promise.allSettled([
    customerDthLookup('atomic-concurrent-a', input), customerDthLookup('atomic-concurrent-b', input),
  ]);
  expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
  expect(f.records.get(budgetKey('app')).count).toBe(1); expect(f.contacts).toBe(1);
  const counts = ['a', 'b'].map(id => f.records.get(budgetKey(`user:atomic-concurrent-${id}`))?.count ?? 0);
  expect(counts.sort()).toEqual([0, 1]);
});

it.each([true, false])('keeps a newer admin verification when an older customer response finishes (success=%s)', async success => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-04T00:00:00Z'));
  let finish!: (value: any) => void;
  f.provider.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const uid = `verification-race-${success}`;
  const running = customerDthLookup(uid, input);
  await Promise.resolve();
  expect(f.provider).toHaveBeenCalledOnce();
  rememberVerifiedCustomerLookup(uid, input, { success: true, mode: 'live', outcome: 'found', charged: true,
    reference: 'new-verification', details: { name: 'New verification', balance: '200' } });
  vi.advanceTimersByTime(1000);
  finish({ success, mode: 'live', outcome: success ? 'found' : 'failed', charged: true,
    details: success ? { name: 'Obsolete result', balance: '10' } : null, errorCode: success ? undefined : 'account_not_found' });
  expect(await running).toMatchObject({ success: true, details: { name: 'New verification', balance: '200' } });
  expect(await customerDthLookup(uid, { ...input, detectOperator: true })).toMatchObject({ details: { name: 'New verification' } });
  expect(f.provider).toHaveBeenCalledOnce();
  // Once the newer verification expires, the older provider response must not
  // survive in the raw cache with a later TTL and become visible again.
  vi.advanceTimersByTime(299_001);
  expect((await customerDthLookup(uid, input)).details?.name).toBe('Test customer');
  expect(f.provider).toHaveBeenCalledTimes(2);
});

it('shares paid provider calls across normal and operator-detection modes', async () => {
  f.provider.mockImplementation(async (_request: any, _provider: any, budget: any) => {
    await budget();
    return { success: false, mode: 'live', outcome: 'failed', charged: true, errorCode: 'account_not_found', details: null };
  });
  const [normal, detection] = await Promise.all([
    customerDthLookup('shared-mode-user', input),
    customerDthLookup('shared-mode-user', { ...input, detectOperator: true }),
  ]);
  expect(f.provider).toHaveBeenCalledTimes(5);
  expect(f.provider.mock.calls.filter(call => call[0].operator === input.operator)).toHaveLength(1);
  expect(normal).not.toHaveProperty('operatorMatches');
  expect(detection.operatorMatches).toEqual([]); expect(detection.operatorCheckComplete).toBe(true);
});
it('checks every other brand after failure and offers a verified operator without extra calls after switching', async () => {
  f.provider.mockImplementation(async (request: any, _provider: any, budget: any) => {
    await budget?.();
    return request.operator === 'airtel_dth' ? { success: true, mode: 'live', outcome: 'found', charged: true, reference: 'PRIVATE', details: { customer_id: request.subscriberId, name: 'Verified customer', balance: '100', registered_mobile: 'PRIVATE' } } : { success: false, mode: 'live', outcome: 'failed', charged: true, errorCode: 'account_not_found', details: null };
  });
  const result = await customerDthLookup('detect-operator', { ...input, operator: 'sun_direct', detectOperator: true });
  expect(result.success).toBe(false);
  expect(result.operatorMatches).toEqual([{ operator: 'airtel_dth', name: 'Airtel DTH' }]);
  expect(result.operatorCheckComplete).toBe(true);
  expect(f.provider).toHaveBeenCalledTimes(5);
  expect(new Set(f.provider.mock.calls.map(call => call[0].operator)).size).toBe(5);
  expect(JSON.stringify(result)).not.toContain('PRIVATE');
  const switched = await customerDthLookup('detect-operator', { ...input, detectOperator: true });
  expect(switched).toMatchObject({ success: true, cached: true, details: { name: 'Verified customer' } });
  expect(f.provider).toHaveBeenCalledTimes(5);
});
it('does not search other brands without explicit consent or while the initial check is pending', async () => {
  f.provider.mockResolvedValue({ success: false, mode: 'live', outcome: 'pending', charged: true, details: null });
  await customerDthLookup('no-search-pending', { ...input, detectOperator: true });
  expect(f.provider).toHaveBeenCalledOnce();
  f.provider.mockClear(); f.provider.mockResolvedValue({ success: false, mode: 'live', outcome: 'failed', errorCode: 'account_not_found', details: null });
  await customerDthLookup('no-search-consent', input); expect(f.provider).toHaveBeenCalledOnce();
});
it('reports ambiguous matches and does not claim detection succeeded for a different returned ID', async () => {
  f.provider.mockImplementation(async (request: any) => request.operator === 'sun_direct' ? { success: false, mode: 'live', outcome: 'failed', errorCode: 'account_not_found', details: null } : { success: true, mode: 'live', outcome: 'found', details: { customer_id: request.operator === 'dish_tv' ? '1111111111' : request.subscriberId, name: 'Customer' } });
  const result = await customerDthLookup('ambiguous-detection', { ...input, operator: 'sun_direct', detectOperator: true });
  expect(result.operatorMatches?.map(match => match.operator)).toEqual(['airtel_dth', 'tata_play', 'videocon_d2h']);
  expect(result.operatorCheckComplete).toBe(false);
});
it('replaces a stale customer failure with a fresh admin result for the exact account and operator only', async () => {
  f.provider.mockResolvedValue({ success: false, mode: 'live', outcome: 'failed', errorCode: 'provider_unavailable', details: null });
  expect((await customerDthLookup('admin-sync', input)).success).toBe(false);
  rememberVerifiedCustomerLookup('admin-sync', input, { success: true, mode: 'live', outcome: 'found', charged: true, reference: 'PRIVATE', details: { name: 'Verified customer', registered_mobile: 'PRIVATE', address: 'PRIVATE', balance: '100' } });
  const fresh = await customerDthLookup('admin-sync', input);
  expect(fresh).toMatchObject({ success: true, cached: true, details: { name: 'Verified customer', balance: '100' } });
  expect(JSON.stringify(fresh)).not.toContain('PRIVATE');
  expect((await customerDthLookup('another-admin-sync', input)).success).toBe(false);
  expect((await customerDthLookup('admin-sync', { ...input, operator: 'tata_play' })).success).toBe(false);
});
beforeEach(() => {
  f.tail = Promise.resolve(); f.commitFailure = false;
  f.records.clear(); f.protections = 0; f.contacts = 0; f.auth = true; f.provider.mockReset();
  f.provider.mockImplementation(async (_input: unknown, _provider: unknown, beforeAttempt?: () => Promise<void>) => {
    await beforeAttempt?.();
    f.contacts++;
    return { success: true, outcome: 'found', mode: 'live', charged: true, reference: 'private-reference', details: { name: 'Test customer', balance: '0', plan: 'Pack', address: 'Private home address', registered_mobile: '9876543210' } };
  });
});
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });
it('caches repeat lookups and excludes private contact fields and provider billing', async () => {
  const first = await customerDthLookup('cache-user', input);
  const second = await customerDthLookup('cache-user', input);
  expect(first.details).toEqual({ name: 'Test customer', balance: '0', plan: 'Pack' });
  expect(second.cached).toBe(true); expect(f.provider).toHaveBeenCalledOnce();
  expect(JSON.stringify(first)).not.toContain('private-reference');
  expect(JSON.stringify(first)).not.toContain('registered_mobile');
});
it('deduplicates concurrent calls, but isolates users and operator IDs', async () => {
  await Promise.all([customerDthLookup('parallel', input), customerDthLookup('parallel', input)]);
  expect(f.contacts).toBe(1);
  await customerDthLookup('another-user', input);
  await customerDthLookup('parallel', { ...input, operator: 'tata_play' });
  expect(f.provider).toHaveBeenCalledTimes(3);
});
it('shares provider failures and allows a fresh attempt afterward', async () => {
  f.provider.mockRejectedValueOnce(new Error('Provider unavailable'));
  const results = await Promise.allSettled([
    customerDthLookup('retry-user', input), customerDthLookup('retry-user', input),
  ]);
  expect(results.map(result => result.status)).toEqual(['rejected', 'rejected']);
  expect(f.provider).toHaveBeenCalledOnce();
  expect((await customerDthLookup('retry-user', input)).success).toBe(true);
  expect(f.provider).toHaveBeenCalledTimes(2);
});
it('expires the short cache instead of presenting stale balances indefinitely', async () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-15T10:00:00Z'));
  await customerDthLookup('expiry-user', input);
  vi.advanceTimersByTime(301_000);
  await customerDthLookup('expiry-user', input);
  expect(f.provider).toHaveBeenCalledTimes(2);
});
it('enforces the shared app budget before calling the provider', async () => {
  vi.stubEnv('DTH_CUSTOMER_LOOKUP_DAILY_LIMIT', '1');
  await customerDthLookup('budget-user-1', input);
  await expect(customerDthLookup('budget-user-2', input)).rejects.toThrow('Daily lookup limit');
  expect(f.contacts).toBe(1);
});
it('briefly caches uncertain or failed responses to reduce paid retries', async () => {
  f.provider.mockResolvedValue({ success: false, outcome: 'pending', charged: true, details: null });
  const first = await customerDthLookup('pending-user', input);
  expect(first.success).toBe(false); expect(first.error).toContain('wait');
  await customerDthLookup('pending-user', input);
  expect(f.provider).toHaveBeenCalledOnce();
});
it('requires consent and preserves separate Dish TV and D2H selections', () => {
  expect(customerLookupInput.safeParse({ ...input, consent: false }).success).toBe(false);
  expect(customerLookupInput.safeParse({ ...input, consent: true, mode: 'demo' }).success).toBe(false);
  expect(lookupOperatorId('dish_tv', '02589412356')).toBe('dish_tv');
  expect(lookupOperatorId('dish_tv', '894561234')).toBe('dish_tv');
  expect(lookupOperatorId('d2h', '894561234')).toBe('videocon_d2h');
  expect(lookupOperatorId('airtel_dth', input.subscriberId)).toBe('airtel_dth');
  expect(lookupOperatorId('unsupported', input.subscriberId)).toBeNull();
});
it.each([
  ['account_not_found', 'No account was found'],
  ['invalid_input', 'Check the selected operator'],
  ['provider_unavailable', 'does not mean your customer ID is incorrect'],
])('explains %s without exposing provider diagnostics', async (errorCode, message) => {
  f.provider.mockResolvedValue({ success: false, outcome: 'failed', charged: false, details: null, errorCode, error: 'Private provider diagnostics' });
  const result = await customerDthLookup(`failure-${errorCode}`, input);
  expect(result.error).toContain(message);
  expect(JSON.stringify(result)).not.toContain('Private provider diagnostics');
});
async function route(method: string, path: string) {
  const app = express(); app.use(express.json()); app.use(dthLookupRouter);
  const server = app.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}${path}`, {
      method, headers: { 'Content-Type': 'application/json' }, ...(method === 'POST' && { body: JSON.stringify({ ...input, consent: true }) }),
    });
    return { status: res.status, body: await res.json() };
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
}
it('requires sign-in and app verification before any customer provider call', async () => {
  f.auth = false; expect((await route('POST', '/api/dth-lookup')).status).toBe(401);
  expect(f.protections).toBe(0);
  f.auth = true; expect((await route('POST', '/api/dth-lookup')).status).toBe(403);
  expect(f.protections).toBe(1); expect(f.provider).not.toHaveBeenCalled();
});
it('supports disabling customer access without exposing credentials', async () => {
  vi.stubEnv('DTH_CUSTOMER_LOOKUP_ENABLED', 'false');
  expect((await route('GET', '/api/dth-lookup/config')).body).toEqual({ enabled: false });
});
