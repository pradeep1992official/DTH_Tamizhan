import type { RechargeOrder } from '../../src/types';
import type { PaymentLedgerEntry } from './paymentLedger';
import { visibleCustomers } from './deletedCustomers';
import { usesFirestore } from '../persistence';

const boxKey = (order: RechargeOrder) => `${order.operator}_${order.smartCardNumber}`;
const capturedKey = (orderId: string, paymentId: string) => JSON.stringify([orderId, paymentId]);

export async function adminDirectoryCoverage(orders: RechargeOrder[], ledger: PaymentLedgerEntry[]) {
  const paid = orders.filter(order => !order.testMode && order.paymentStatus === 'paid' &&
    !order.orderId.startsWith('DEMO-') && !order.user_id.startsWith('demo-'));
  const captured = ledger.filter(payment => !payment.testMode && payment.status === 'paid' && payment.providerStatus === 'captured' && payment.currency === 'INR');
  const capturedOrders = new Set(captured.map(payment => capturedKey(payment.orderId, payment.id)));
  const requireCapture = usesFirestore();
  const eligible = paid.filter(order => !requireCapture || capturedOrders.has(capturedKey(order.orderId, order.paymentId || '')));
  const boxes = [...new Set(eligible.map(boxKey))].map(id => ({ id }));
  const visible = new Set<string>();
  for (let i = 0; i < boxes.length; i += 100) {
    for (const box of await visibleCustomers(boxes.slice(i, i + 100))) visible.add(box.id);
  }
  const accountIds = (rows: RechargeOrder[]) => new Set(rows.map(order => order.user_id).filter(id => id && id !== 'legacy-unassigned'));
  const eligibleAccounts = accountIds(eligible);
  const visibleAccounts = accountIds(eligible.filter(order => visible.has(boxKey(order))));
  const accountsByBox = new Map<string, Set<string>>();
  for (const order of eligible) {
    const id = boxKey(order);
    if (!visible.has(id) || !order.user_id || order.user_id === 'legacy-unassigned') continue;
    const owners = accountsByBox.get(id) || new Set<string>();
    owners.add(order.user_id);
    accountsByBox.set(id, owners);
  }
  return {
    visibleSubscriberRows: visible.size,
    accountsWithoutEligibleCapture: accountIds(paid).size - eligibleAccounts.size,
    accountsWithOnlyRemovedRows: eligibleAccounts.size - visibleAccounts.size,
    sharedSubscriberRows: [...accountsByBox.values()].filter(accounts => accounts.size > 1).length,
  };
}
