import { ReadCache } from '../utils/readCache';
import { getRechargeOrders } from './paidRechargeOrders';

// Reporting only: preserve the legacy payment/fulfillment reconciliation exactly.
// No booking, payment verification or authorization path uses these snapshots.
const orders = new ReadCache<Awaited<ReturnType<typeof getRechargeOrders>>>(30_000, 1, 60_000);
export function clearReportReads() { orders.clear(); }
export function readReportOrders() { return orders.get('orders', getRechargeOrders); }
