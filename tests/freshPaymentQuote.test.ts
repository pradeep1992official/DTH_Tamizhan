import express from 'express';
vi.mock('../server/models/rewards', async () => { const { defaultRewardsSettings } = await import('../src/lib/rewards'); return { readRewardsSettings: async () => defaultRewardsSettings }; });
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({ enabled: true, guest: false, getById: vi.fn(), readOperators: vi.fn(), create: vi.fn() }));
vi.mock('../server/middleware/auth', () => ({ getSuperAdminEmail: () => 'root@example.com', verifyAuthToken: async () => f.guest ? null : ({ uid: 'owner', emailVerified: false }) }));
vi.mock('../server/models/planModel', () => ({ planModel: { getById: f.getById, getAll: () => { throw new Error('Must not scan the catalog at payment creation'); } } }));
vi.mock('../server/models/sharedStore', () => ({ readOperators: f.readOperators }));
vi.mock('../server/razorpay', () => ({ razorpayClient: () => ({ orders: { create: f.create } }), verifyPaymentSignature: vi.fn() }));
vi.mock('../server/models/paymentLedger', () => ({ recordProviderPayment: vi.fn() }));
vi.mock('../server/models/rechargeRecovery', () => ({ rememberRechargeOrder: vi.fn(), reconcileRechargePayment: vi.fn() }));
import { createRechargeVerificationProof } from '../server/models/rechargeVerification';
import { paymentsRouter } from '../server/routes/payments';
beforeEach(() => {
  vi.clearAllMocks(); vi.stubEnv('RECHARGE_ENABLED', 'true'); vi.stubEnv('RAZORPAY_KEY_SECRET', 'test-proof-secret'); f.enabled = true; f.guest = false;
  f.getById.mockResolvedValue({ id: 'hd', operator: 'airtel_dth', pack_type: 'HD', duration_months: 1, plan_name: 'HD', amount: 309, channel_list: [], is_recommended: false, channel_counts_unavailable: true });
  f.readOperators.mockImplementation(async () => [{ id: 'airtel_dth', isEnabled: f.enabled }, { id: 'sun_direct', isEnabled: true }]);
  f.create.mockImplementation(async ({ amount }: { amount: number }) => ({ id: 'order_fixture', amount, currency: 'INR' }));
});
afterEach(() => vi.unstubAllEnvs());
async function request(body: any, addProof = true) {
  if (addProof && body.operator && body.smartCardNumber) body = { ...body, verificationProof: createRechargeVerificationProof(body.operator, body.smartCardNumber) };
  const app = express(); app.use(express.json()); app.use(paymentsRouter);
  const server = app.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/api/create-order`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
}
it('uses a fresh selected-plan price and bypasses operator caches', async () => {
  const result = await request({ packId: 'hd', operator: 'airtel_dth', smartCardNumber: '3012345678' });
  expect(result.status).toBe(200); expect(result.body.amount).toBe(30900);
  expect(f.readOperators).toHaveBeenCalledWith(true); expect(f.getById).toHaveBeenCalledWith('hd');
});
it('creates a provider order for a guest with isolated ownership and contact details', async () => {
  f.guest = true;
  const result = await request({ packId: 'hd', operator: 'airtel_dth', smartCardNumber: '3012345678', customerName: 'Guest customer', customerPhone: '9876543210' });
  expect(result.status).toBe(200);
  expect(f.create.mock.calls[0][0].notes).toMatchObject({
    dth_customer_uid: expect.stringMatching(/^guest_[a-f0-9]{64}$/),
    dth_customer_name: 'Guest customer', dth_customer_phone: '9876543210',
  });
  expect(f.create.mock.calls[0][0].notes.dth_customer_email).toBeUndefined();
});
it('rejects a newly disabled operator without creating a provider order', async () => {
  f.enabled = false;
  expect((await request({ packId: 'hd', operator: 'airtel_dth', smartCardNumber: '3012345678' })).status).toBe(409);
  expect(f.create).not.toHaveBeenCalled();
});
it('rejects cross-operator packs and avoids catalog reads for direct top-ups', async () => {
  expect((await request({ packId: 'hd', operator: 'sun_direct', smartCardNumber: '41289456123' })).status).toBe(400);
  f.getById.mockClear();
  expect((await request({ packId: 'custom', customAmount: 279, operator: 'airtel_dth', smartCardNumber: '3012345678' })).body.amount).toBe(27900);
  expect(f.getById).not.toHaveBeenCalled();
});

it('rejects the legacy generic amount path before provider order creation', async () => {
  expect((await request({ amount: 100, currency: 'INR' })).status).toBe(400);
  expect(f.create).not.toHaveBeenCalled();
});

it('rejects missing or altered proof before creating a provider order', async () => {
  const body = { packId: 'hd', operator: 'airtel_dth', smartCardNumber: '3012345678' };
  expect((await request(body, false)).status).toBe(422);
  const proof = createRechargeVerificationProof('tata_play', body.smartCardNumber);
  expect((await request({ ...body, verificationProof: proof }, false)).status).toBe(422);
  expect(f.create).not.toHaveBeenCalled();
});
