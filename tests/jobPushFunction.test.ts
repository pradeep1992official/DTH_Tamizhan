import { beforeEach, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
const { deliverJobPush, eligibleJob } = createRequire(import.meta.url)('../functions/jobPush.js');
const now = Date.now();
const job = { ticketId: 'ticket', status: 'requested', dispatchReady: true, queueRound: 1, pinCode: '600001', acceptBy: new Date(now + 1200000).toISOString(), customer: { name: 'Private', phone: '9999999999' }, fullAddress: 'Private address' };
const ticket = { type: 'service_request', status: 'paid', payment: { amount: 50, status: 'paid', paidAt: new Date(now).toISOString() } };
const registry = { active: true, pincodes: ['600001'] }; const application = { status: 'approved', pincodes: ['600001'] };
const notice = { requestId: 'request', technicianUid: 'tech', round: 1, issueType: 'no_signal' };
const records = new Map<string, any>();
function merge(a: any, b: any): any { const out = { ...a }; for (const [key, value] of Object.entries(b)) out[key] = value && typeof value === 'object' && !Array.isArray(value) ? merge(a?.[key], value) : value; return out; }
function ref(path: string): any { return { id: path.split('/').at(-1), path, get: async () => ({ data: () => structuredClone(records.get(path)) }), set: async (data: any, options: any) => records.set(path, options?.merge ? merge(records.get(path), data) : data) }; }
const db = { doc: ref, runTransaction: async (callback: any) => callback({ get: (r: any) => r.get(), set: (r: any, data: any, options: any) => r.set(data, options), delete: (r: any) => records.delete(r.path) }) };
const messaging = { send: vi.fn() }; const notification = ref('server_technician_job_notifications/notice');
beforeEach(() => { records.clear(); messaging.send.mockReset(); messaging.send.mockResolvedValue('message');
  for (const [path, data] of Object.entries({ 'server_service_requests/request': job, 'tickets/ticket': ticket, 'server_technicians/tech': registry, 'server_technician_applications/tech': application, 'server_technician_job_notifications/notice': notice, 'server_technician_push/tech': { devices: { device: { token: 'token', updatedAt: now } } }, 'server_push_token_owners/device': { uid: 'tech' } })) records.set(path, structuredClone(data));
});
it('sends an eligible request once with no customer information and a bounded TTL', async () => {
  await deliverJobPush(db, messaging, notification); await deliverJobPush(db, messaging, notification);
  expect(messaging.send).toHaveBeenCalledTimes(1); const message = messaging.send.mock.calls[0][0];
  expect(message.data).toMatchObject({ kind: 'technician_job', pinCode: '600001', issueType: 'no signal', notificationId: 'notice' });
  expect(JSON.stringify(message)).not.toMatch(/Private|9999999999|customer|fullAddress/);
  expect(Number(message.webpush.headers.TTL)).toBeLessThanOrEqual(1200); expect(message.notification).toBeUndefined();
});
it.each([{ status: 'accepted' }, { dispatchReady: false }, { queueRound: 2 }, { excludedTechnicianUids: ['tech'] }, { acceptBy: new Date(now - 1000).toISOString() }])('does not notify unavailable jobs: %j', async extra => {
  records.set('server_service_requests/request', { ...job, ...extra }); await deliverJobPush(db, messaging, notification); expect(messaging.send).not.toHaveBeenCalled();
});
it('rejects unapproved, disabled, mismatched PIN and unpaid requests', () => {
  expect(eligibleJob(job, ticket, registry, application, notice, now)).toBe(true);
  for (const [r, a, t] of [[{ ...registry, active: false }, application, ticket], [registry, { ...application, status: 'pending' }, ticket], [{ ...registry, pincodes: ['605001'] }, application, ticket], [registry, application, { ...ticket, payment: { status: 'pending' } }]]) expect(eligibleJob(job, t, r, a, notice, now)).toBe(false);
});
it('allows an audited admin fee waiver and rejects a forged waiver', () => {
  const waived = { ...job, feeWaiver: { by: 'admin' }, raisedBy: { uid: 'admin', role: 'admin' } };
  const unpaid = { type: 'dth_service', status: 'open', payment: { required: false, amount: 0, status: 'not_required' } };
  expect(eligibleJob(waived, unpaid, registry, application, notice, now)).toBe(true);
  expect(eligibleJob({ ...waived, raisedBy: { uid: 'other', role: 'admin' } }, unpaid, registry, application, notice, now)).toBe(false);
});
it('skips tokens moved to another account or stale devices', async () => {
  records.set('server_push_token_owners/device', { uid: 'other' }); await deliverJobPush(db, messaging, notification); expect(messaging.send).not.toHaveBeenCalled();
});
it('cleans up invalid tokens and retries transient delivery failures', async () => {
  messaging.send.mockRejectedValueOnce({ code: 'messaging/registration-token-not-registered' }); await deliverJobPush(db, messaging, notification);
  expect(records.get('server_technician_push/tech').devices).toEqual({}); expect(records.has('server_push_token_owners/device')).toBe(false);
});
it('retries transient failures and skips devices already sent on an earlier attempt', async () => {
  messaging.send.mockRejectedValueOnce({ code: 'messaging/server-unavailable' });
  await expect(deliverJobPush(db, messaging, notification)).rejects.toMatchObject({ code: 'messaging/server-unavailable' });
  expect(records.get(notification.path).push.status).toBe('pending');
  await deliverJobPush(db, messaging, notification); expect(records.get(notification.path).push.status).toBe('sent');
});
