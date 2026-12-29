import express from 'express';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import firebaseConfig from '../firebase-applet-config.json';
const f = vi.hoisted(() => ({ lookup: vi.fn(), verify: vi.fn(), create: vi.fn(), auth: vi.fn() }));
vi.mock('firebase-admin/app-check', () => ({ getAppCheck: () => ({ verifyToken: f.verify }) }));
vi.mock('../server/middleware/auth', () => ({ getSuperAdminEmail: () => 'root@example.com', verifyAuthToken: f.auth }));
vi.mock('../server/models/customerDthLookup', () => ({ sharedProviderLookup: f.lookup, LookupLimitError: class extends Error {} }));
vi.mock('../server/models/dthLookup', () => ({ dthLookupConfigured: () => true }));
vi.mock('../server/models/planModel', () => ({ planModel: { getAll: async () => [], getById: async () => null } }));
vi.mock('../server/models/sharedStore', () => ({ readOperators: async () => [{ id: 'tata_play', isEnabled: true }, { id: 'airtel_dth', isEnabled: true }] }));
vi.mock('../server/models/rewards', async () => ({ readRewardsSettings: async () => (await import('../src/lib/rewards')).defaultRewardsSettings }));
vi.mock('../server/models/rechargeRecovery', () => ({ rememberRechargeOrder: vi.fn(), reconcileRechargePayment: vi.fn() }));
vi.mock('../server/razorpay', () => ({ razorpayClient: () => ({ orders: { create: f.create } }), verifyPaymentSignature: vi.fn() }));
import { paymentsRouter } from '../server/routes/payments';
import { validRechargeVerificationProof, validManualRechargeVerificationProof } from '../server/models/rechargeVerification';
beforeEach(() => {
  vi.clearAllMocks(); vi.stubEnv('RECHARGE_ENABLED', 'true'); vi.stubEnv('PAYMENT_MODE', 'production'); vi.stubEnv('RAZORPAY_KEY_SECRET', 'fixture-secret');
  vi.stubEnv('DTH_CUSTOMER_LOOKUP_ENABLED', 'true');
  f.auth.mockResolvedValue(null);
  f.verify.mockResolvedValue({ appId: firebaseConfig.appId });
  f.lookup.mockResolvedValue({ mode: 'live', success: true, outcome: 'found', details: { customer_id: '3012345678', name: 'Private customer', balance: '100', last_recharge_date: '25/12/2026', next_recharge_date: '25/01/2027', registered_mobile: '9000000000', address: 'Private address' } });
});
afterEach(() => vi.unstubAllEnvs());
let testRequestNumber = 0;
async function check(path: string, body: object, appcheck = true, authenticated = false) {
  // Give each isolated fixture request its own documentation-only address.
  // The production IP rate limiter must not cause unrelated cases to fail.
  const app = express(); app.set('trust proxy', 1); app.use(express.json()); app.use(paymentsRouter);
  const server = app.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  try {
    const r = await fetch('http://127.0.0.1:' + (server.address() as {port: number}).port + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '192.0.2.' + (++testRequestNumber), ...(appcheck ? { 'X-Firebase-AppCheck': 'fixture-token' } : {}), ...(authenticated ? { Authorization: 'Bearer fixture-token' } : {}) }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
}
const input = { operator: 'airtel_dth', smartCardNumber: '3012345678', consent: true };
it('verifies a guest only for the selected operator, returns no account details', async () => {
  const result = await check('/api/recharge/check-subscriber', input);
  expect(result.status).toBe(200);
  expect(Object.keys(result.body).sort()).toEqual(['proof', 'success']);
  expect(validRechargeVerificationProof(result.body.proof, input.operator, input.smartCardNumber)).toBe(true);
  expect(f.lookup).toHaveBeenCalledOnce();
  expect(f.lookup.mock.calls[0][0]).toMatch(/^checkout-guest:/);
  expect(f.lookup.mock.calls[0][1]).toEqual({ operator: 'airtel_dth', subscriberId: input.smartCardNumber, mode: 'live', consent: true });
  expect(f.create).not.toHaveBeenCalled();
});
it('blocks the wrong operator; does not disclose details or try other operators', async () => {
  f.lookup.mockResolvedValue({ mode: 'live', success: false, outcome: 'failed', errorCode: 'account_not_found', details: null });
  expect(await check('/api/recharge/check-subscriber', { ...input, operator: 'tata_play' })).toEqual({ status: 422, body: { success: false, code: 'NOT_FOUND' } });
  expect(f.lookup).toHaveBeenCalledOnce();
  expect(f.create).not.toHaveBeenCalled();
});
it('allows an unavailable lookup only with a signed manual review proof and customer confirmation', async () => {
  f.lookup.mockResolvedValue({ mode: 'live', success: false, outcome: 'pending', details: null });
  const result = await check('/api/recharge/check-subscriber', input);
  expect(result.status).toBe(503);
  expect(result.body).toMatchObject({ success: false, code: 'MANUAL_REVIEW' });
  const proof = result.body.proof;
  expect(validManualRechargeVerificationProof(proof, input.operator, input.smartCardNumber)).toBe(true);
  expect(validRechargeVerificationProof(proof, input.operator, input.smartCardNumber)).toBe(false);
  const order = { operator: input.operator, smartCardNumber: input.smartCardNumber, packId: 'custom', customAmount: 100, verificationProof: proof };
  expect((await check('/api/create-order', order)).status).toBe(422);
  expect((await check('/api/create-order', { ...order, smartCardNumber: '3012345679', manualVerificationConfirmed: true })).status).toBe(422);
  f.create.mockImplementation(async ({ amount, currency }) => ({ id: 'order_fixture', amount, currency }));
  expect((await check('/api/create-order', { ...order, manualVerificationConfirmed: true })).status).toBe(200);
  expect(f.create).toHaveBeenCalledOnce();
  expect(f.create.mock.calls[0][0].notes.dth_manual_verification).toBe('required');
});
it('requires App Check and rejects a direct unverified payment request', async () => {
  expect((await check('/api/recharge/check-subscriber', input, false)).status).toBe(403);
  expect((await check('/api/create-order', { operator: input.operator, smartCardNumber: input.smartCardNumber, packId: 'custom', customAmount: 100 })).status).toBe(422);
  expect(f.lookup).not.toHaveBeenCalled(); expect(f.create).not.toHaveBeenCalled();
});

it('keeps the explicit guest check proof-only even if the request asks for details', async () => {
  const result = await check('/api/recharge/check-subscriber', { ...input, includeDetails: true });
  expect(result.status).toBe(200);
  expect(Object.keys(result.body).sort()).toEqual(['proof', 'success']);
  expect(JSON.stringify(result.body)).not.toContain('Private customer');
});
it('returns only customer-facing fields for an authenticated explicit Check; review remains proof-only', async () => {
  f.auth.mockResolvedValue({ uid: 'signed-in', email: 'fixture@example.test', emailVerified: true, signInProvider: 'google.com' });
  const checkResult = await check('/api/recharge/check-subscriber', { ...input, includeDetails: true }, true, true);
  expect(checkResult.status).toBe(200);
  expect(checkResult.body.details).toEqual({ name: 'Private customer', last_recharge_date: '25/12/2026', next_recharge_date: '25/01/2027', balance: '100' });
  expect(validRechargeVerificationProof(checkResult.body.proof, input.operator, input.smartCardNumber)).toBe(true);
  expect(f.lookup.mock.calls[0][0]).toBe('signed-in');
  const review = await check('/api/recharge/check-subscriber', input, true, true);
  expect(Object.keys(review.body).sort()).toEqual(['proof', 'success']);
  expect(f.create).not.toHaveBeenCalled();
});
it('does not disclose authenticated details on a mismatching response or an anonymous login', async () => {
  f.auth.mockResolvedValue({ uid: 'signed-in', signInProvider: 'anonymous', emailVerified: false });
  expect(Object.keys((await check('/api/recharge/check-subscriber', { ...input, includeDetails: true }, true, true)).body).sort()).toEqual(['proof', 'success']);
  f.auth.mockResolvedValue({ uid: 'signed-in', signInProvider: 'google.com', emailVerified: true });
  f.lookup.mockResolvedValue({ mode: 'live', success: true, outcome: 'found', details: { customer_id: '3012345679', name: 'Wrong customer' } });
  const mismatch = await check('/api/recharge/check-subscriber', { ...input, includeDetails: true }, true, true);
  expect(mismatch.body.code).toBe('MANUAL_REVIEW');
  expect(mismatch.body).not.toHaveProperty('details');
  expect(JSON.stringify(mismatch.body)).not.toContain('Wrong customer');
});
