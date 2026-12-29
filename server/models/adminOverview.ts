import { pendingPaidRecharges } from '../../src/lib/pendingRechargeOrders';
import { customerRenewalStatus } from '../../src/lib/customerRenewal';
import { countRecords, queryRecords } from '../queries';
import { isArchivedTestTicket, type Ticket } from '../../src/lib/tickets';
import { countConnectionQueue } from './newConnectionManagement';
import { operatorEscalationFilters, ticketQueueFilters } from './adminQueueFilters';
import { parsePage, paymentPage } from './paymentPages';
import { customerDirectoryPage } from './customerDirectoryPage';

async function scanPages<T>(read: (page: ReturnType<typeof parsePage>) => Promise<{ rows: T[]; nextCursor: string | null }>, consume: (rows: T[]) => void) {
  let cursor: string | undefined;
  const seen = new Set<string>();
  do {
    const result = await read(parsePage({ limit: 100, cursor }));
    consume(result.rows);
    cursor = result.nextCursor ?? undefined;
    if (cursor && seen.has(cursor)) throw new Error('Queue pagination did not advance.');
    if (cursor) seen.add(cursor);
  } while (cursor);
}

async function pendingCounts() {
  const counts = { live: 0, test: 0 };
  await scanPages(async page => {
    const result = await paymentPage(page, undefined, false);
    return { rows: result.orders, nextCursor: result.nextCursor };
  }, rows => {
    for (const order of pendingPaidRecharges(rows)) counts[order.testMode ? 'test' : 'live']++;
  });
  return counts;
}

async function renewalCount(now: Date) {
  let total = 0;
  await scanPages(async page => {
    const result = await customerDirectoryPage(page);
    return { rows: result.customers, nextCursor: result.nextCursor };
  }, rows => { total += rows.filter(customer => customerRenewalStatus(customer, now) === 'upcoming').length; });
  return total;
}

async function complaintCounts(queue: 'overdue' | 'refunding', now: number) {
  const filters = ticketQueueFilters({ type: 'service_request', queue }, now);
  const [total, live, test, archived] = await Promise.all([
    countRecords('tickets', filters),
    countRecords('tickets', [...filters, { field: 'payment.testMode', op: 'eq', value: false }]),
    countRecords('tickets', [...filters, { field: 'payment.testMode', op: 'eq', value: true }]),
    queryRecords<Ticket>('tickets', [...filters, { field: 'adminTestArchived', op: 'eq', value: true }]),
  ]);
  // Never suppress a verified live payment; the archive only removes explicitly
  // acknowledged legacy test records from operational unknown-mode counts.
  const archivedUnknown = archived.filter(ticket => isArchivedTestTicket(ticket) && ticket.payment.testMode === undefined).length;
  return { live, test, unknown: Math.max(0, total - live - test - archivedUnknown) };
}

export async function adminOverviewCounts(now = new Date()) {
  const queues = {
    pending: pendingCounts(),
    contact: countConnectionQueue({ status: 'received' }),
    scheduling: countConnectionQueue({ stage: 'scheduling' }),
    review: countConnectionQueue({ awaiting: 'true' }),
    bookingRefunds: countConnectionQueue({ status: 'refund_initiated' }),
    overdue: complaintCounts('overdue', now.getTime()),
    refunding: complaintCounts('refunding', now.getTime()),
    open: countRecords('tickets', ticketQueueFilters({ type: 'support', queue: 'open' }, now.getTime())),
    technician: countRecords('server_service_requests', operatorEscalationFilters),
    renewals: renewalCount(now),
    shopReview: countRecords('shop_orders', [{field:'status',op:'eq',value:'requested'}]),
    shopShip: countRecords('shop_orders', [{field:'status',op:'in',value:['confirmed','packed']}]),
    shopDelivery: countRecords('shop_orders', [{field:'status',op:'eq',value:'shipped'}]),
    shopStock: countRecords('shop_products', [{field:'active',op:'eq',value:true},{field:'stock',op:'eq',value:0}]),
  };
  const entries = Object.entries(queues);
  const results = await Promise.allSettled(entries.map(([, promise]) => promise));
  return Object.fromEntries(results.map((result, index) => {
    const key = entries[index][0];
    if (result.status === 'fulfilled') return [key, result.value];
    console.warn('[admin overview] Queue count unavailable:', key, result.reason?.code ?? result.reason?.name ?? 'unknown');
    return [key, null];
  }));
}
