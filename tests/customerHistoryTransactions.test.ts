import { describe, expect, it } from 'vitest';
import type { HistoryOrder, HistoryPayment } from '../src/lib/customerHistoryTransactions';
import { combineCustomerHistoryTransactions } from '../src/lib/customerHistoryTransactions';

function order(overrides: Partial<HistoryOrder> = {}): HistoryOrder {
  return {
    orderId: 'order-1',
    paymentId: 'payment-1',
    operator: 'airtel_dth',
    operatorName: 'Airtel Digital TV',
    smartCardNumber: '3015222222',
    amount: 10,
    packName: 'Custom top-up',
    packValidity: '',
    paymentMethod: 'upi',
    paymentStatus: 'paid',
    rechargeStatus: 'completed',
    operatorRefId: '',
    createdAt: '2026-11-28T17:17:00.000Z',
    testMode: false,
    ...overrides,
  };
}

function payment(overrides: Partial<HistoryPayment> = {}): HistoryPayment {
  return {
    id: 'payment-1',
    orderId: 'order-1',
    operator: 'airtel_dth',
    smartCardNumber: '3015222222',
    packName: 'Custom top-up',
    amount: 10,
    currency: 'INR',
    status: 'paid',
    paymentMethod: 'upi',
    createdAt: '2026-11-28T17:17:00.000Z',
    testMode: false,
    ...overrides,
  };
}

describe('combineCustomerHistoryTransactions', () => {
  it('combines a payment and recharge order into one record and sorts newest first', () => {
    const transactions = combineCustomerHistoryTransactions(
      [order(), order({ orderId: 'order-older', paymentId: undefined, createdAt: '2026-11-27T17:17:00.000Z' })],
      [payment(), payment({ id: 'payment-newer', orderId: 'missing-order', createdAt: '2026-11-29T17:17:00.000Z' })],
    );

    expect(transactions.map(item => item.id)).toEqual(['payment:payment-newer', 'payment:payment-1', 'order:order-older']);
    expect(transactions[1]).toMatchObject({
      orderId: 'order-1',
      paymentId: 'payment-1',
      paymentStatus: 'paid',
      rechargeStatus: 'completed',
    });
    expect(transactions[0].order).toBeNull();
    expect(transactions[2].payment).toBeNull();
  });

  it('matches on payment ID when a payment refers to a different or missing order ID', () => {
    const transactions = combineCustomerHistoryTransactions(
      [order({ orderId: 'order-canonical' })],
      [payment({ orderId: 'legacy-order-id' })],
    );

    expect(transactions).toHaveLength(1);
    expect(transactions[0]).toMatchObject({ orderId: 'order-canonical', paymentId: 'payment-1' });
  });
});
