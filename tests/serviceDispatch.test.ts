import { beforeEach, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({ records: new Map<string, any>(), tail: Promise.resolve(), sequence: 0, send: vi.fn() }));
vi.mock('../server/emailDelivery', () => ({ emailDeliveryConfig: () => ({ enabled: true, configured: true, dailyLimit: 300 }), sendBrevoMessage: f.send }));
vi.mock('@google-cloud/firestore/pipelines', () => ({ field: (name: string) => ({ equal: (value: any) => ({ name, op: 'eq', value }), arrayContains: (value: any) => ({ name, op: 'contains', value }), greaterThan: (value: any) => ({ name, op: 'gt', value }), ascending: () => name }) }));
function ref(path: string): any { return { id: path.split('/').at(-1), path, get: async () => snapshot(path), set: async (data: any, options?: any) => write(path, data, options) }; }
function snapshot(path: string) { return { exists: f.records.has(path), data: () => structuredClone(f.records.get(path)) }; }
function write(path: string, data: any, options?: any) { f.records.set(path, options?.merge ? { ...f.records.get(path), ...structuredClone(data) } : structuredClone(data)); }
const db = {
  doc: ref, collection: (name: string) => ({ doc: (id = `event-${++f.sequence}`) => ref(`${name}/${id}`) }),
  runTransaction: (action: any) => {
    const result = f.tail.then(async () => {
      const writes: (() => void)[] = []; let writing = false;
      const tx = { get: async (r: any) => { if (writing) throw new Error('Read after write'); return snapshot(r.path); }, set: (r: any, data: any, options?: any) => { writing = true; writes.push(() => write(r.path, data, options)); }, create: (r: any, data: any) => { writing = true; writes.push(() => { if (f.records.has(r.path)) throw new Error('Duplicate'); write(r.path, data); }); } };
      const value = await action(tx); writes.forEach(fn => fn()); return value;
    }); f.tail = result.then(() => {}, () => {}); return result;
  },
  pipeline: () => { const filters: any[] = []; let limit = 0; let collection = ''; const query: any = { collection: (name: string) => { collection = name; return query; }, where: (value: any) => { filters.push(value); return query; }, sort: () => query, limit: (n: number) => { limit = n; return query; }, execute: async () => ({ results: [...f.records].filter(([path]) => path.startsWith(`${collection}/`)).map(([, row]) => row).filter(row => filters.every(filter => filter.op === 'eq' ? row[filter.name] === filter.value : filter.op === 'gt' ? row[filter.name] > filter.value : row[filter.name]?.includes(filter.value))).sort((a, b) => a.uid.localeCompare(b.uid)).slice(0, limit).map(row => ({ data: () => row })) }) }; return query; },
};
vi.mock('../server/middleware/auth', () => ({ getAdminFirestore: () => db }));
vi.mock('../server/queries', () => ({ queryRecords: async (collection: string, filters: any[], page: any) => [...f.records].filter(([path]) => path.startsWith(`${collection}/`)).map(([, row]) => row).filter(row => filters.every(filter => filter.op === 'eq' ? row[filter.field] === filter.value : filter.op === 'in' ? filter.value.includes(row[filter.field]) : row[filter.field] <= filter.value)).slice(0, page.limit) }));
import { dispatchEligibleTicket, expireUnacceptedJobs, fanOutServiceJobs, queueFields, sendOperatorAlerts, registerWaivedOperatorComplaint } from '../server/models/serviceDispatch';
import { updateAdminTicket } from '../server/models/ticketAdmin';
const paid = { type: 'service_request', status: 'paid', payment: { amount: 50, status: 'paid', paidAt: '2026-12-01T00:00:00.000Z' } };
const start = Date.parse('2026-12-01T00:00:00.000Z');
beforeEach(() => { f.records.clear(); f.sequence = 0; f.tail = Promise.resolve(); f.send.mockReset(); f.send.mockResolvedValue('message-id');
  f.records.set('tickets/job', structuredClone(paid));
  f.records.set('server_service_requests/job', { id: 'job', ticketId: 'job', ticketNo: 'SRQ-0001', pinCode: '600001', brand: 'tata_play', status: 'requested', issue: { category: 'no_signal', description: 'PRIVATE phone and address' }, ...queueFields(start) });
});
it('alerts once at exactly 20 minutes and leaves accepted, unpaid and cancelled tickets alone', async () => {
  expect(await expireUnacceptedJobs(start + 20 * 60000 - 1)).toBe(0);
  expect(await expireUnacceptedJobs(start + 20 * 60000)).toBe(1);
  expect(f.records.get('server_service_requests/job').status).toBe('operator_pending');
  expect(await expireUnacceptedJobs(start + 21 * 60000)).toBe(0);
  expect([...f.records.keys()].filter(key => key.startsWith('server_service_operator_alerts/'))).toHaveLength(1);
  f.records.get('server_service_requests/job').status = 'accepted';
  expect(await expireUnacceptedJobs(start + 22 * 60000)).toBe(0);
  f.records.get('server_service_requests/job').status = 'requested';
  f.records.get('tickets/job').cancelledAt = '2026-12-01T00:10:00.000Z';
  expect(await expireUnacceptedJobs(start + 22 * 60000)).toBe(0);
});
it('notifies only approved active technicians at the exact PIN without customer data, once per round', async () => {
  const record = f.records.get('server_service_requests/job');
  record.excludedTechnicianUids = ['cancelled-tech'];
  for (const [uid, active, status, pin] of [['eligible', true, 'approved', '600001'], ['pending', true, 'pending', '600001'], ['inactive', false, 'approved', '600001'], ['other-pin', true, 'approved', '600002'], ['cancelled-tech', true, 'approved', '600001']] as const) {
    f.records.set(`server_technicians/${uid}`, { uid, active, pincodes: [pin] }); f.records.set(`server_technician_applications/${uid}`, { status, pincodes: [pin] });
  }
  f.records.set('server_service_dispatch_events/round', { id: 'round', requestId: 'job', round: 1, cursor: '', status: 'pending' });
  expect(await fanOutServiceJobs(start + 1000)).toBe(1);
  const notices = [...f.records].filter(([path]) => path.startsWith('server_technician_job_notifications/'));
  expect(notices).toHaveLength(1); expect(notices[0][1].technicianUid).toBe('eligible'); expect(JSON.stringify(notices)).not.toContain('PRIVATE');
  expect(await fanOutServiceJobs(start + 2000)).toBe(0);
});
it('sends a durable operator alert once with the stable idempotency key', async () => {
  await expireUnacceptedJobs(start + 20 * 60000);
  expect(await sendOperatorAlerts()).toBe(1); expect(await sendOperatorAlerts()).toBe(0);
  expect(f.send).toHaveBeenCalledTimes(1); expect(f.send.mock.calls[0][0]).toBe('orders@dthtamizhan.in');
  expect(f.send.mock.calls[0][3]).toContain('register this complaint manually');
});
it('clears operator alerts after manual registration and retains the complaint reference', async () => {
  f.records.set('tickets/job', { ...paid, id: 'job', ticketNo: 'SRQ-0001', uid: 'customer', name: 'Customer', phone: '9876543210', state: 'Tamil Nadu', brand: 'tata_play', subscriberId: '1234567890', issueCategory: 'no_signal', description: 'No signal', statusHistory: [], companyRefNo: '', adminNotes: '', payment: { ...paid.payment, required: true, gatewayOrderId: 'order_1', paymentId: 'pay_1', refundId: null, refundedAt: null }, receipt: { number: null, path: null, generatedAt: null }, createdAt: new Date(start).toISOString(), updatedAt: new Date(start).toISOString() });
  await expireUnacceptedJobs(start + 20 * 60000);
  await updateAdminTicket('job', 'owner', { status: 'placed_with_company', companyRefNo: 'OPERATOR-123' }, start + 21 * 60000);
  expect(f.records.get('server_service_requests/job')).toMatchObject({ status: 'operator_registered', companyRefNo: 'OPERATOR-123', dispatchReady: false });
  expect(await sendOperatorAlerts()).toBe(0); expect(f.send).not.toHaveBeenCalled();
});
it('supports the same timeout and operator flow for an audited admin fee waiver', async () => {
  const record = f.records.get('server_service_requests/job');
  record.raisedBy = { uid: 'owner', role: 'admin' }; record.feeWaiver = { by: 'owner', reason: 'Complimentary request', at: new Date(start).toISOString() };
  f.records.set('tickets/job', { type: 'dth_service', status: 'open', payment: { required: false, amount: 0, status: 'not_required' } });
  expect(dispatchEligibleTicket(f.records.get('tickets/job'), record)).toBe(true);
  expect(dispatchEligibleTicket(f.records.get('tickets/job'), { ...record, raisedBy: { uid: 'customer', role: 'customer' } })).toBe(false);
  expect(await expireUnacceptedJobs(start + 20 * 60000)).toBe(1);
  await registerWaivedOperatorComplaint('job', 'owner', 'FREE-OP-1');
  expect(f.records.get('server_service_requests/job')).toMatchObject({ status: 'operator_registered', companyRefNo: 'FREE-OP-1' });
  expect(f.records.get('tickets/job').payment.amount).toBe(0);
});
