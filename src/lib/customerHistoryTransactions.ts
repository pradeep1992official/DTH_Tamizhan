import type { customerHistory } from '../../server/models/customerHistory';

type HistoryData = ReturnType<typeof customerHistory>;
export type HistoryOrder = Pick<HistoryData['orders'][number],
  'orderId' | 'paymentId' | 'operator' | 'operatorName' | 'smartCardNumber' | 'amount' | 'packName' | 'packValidity' |
  'paymentMethod' | 'paymentStatus' | 'rechargeStatus' | 'operatorRefId' | 'createdAt' | 'testMode'> &
  Partial<Pick<HistoryData['orders'][number], 'packId'>>;
export type HistoryPayment = Pick<HistoryData['payments'][number],
  'id' | 'orderId' | 'operator' | 'smartCardNumber' | 'packName' | 'amount' | 'currency' | 'status' |
  'paymentMethod' | 'createdAt' | 'testMode'>;

export interface HistoryTransaction {
  id: string;
  order: HistoryOrder | null;
  payment: HistoryPayment | null;
  operator: string;
  smartCardNumber: string;
  packName: string;
  amount: number;
  currency: string;
  paymentStatus: string;
  rechargeStatus?: string;
  paymentMethod: string;
  createdAt: string;
  testMode: boolean;
  paymentId: string;
  orderId: string;
  packValidity: string;
  operatorRefId: string;
}

function transaction(order: HistoryOrder | null, payment: HistoryPayment | null): HistoryTransaction {
  const id = payment ? `payment:${payment.id}` : order ? `order:${order.orderId}` : null;
  if (!id) throw new Error('A history transaction requires a payment or recharge order.');
  return {
    id,
    order,
    payment,
    operator: payment?.operator || order?.operator || 'unknown',
    smartCardNumber: payment?.smartCardNumber || order?.smartCardNumber || '',
    packName: order?.packName || payment?.packName || '',
    amount: payment?.amount ?? order?.amount ?? 0,
    currency: payment?.currency || 'INR',
    paymentStatus: payment?.status || order?.paymentStatus || 'unknown',
    rechargeStatus: order?.rechargeStatus,
    paymentMethod: payment?.paymentMethod || order?.paymentMethod || '',
    createdAt: payment?.createdAt || order?.createdAt || '',
    testMode: payment?.testMode ?? order?.testMode === true,
    paymentId: payment?.id || order?.paymentId || '',
    orderId: order?.orderId || payment?.orderId || '',
    packValidity: order?.packValidity || '',
    operatorRefId: order?.operatorRefId || '',
  };
}

export function combineCustomerHistoryTransactions(orders: HistoryOrder[], payments: HistoryPayment[]): HistoryTransaction[] {
  const ordersById = new Map(orders.map(order => [order.orderId, order]));
  const ordersByPaymentId = new Map(orders.flatMap(order => order.paymentId ? [[order.paymentId, order] as const] : []));
  const matchedOrderIds = new Set<string>();
  const transactions = payments.map(payment => {
    const order = ordersById.get(payment.orderId) || ordersByPaymentId.get(payment.id) || null;
    if (order) matchedOrderIds.add(order.orderId);
    return transaction(order, payment);
  });
  for (const order of orders) if (!matchedOrderIds.has(order.orderId)) transactions.push(transaction(order, null));
  return transactions.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}
