import { describe, expect, it } from 'vitest';
import { customersFromPaidRecharges, customersFromSuccessfulRecharges } from '../src/lib/rechargeCustomers';
import { customerRenewalStatus } from '../src/lib/customerRenewal';
import type { RechargeOrder } from '../src/types';
const order = (overrides: Partial<RechargeOrder> = {}): RechargeOrder => ({
  orderId: 'order-1', user_id: 'user-1', operator: 'sun_direct', operatorName: 'Sun Direct',
  smartCardNumber: '40000000001', amount: 300, packId: 'pack', packName: 'Tamil', packValidity: '30 Days',
  paymentMethod: 'upi', paymentStatus: 'paid', rechargeStatus: 'completed', operatorRefId: 'ref',
  createdAt: '2026-01-01', updatedAt: '2026-01-01', ...overrides,
});
describe('successful recharge customer directory', () => {
  it('estimates a 1-month renewal from the India completion date and filters overdue cases', () => {
    const [customer] = customersFromPaidRecharges([order({ packValidity: '1 Month', completedAt: '2026-01-01T19:00:00Z', updatedAt: '2026-01-04T19:00:00Z' })]);
    expect(customer).toMatchObject({ nextRechargeDate: '2026-02-01', nextRechargeDateSource: 'estimated' });
    expect(customerRenewalStatus(customer, new Date('2026-01-31T19:00:00Z'))).toBe('upcoming');
    expect(customerRenewalStatus(customer, new Date('2026-02-01T19:00:00Z'))).toBe('overdue');
    for (const patch of [{ testMode: true }, { rechargeStatus: 'pending' as const }, { packValidity: 'Not recorded' }]) {
      expect(customersFromPaidRecharges([order(patch)])[0].nextRechargeDate).toBeUndefined();
    }
  });
  it('counts distinct boxes per account without counting repeat recharges or other account/mode boxes', () => {
    const rows = customersFromPaidRecharges([
      order(), order({ orderId: 'repeat' }), order({ orderId: 'box-2', smartCardNumber: '40000000002' }),
      order({ orderId: 'other-account', user_id: 'other-user', smartCardNumber: '40000000003' }),
      order({ orderId: 'test-box', testMode: true }),
    ]);
    expect(rows.find(row => row.smartCardNumber === '40000000001' && !row.testMode)?.boxCount).toBe(2);
    expect(rows.find(row => row.customerUid === 'other-user')?.boxCount).toBe(1);
    expect(rows.find(row => row.testMode)?.boxCount).toBe(1);
  });
  it('includes paid customers before fulfillment with contact, connection and status details', () => {
    expect(customersFromPaidRecharges([order({ rechargeStatus: 'pending', customerName: 'Customer', registeredMobile: '9876543210' })])[0]).toMatchObject({ customerName: 'Customer', registeredMobile: '9876543210', smartCardNumber: '40000000001', activePackName: 'Tamil', latestRechargeStatus: 'pending' });
  });
  it('shows test customers separately without including them in successful live customer totals', () => {
    const orders = [order(), order({ orderId: 'test-order', testMode: true })];
    expect(customersFromPaidRecharges(orders)).toHaveLength(2);
    expect(customersFromSuccessfulRecharges(orders)).toHaveLength(1);
  });
  it('excludes paid but unfulfilled orders, failed payments and demo orders', () => {
    expect(customersFromSuccessfulRecharges([
      order({ rechargeStatus: 'pending' }), order({ rechargeStatus: 'processing' }),
      order({ rechargeStatus: 'failed' }), order({ paymentStatus: 'failed' }),
      order({ orderId: 'DEMO-ORDER-1' }), order({ user_id: 'demo-customer-1' }),
    ])).toEqual([]);
  });
  it('uses the latest successful pack, counts repeat recharges and keeps separate connections', () => {
    const rows = customersFromSuccessfulRecharges([
      order(), order({ orderId: 'order-2', updatedAt: '2026-02-01', packName: 'New pack' }),
      order({ orderId: 'order-3', smartCardNumber: '40000000002' }),
      order({ orderId: 'order-4', updatedAt: '2026-03-01', rechargeStatus: 'failed' }),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ activePackName: 'New pack', totalRechargesCount: 2, totalSpent: 600 });
    expect(rows[0].currentBalance).toBeUndefined();
    expect(rows[0].expiryDate).toBeUndefined();
    expect(rows[0].registeredCity).toBeUndefined();
  });
});
