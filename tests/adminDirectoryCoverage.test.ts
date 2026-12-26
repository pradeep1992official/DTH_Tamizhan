import { expect, it, vi } from 'vitest';
import { adminDirectoryCoverage } from '../server/models/adminDirectoryCoverage';
import type { PaymentLedgerEntry } from '../server/models/paymentLedger';
import type { RechargeOrder } from '../src/types';

vi.mock('../server/persistence', () => ({ usesFirestore: () => true }));
vi.mock('../server/models/deletedCustomers', () => ({
  visibleCustomers: async (boxes: { id: string }[]) => boxes.filter(box => !box.id.endsWith('00000000002')),
}));

function order(id: string, user: string, subscriber: string) {
  return { orderId: id, paymentId: 'pay_' + id, user_id: user, operator: 'airtel_dth',
    smartCardNumber: subscriber, paymentStatus: 'paid' } as RechargeOrder;
}

it('counts missing capture, directory removal and shared subscriber rows independently', async () => {
  const orders = [
    order('one', 'alpha', '00000000001'), order('two', 'beta', '00000000001'),
    order('removed', 'gamma', '00000000002'), order('legacy', 'delta', '00000000003'),
  ];
  const payments = orders.slice(0, 3).map(row => ({
    id: row.paymentId, orderId: row.orderId, currency: 'INR', status: 'paid', providerStatus: 'captured', testMode: false,
  } as PaymentLedgerEntry));
  expect(await adminDirectoryCoverage(orders, payments)).toEqual({
    visibleSubscriberRows: 1, accountsWithoutEligibleCapture: 1, accountsWithOnlyRemovedRows: 1, sharedSubscriberRows: 1,
  });
});
