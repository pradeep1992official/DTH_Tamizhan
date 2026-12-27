import type { CustomerRecord } from '../../src/types';
import { dthLookupInput, lookupOperatorId } from '../../src/lib/dthLookup';
import { getAdminFirestore } from '../middleware/auth';
import { acquireStorageLease, collections, documentKey, usesFirestore } from '../persistence';
import { queryRecords } from '../queries';
import { customerIdParts, visibleCustomers } from './deletedCustomers';
import type { PaymentLedgerEntry } from './paymentLedger';
import { ordersForPayments } from './paymentPages';
import { customersFromPaidRecharges } from '../../src/lib/rechargeCustomers';
import { dthLookupConfigured, lookupDth } from './dthLookup';

export interface AdminRenewalRecord {
  customerId: string;
  customerUid: string;
  date: string;
  checkedAt: string;
}
const key = (customerId: string) => documentKey(`admin-customer-renewal:${customerId}`);

// Accept unambiguous provider date formats; reject impossible calendar dates.
export function confirmedRenewalDate(value?: string): string | undefined {
  if (!value) return;
  const text = value.trim();
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|[T\s])/);
  const dmy = text.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);
  if (!iso && !dmy) return;
  const [year, month, day] = (iso ? iso.slice(1) : [dmy![3], dmy![2], dmy![1]]).map(Number);
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) return;
  return date.toISOString().slice(0, 10);
}

export function applyAdminRenewal(customer: CustomerRecord, record?: AdminRenewalRecord) {
  if (!record || customer.testMode || record.customerId !== customer.id ||
    record.customerUid !== (customer.customerUid || 'legacy-unassigned') ||
    confirmedRenewalDate(record.date) !== record.date || !Number.isFinite(Date.parse(record.checkedAt))) return;
  // A subsequent recharge can invalidate even a previously confirmed provider date.
  if (customer.lastRechargeDate && Date.parse(customer.lastRechargeDate) > Date.parse(record.checkedAt)) return;
  customer.nextRechargeDate = record.date;
  customer.nextRechargeDateSource = 'operator';
  customer.nextRechargeDateCheckedAt = record.checkedAt;
}

export async function applyAdminRenewals(customers: CustomerRecord[]) {
  if (!usesFirestore()) return;
  const live = [...new Map(customers.filter(customer => !customer.testMode).map(customer => [customer.id, customer])).values()];
  if (!live.length) return;
  const db = getAdminFirestore();
  const docs = await db.getAll(...live.map(customer => db.collection(collections.runtime).doc(key(customer.id))));
  const records = new Map(docs.filter(doc => doc.exists).map(doc => {
    const data = doc.data() as AdminRenewalRecord;
    return [data.customerId, data];
  }));
  customers.forEach(customer => applyAdminRenewal(customer, records.get(customer.id)));
}

export class ManualRenewalError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function refreshAdminCustomerRenewal(customerId: string) {
  const parts = customerIdParts(customerId);
  if (!parts || parts[3]) throw new ManualRenewalError(400, 'Select a live customer, not a test record.');
  if (!usesFirestore() || !dthLookupConfigured()) throw new ManualRenewalError(503, 'Live date lookup is unavailable.');
  const operator = lookupOperatorId(parts[1], parts[2]);
  const input = dthLookupInput.safeParse({ mode: 'live', operator, subscriberId: parts[2], consent: true });
  if (!input.success) throw new ManualRenewalError(400, 'This subscriber ID is not supported by the lookup provider.');
  const ledger = await queryRecords<PaymentLedgerEntry>(collections.payments, [
    { field: 'operator', op: 'eq', value: parts[1] },
    { field: 'smartCardNumber', op: 'eq', value: parts[2] },
    { field: 'testMode', op: 'eq', value: false },
    { field: 'status', op: 'eq', value: 'paid' },
    { field: 'providerStatus', op: 'eq', value: 'captured' },
  ]);
  const customer = (await visibleCustomers(customersFromPaidRecharges(await ordersForPayments(ledger, false))))
    .find(row => row.id === customerId && !row.testMode);
  if (!customer) throw new ManualRenewalError(404, 'Live customer not found.');
  const lease = await acquireStorageLease(documentKey(`admin-renewal-inflight:${customerId}`));
  if (!lease) throw new ManualRenewalError(409, 'A lookup is already in progress for this customer.');
  try {
    const checkedAt = new Date().toISOString();
    const result = await lookupDth(input.data);
    const date = result.success && result.mode === 'live' && result.outcome === 'found'
      ? confirmedRenewalDate(result.details?.next_recharge_date) : undefined;
    if (!date) {
      const reason = result.success ? 'The operator did not return a valid next recharge date.' :
        result.charged !== false || result.outcome === 'pending'
          ? 'Lookup did not return a date. Check provider request history before retrying.'
          : 'The operator could not confirm the recharge date.';
      throw new ManualRenewalError(422, `${reason} Existing date unchanged.`);
    }
    const record: AdminRenewalRecord = {
      customerId, customerUid: customer.customerUid || 'legacy-unassigned', date, checkedAt,
    };
    await getAdminFirestore().collection(collections.runtime).doc(key(customerId)).set(record);
    return { nextRechargeDate: date, nextRechargeDateSource: 'operator' as const, nextRechargeDateCheckedAt: checkedAt };
  } finally {
    // A release failure must not turn an already saved date into a reported failed refresh.
    await lease.release().catch(() => undefined);
  }
}
