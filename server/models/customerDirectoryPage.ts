import { and, or, field, countAll } from '@google-cloud/firestore/pipelines';
import { customersFromPaidRecharges } from '../../src/lib/rechargeCustomers';
import type { CustomerRecord } from '../../src/types';
import type { PaymentLedgerEntry } from './paymentLedger';
import { getAdminFirestore } from '../middleware/auth';
import { collections, usesFirestore } from '../persistence';
import { getRechargeOrders } from './paidRechargeOrders';
import { ordersForPayments, parsePage } from './paymentPages';
import { visibleCustomers } from './deletedCustomers';
import { applyAdminRenewals } from './adminCustomerRenewal';

export async function customerDirectoryPage(page: ReturnType<typeof parsePage>) {
  if (!usesFirestore()) {
    const all = (await visibleCustomers(customersFromPaidRecharges(await getRechargeOrders()))).sort((a, b) => (b.lastRechargeDate || '').localeCompare(a.lastRechargeDate || '') || b.id.localeCompare(a.id));
    const rows = all.filter(item => !page.cursor || (item.lastRechargeDate || '') < page.cursor.time || ((item.lastRechargeDate || '') === page.cursor.time && item.id < page.cursor.id)).slice(0, page.limit + 1);
    const customers = rows.slice(0, page.limit); const last = customers.at(-1);
    return { customers, nextCursor: rows.length > page.limit && last ? encode(last.lastRechargeDate || '', last.id) : null };
  }
  const db = getAdminFirestore();
  const names = ['id', 'orderId', 'customerUid', 'customerName', 'customerPhone', 'customerEmail', 'packName', 'packId', 'packValidity', 'paymentMethod', 'currency', 'amount', 'status', 'providerStatus', 'createdAt'];
  let query = db.pipeline().collection(collections.payments)
    .where(and(field('status').equal('paid'), field('providerStatus').equal('captured')))
    .sort(field('createdAt').descending(), field('id').descending())
    .aggregate({ groups: ['operator', 'smartCardNumber', 'testMode'], accumulators: [
      ...names.map(name => field(name).first().as(name)), field('amount').sum().as('totalSpent'), countAll().as('totalRechargesCount'),
    ] });
  if (page.cursor) query = query.where(or(field('createdAt').lessThan(page.cursor.time), and(field('createdAt').equal(page.cursor.time), field('id').lessThan(page.cursor.id))));
  const result = await query.sort(field('createdAt').descending(), field('id').descending()).limit(page.limit + 1).execute();
  const rows = result.results.map(row => row.data() as PaymentLedgerEntry & { totalSpent: number; totalRechargesCount: number });
  const payments = rows.slice(0, page.limit);
  const orders = await ordersForPayments(payments, false);
  const customers = customersFromPaidRecharges(orders);
  const counts = new Map<string, number>();
  const connectionDates = new Map<string, { date: string; source: 'estimated' | 'operator' }>();
  await Promise.all(customers.map(async customer => {
    if (customer.testMode || !customer.customerUid || customer.customerUid === 'legacy-unassigned') return;
    const snapshot = await db.collection('dth_connections').where('user_id', '==', customer.customerUid).get();
    snapshot.docs.forEach(doc => {
      const connection = doc.data() as { operator?: string; smartCardNumber?: string; nextRechargeDate?: string; expiryDate?: string };
      if (connection.operator === customer.operator && connection.smartCardNumber === customer.smartCardNumber) {
        const date = connection.nextRechargeDate || connection.expiryDate;
        if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) connectionDates.set(`${customer.operator}:${customer.smartCardNumber}:${customer.customerUid}`, { date, source: connection.nextRechargeDate ? 'operator' : 'estimated' });
      }
    });
  }));
  for (const customer of customers) {
    const payment = payments.find(payment => payment.operator === customer.operator && payment.smartCardNumber === customer.smartCardNumber && payment.testMode === customer.testMode)!;
    customer.totalSpent = payment.totalSpent; customer.totalRechargesCount = payment.totalRechargesCount;
    const lookup = connectionDates.get(`${customer.operator}:${customer.smartCardNumber}:${customer.customerUid}`);
    if (lookup && (lookup.source === 'operator' || !customer.nextRechargeDate)) {
      customer.nextRechargeDate = lookup.date;
      customer.nextRechargeDateSource = lookup.source;
    }
    const key = `${customer.customerUid}:${Boolean(customer.testMode)}`;
    if (!counts.has(key) && customer.customerUid && customer.customerUid !== 'legacy-unassigned') {
      const count = await db.pipeline().collection(collections.payments)
        .where(and(field('customerUid').equal(customer.customerUid), field('testMode').equal(Boolean(customer.testMode)), field('status').equal('paid'), field('providerStatus').equal('captured')))
        .distinct('operator', 'smartCardNumber').aggregate(countAll().as('boxes')).execute();
      counts.set(key, Number(count.results[0]?.data().boxes || 1));
    }
    customer.boxCount = counts.get(key) || 1;
  }
  await applyAdminRenewals(customers);
  const last = payments.at(-1);
  return { customers: await visibleCustomers(customers), nextCursor: rows.length > page.limit && last ? encode(last.createdAt, last.id) : null };
}
function encode(time: string, id: string) { return Buffer.from(JSON.stringify({ time, id })).toString('base64url'); }
