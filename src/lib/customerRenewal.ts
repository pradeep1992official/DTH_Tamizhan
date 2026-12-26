import type { CustomerRecord, RechargeOrder } from '../types';

const indiaDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function estimateCustomerRenewal(order: RechargeOrder): string | undefined {
  if (order.testMode || order.rechargeStatus !== 'completed' || order.paymentStatus !== 'paid') return;
  const completed = new Date(order.completedAt || order.updatedAt || '');
  if (!Number.isFinite(completed.getTime())) return;
  const validity = order.packValidity?.trim() || '';
  const months = /^(1|3|6|12)\s*(?:m|months?)$/i.exec(validity);
  const days = /^(30|90|180|360)\s*days?$/i.exec(validity);
  if (!months && !days) return;
  const date = new Date(`${indiaDate.format(completed)}T00:00:00Z`);
  // Our recharge duration estimates use 30 days per recorded month.
  date.setUTCDate(date.getUTCDate() + (days ? Number(days[1]) : 30 * Number(months?.[1])));
  return date.toISOString().slice(0, 10);
}

export function customerRenewalDate(customer: CustomerRecord) {
  return customer.nextRechargeDate || customer.expiryDate || '';
}

export function customerRenewalStatus(customer: CustomerRecord, now = new Date()) {
  const date = customerRenewalDate(customer);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || customer.testMode) return 'unknown';
  const today = indiaDate.format(now);
  if (date < today) return 'overdue';
  const cutoff = new Date(`${today}T00:00:00Z`);
  cutoff.setUTCDate(cutoff.getUTCDate() + 30);
  return date <= cutoff.toISOString().slice(0, 10) ? 'upcoming' : 'later';
}
