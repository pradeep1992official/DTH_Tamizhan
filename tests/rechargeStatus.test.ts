import { beforeEach, expect, it, vi } from 'vitest';
const fixture = vi.hoisted(() => ({ orders: [] as any[], payments: [] as any[], write: vi.fn(), rename: vi.fn() }));
vi.mock('node:fs', () => ({ default: { mkdirSync: vi.fn(), writeFileSync: fixture.write, renameSync: fixture.rename } }));
vi.mock('../server/models/store', () => ({ MEMORY_RECHARGE_ORDERS: fixture.orders, RECHARGE_ORDERS_FILE: 'fixture/orders.json', OPERATORS: [{ id: 'airtel_dth', name: 'Airtel Digital TV' }] }));
vi.mock('../server/models/paymentLedger', () => ({ readPaymentLedger: () => fixture.payments }));
import { getCustomerRechargeOrders, getRechargeOrders, updatePaidRechargeStatus } from '../server/models/paidRechargeOrders';
import { UpdateOrderStatusSchema } from '../server/middleware/validation';
beforeEach(() => {
  vi.clearAllMocks(); fixture.orders.length = 0;
  fixture.payments = [{ id: 'pay_1', orderId: 'order_1', status: 'paid', providerStatus: 'captured', amount: 100,
    currency: 'INR', operator: 'airtel_dth', smartCardNumber: '3015222222', packName: 'Tamil HD',
    paymentMethod: 'upi', createdAt: '2026-11-13T10:00:00Z', testMode: true }];
});
it('requires an operator confirmation reference for completion requests', () => {
  const request = { orderId: 'order_1', rechargeStatus: 'completed' };
  expect(UpdateOrderStatusSchema.safeParse(request).success).toBe(false);
  expect(UpdateOrderStatusSchema.safeParse({ ...request, operatorRefId: '   ' }).success).toBe(false);
  expect(UpdateOrderStatusSchema.parse({ ...request, operatorRefId: ' OP-123 ' }).operatorRefId).toBe('OP-123');
  expect(UpdateOrderStatusSchema.safeParse({ orderId: 'order_1', rechargeStatus: 'pending' }).success).toBe(true);
});
it('persists the operator confirmation reference with the completed order', async () => {
  expect(await updatePaidRechargeStatus('order_1', 'completed', undefined, 'OP-123')).toMatchObject({ operatorRefId: 'OP-123', rechargeStatus: 'completed' });
  expect(JSON.parse(fixture.write.mock.calls[0][1])[0].operatorRefId).toBe('OP-123');
});
it('persists test completion and removes it from the pending queue without losing the test marker', async () => {
  expect(await updatePaidRechargeStatus('order_1', 'completed')).toMatchObject({ rechargeStatus: 'completed', testMode: true });
  expect(fixture.rename).toHaveBeenCalled();
  expect((await getRechargeOrders()).filter(order => order.rechargeStatus === 'pending')).toHaveLength(0);
  expect(JSON.parse(fixture.write.mock.calls[0][1])[0]).toMatchObject({ rechargeStatus: 'completed', testMode: true });
  await updatePaidRechargeStatus('order_1', 'completed');
  expect(fixture.write).toHaveBeenCalledTimes(1);
});
it('refuses refunded payments without writing', async () => {
  fixture.payments[0].status = 'refunded'; fixture.payments[0].providerStatus = 'refunded';
  await expect(updatePaidRechargeStatus('order_1', 'completed')).rejects.toThrow();
  expect(fixture.write).not.toHaveBeenCalled();
});
it('leaves memory pending if disk persistence fails', async () => {
  fixture.write.mockImplementationOnce(() => { throw new Error('Disk unavailable'); });
  await expect(updatePaidRechargeStatus('order_1', 'completed')).rejects.toThrow('Disk unavailable');
  expect((await getRechargeOrders())[0].rechargeStatus).toBe('pending');
});
it('excludes seeded orders from customer, pending and history feeds while retaining Razorpay test orders', async () => {
  const actual = (await getRechargeOrders())[0];
  fixture.orders.push({ ...actual, orderId: 'ORD-TN-894102', paymentId: undefined, user_id: 'cust-101', testMode: undefined });
  const customers = (await getCustomerRechargeOrders());
  expect(customers).toHaveLength(1);
  expect(customers[0]).toMatchObject({ orderId: 'order_1', paymentId: 'pay_1', testMode: true });
  expect((await getRechargeOrders())).toHaveLength(1);
});

it('requires explicit manual verification before completing an unverified paid order', async () => {
  fixture.payments[0].manualVerificationRequired = true;
  expect((await getRechargeOrders())[0]).toMatchObject({ manualVerificationRequired: true, rechargeStatus: 'pending' });
  await expect(updatePaidRechargeStatus('order_1', 'completed', undefined, 'OP-123')).rejects.toThrow('Confirm the subscriber ID');
  expect(fixture.write).not.toHaveBeenCalled();
  expect(await updatePaidRechargeStatus('order_1', 'completed', undefined, 'OP-123', true)).toMatchObject({ manualVerificationRequired: true, manualVerificationConfirmedAt: expect.any(String), rechargeStatus: 'completed' });
});
