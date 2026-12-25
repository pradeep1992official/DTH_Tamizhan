import express from 'express';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Server } from 'node:http';
import { technicianApplicationSchema, technicianReviewSchema } from '../src/lib/technicians';
import { pageMetadata } from '../src/lib/pageMetadata';

const f = vi.hoisted(() => ({ records: new Map<string, any>(), users: new Map<string, any>(), files: new Map<string, Buffer>(), tail: Promise.resolve(), sequence: 0, downloads: 0 }));
const ref = (path: string): any => ({ path, id: path.split('/').at(-1), get: async () => snapshot(path), set: async (data: any) => f.records.set(path, structuredClone(data)) });
function snapshot(path: string) { return { exists: f.records.has(path), data: () => structuredClone(f.records.get(path)) }; }
const db: any = { doc: ref, collection: (name: string) => ({ doc: (id?: string) => ref(`${name}/${id ?? ++f.sequence}`) }) };
db.runTransaction = (action: any) => {
  const operation = f.tail.then(async () => {
    const writes: (() => void)[] = []; let writing = false;
    const tx: any = { get: async (r: any) => { if (writing) throw new Error('Read after write'); return snapshot(r.path); }, set: (r: any, value: any, options?: any) => { writing = true; writes.push(() => f.records.set(r.path, options?.merge ? { ...f.records.get(r.path), ...structuredClone(value) } : structuredClone(value))); }, create: (r: any, value: any) => { writing = true; writes.push(() => { if (f.records.has(r.path)) throw new Error('Duplicate'); f.records.set(r.path, structuredClone(value)); }); } };
    tx.delete = (r: any) => { writing = true; writes.push(() => f.records.delete(r.path)); };
    const result = await action(tx); writes.forEach(write => write()); return result;
  }); f.tail = operation.then(() => {}, () => {}); return operation;
};
vi.mock('../server/middleware/auth', () => ({ getAdminFirestore: () => db,
  verifyAuthToken: async (req: any) => { const uid = req.headers.authorization?.replace('Bearer ', ''); return uid && f.users.has(uid) ? { uid } : null; },
  isCallerAdminAuthorized: async (req: any) => ({ authorized: ['Bearer owner', 'Bearer admin'].includes(req.headers.authorization), isSuperAdmin: req.headers.authorization === 'Bearer owner', email: 'owner@example.com' }),
}));
vi.mock('firebase-admin/auth', () => ({ getAuth: () => ({ getUser: async (uid: string) => { const account = f.users.get(uid); if (!account) throw new Error('No account'); return account; } }) }));
vi.mock('firebase-admin/storage', () => ({ getStorage: () => ({ bucket: () => ({ file: (path: string) => ({ save: async (bytes: Buffer) => f.files.set(path, Buffer.from(bytes)), download: async () => { f.downloads++; return [f.files.get(path) ?? Buffer.from('document')]; } }) }) }) }));
vi.mock('../server/middleware/rateLimiter', () => ({ adminLimiter: (_req: any, _res: any, next: any) => next(), orderCreateLimiter: (_req: any, _res: any, next: any) => next() }));
vi.mock('../server/technicianAssetDownload', () => ({ readTechnicianAsset: async (path: string) => { f.downloads++; return f.files.get(path) ?? Buffer.from('document'); } }));
vi.mock('../server/models/paymentPages', () => ({ parsePage: () => ({ limit: 25 }) }));
vi.mock('../server/queries', () => ({ queryRecords: async (collection: string, filters: any[], page: any) => [...f.records].filter(([path]) => path.startsWith(`${collection}/`)).map(([, row]) => row).filter(row => filters.every(filter => filter.op === 'in' ? filter.value.includes(row[filter.field]) : row[filter.field] === filter.value)).slice(0, page.limit) }));
vi.mock('../server/technicianPostal', async () => {
  const { serviceAreaIssue } = await import('../src/lib/technicianServiceAreas');
  class PostalValidationError extends Error { constructor(message: string, public status = 400) { super(message); } }
  const lookupTechnicianPin = async (pincode: string) => ({ pincode, district: pincode === '641004' ? 'Coimbatore' : pincode.startsWith('605') ? 'Viluppuram' : 'Chennai', state: 'Tamil Nadu', postOffices: ['Fixture post office'] });
  return { PostalValidationError, lookupTechnicianPin, validateTechnicianPins: async (pins: string[]) => { const areas = await Promise.all(pins.map(lookupTechnicianPin)); const issue = serviceAreaIssue(areas); if (issue) throw new PostalValidationError(issue); return areas; } };
});
import { techniciansRouter, validTechnicianAsset } from '../server/routes/technicians';
import { submitTechnicianApplication, reviewTechnicianApplication } from '../server/models/technicians';

let server: Server; let base: string;
beforeAll(async () => { const app = express(); app.use(express.json()); app.use(techniciansRouter); server = app.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve)); base = `http://127.0.0.1:${(server.address() as any).port}`; });
afterAll(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });
beforeEach(() => {
  f.records.clear(); f.users.clear(); f.files.clear(); f.tail = Promise.resolve(); f.sequence = 0; f.downloads = 0;
  for (const uid of ['applicant', 'other', 'admin', 'owner']) f.users.set(uid, { uid, phoneNumber: uid === 'applicant' ? '+919876543210' : '+919000000001' });
  f.records.set(`server_technician_assets/${'c'.repeat(64)}`, { uid: 'applicant', kind: 'profile' });
  f.records.set(`server_technician_assets/${'d'.repeat(64)}`, { uid: 'applicant', kind: 'toolkit' });
  f.records.set(`server_technician_assets/${'7'.repeat(64)}`, { uid: 'applicant', kind: 'identity-back' });
  f.records.set(`server_technician_assets/${'a'.repeat(64)}`, { uid: 'applicant', kind: 'identity-front', path: 'technician-private/applicant/test', mime: 'image/jpeg' });
});
const input = () => ({ name: 'Sample Technician', phone: '9876543210', city: 'Chennai', pincodes: ['600001', '600002', '600003'], experienceYears: 3, bio: 'Experienced in DTH installation and dish alignment.', skills: ['New installation'], idType: 'Driving licence', idName: 'Sample Technician', idNumber: 'TN-12345678', idFrontAssetId: 'a'.repeat(64), idBackAssetId: '7'.repeat(64), photoAssetId: 'c'.repeat(64), toolkitAssetId: 'd'.repeat(64), consent: true });
const approve = (revision = 1) => ({ action: 'approve', revision, verification: { phone: true, identity: true, profile: true }, note: 'Documents and service areas checked.' });
async function call(path: string, uid?: string, body?: any) {
  const response = await fetch(`${base}${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...(uid ? { Authorization: `Bearer ${uid}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, data: await response.json() };
}
it('saves signup as pending and only owner approval activates the technician', async () => {
  const submitted = await call('/api/technician/application', 'applicant', input());
  expect(submitted.status).toBe(200); expect(submitted.data.application.status).toBe('pending');
  expect(f.records.get('server_technicians/applicant').active).toBe(false);
  const reviewed = await call('/api/admin/technicians/applicant/review', 'owner', approve());
  expect(reviewed.status).toBe(200); expect(reviewed.data.application).toMatchObject({ status: 'approved', revision: 2 });
  expect(f.records.get('server_technicians/applicant')).toMatchObject({ active: true, pincodes: ['600001', '600002', '600003'] });
  expect(JSON.stringify(f.records.get('server_technicians/applicant'))).not.toMatch(/idNumber|idAssetId|TN-12345678/);
  expect((await call('/api/technician/application', 'applicant')).data.application.status).toBe('approved');
  expect([...f.records.keys()].filter(key => key.startsWith('server_technician_audit/'))).toHaveLength(2);
});
it('saves an unfinished application privately and removes the draft after submission', async () => {
  const path = '/api/technician/application/draft';
  const { consent, ...fields } = input();
  const draft = { revision: 0, step: 2, pinInput: '', fields: { ...fields, toolkitAssetId: '' } };
  expect((await call(path, undefined, draft)).status).toBe(401);
  expect((await call(path, 'other', draft)).status).toBe(400);
  expect((await call(path, 'applicant', { ...draft, status: 'approved' })).status).toBe(400);
  expect((await call(path, 'applicant', draft)).status).toBe(200);
  expect((await call(path, 'applicant')).data.draft).toEqual(draft);
  expect((await call(path, 'other')).data.draft).toBeNull();
  expect((await call('/api/technician/application', 'applicant')).data.application).toBeNull();
  expect((await call('/api/technician/application', 'applicant', { ...fields, consent })).status).toBe(200);
  expect((await call(path, 'applicant')).data.draft).toBeNull();
  expect((await call(path, 'applicant', draft)).status).toBe(409);
  await reviewTechnicianApplication('applicant', 'owner', approve());
  expect((await call(path, 'applicant', { ...draft, revision: 2 })).status).toBe(409);
});
it('lets an active technician replace only their own profile photo without changing approval', async () => {
  const path = '/api/technician/profile/photo';
  const photoAssetId = '9'.repeat(64);
  f.records.set(`server_technician_assets/${photoAssetId}`, { uid: 'applicant', kind: 'profile', mime: 'image/png' });
  await submitTechnicianApplication('applicant', input());
  expect((await call(path, 'applicant', { photoAssetId })).status).toBe(403);
  await reviewTechnicianApplication('applicant', 'owner', approve());
  f.records.set(`server_technician_assets/${'8'.repeat(64)}`, { uid: 'other', kind: 'profile', mime: 'image/png' });
  expect((await call(path, 'applicant', { photoAssetId: '8'.repeat(64) })).status).toBe(400);
  expect((await call(path, 'applicant', { photoAssetId: input().idFrontAssetId })).status).toBe(400);
  expect((await call(path, 'applicant', { photoAssetId, status: 'pending' })).status).toBe(400);
  expect((await call(path, 'applicant', { photoAssetId })).data).toEqual({ success: true, photoAssetId });
  expect((await call(path, 'applicant', { photoAssetId })).status).toBe(200);
  const { application } = (await call('/api/technician/application', 'applicant')).data;
  expect(application).toMatchObject({ photoAssetId, status: 'approved', verification: { phone: true, identity: true, profile: true }, revision: 3, pincodes: input().pincodes });
  expect(f.records.get('server_technicians/applicant')).toMatchObject({ active: true });
  expect([...f.records.values()].filter(record => record.action === 'profile_photo_updated')).toHaveLength(1);
});
it.each([undefined, 'applicant', 'other', 'admin'])('blocks non-owner approval and access to private admin details (%s)', async uid => {
  await submitTechnicianApplication('applicant', input());
  for (const path of ['/api/admin/technicians', '/api/admin/technicians/applicant']) expect((await call(path, uid)).status).toBe(uid ? 403 : 401);
  expect((await call('/api/admin/technicians/applicant/review', uid, approve())).status).toBe(uid ? 403 : 401);
  expect(f.records.get('server_technicians/applicant').active).toBe(false);
});
it('cannot self-approve through the application payload or bypass owner-only identity downloads', async () => {
  expect((await call('/api/technician/application', 'applicant', { ...input(), status: 'approved', verification: { phone: true, identity: true, profile: true } })).status).toBe(400);
  expect(f.records.has('server_technicians/applicant')).toBe(false);
  const id = 'a'.repeat(64);
  for (const uid of ['other', 'admin']) { const response = await fetch(`${base}/api/technician/assets/${id}`, { headers: { Authorization: `Bearer ${uid}` } }); expect(response.status).toBe(404); }
  expect(f.downloads).toBe(0);
  for (const uid of ['applicant', 'owner']) { const response = await fetch(`${base}/api/technician/assets/${id}`, { headers: { Authorization: `Bearer ${uid}` } }); expect(response.status).toBe(200); expect(response.headers.get('cache-control')).toBe('no-store'); expect(response.headers.get('content-disposition')).toContain('attachment'); }
});
it('isolates each applicant and excludes identity details from admin list rows', async () => {
  await submitTechnicianApplication('applicant', input());
  expect((await call('/api/technician/application', 'other')).data.application).toBeNull();
  const list = await call('/api/admin/technicians?status=pending', 'owner');
  expect(list.data.applications).toHaveLength(1); expect(JSON.stringify(list.data)).not.toMatch(/TN-12345678|idNumber|idAssetId/);
});
it('requires a verified Auth phone, not just an owner checkbox', async () => {
  f.users.get('applicant').phoneNumber = undefined; await submitTechnicianApplication('applicant', input());
  await expect(reviewTechnicianApplication('applicant', 'owner', approve())).rejects.toThrow('verify this phone');
  expect(f.records.get('server_technicians/applicant').active).toBe(false);
});
it('requires all verification checks and rejects stale approval after an applicant edit', async () => {
  await submitTechnicianApplication('applicant', input());
  await expect(reviewTechnicianApplication('applicant', 'owner', { ...approve(), verification: { phone: true, identity: false, profile: true } })).rejects.toThrow();
  await submitTechnicianApplication('applicant', { ...input(), city: 'Madurai' });
  await expect(reviewTechnicianApplication('applicant', 'owner', approve())).rejects.toThrow('changed');
  expect(f.records.get('server_technicians/applicant').active).toBe(false);
});
it('allows changes after rejection and disables approved profiles immediately on owner suspension', async () => {
  await submitTechnicianApplication('applicant', input());
  await reviewTechnicianApplication('applicant', 'owner', { ...approve(), action: 'reject', note: 'Upload a clearer ID copy.' });
  const resubmitted = await submitTechnicianApplication('applicant', input()); expect(resubmitted).toMatchObject({ status: 'pending', revision: 3, verification: { phone: false, identity: false, profile: false } });
  await reviewTechnicianApplication('applicant', 'owner', approve(3));
  await expect(submitTechnicianApplication('applicant', input())).rejects.toThrow('active');
  await reviewTechnicianApplication('applicant', 'owner', { ...approve(4), action: 'suspend', note: 'Service areas require a review.' });
  expect(f.records.get('server_technicians/applicant').active).toBe(false);
});
it('prevents two approved technician accounts from claiming the same verified phone', async () => {
  await submitTechnicianApplication('applicant', input()); await reviewTechnicianApplication('applicant', 'owner', approve());
  f.users.get('other').phoneNumber = '+919876543210';
  f.records.set(`server_technician_assets/${'8'.repeat(64)}`, { uid: 'other', kind: 'identity-back' });
  f.records.set(`server_technician_assets/${'b'.repeat(64)}`, { uid: 'other', kind: 'identity-front' });
  f.records.set(`server_technician_assets/${'e'.repeat(64)}`, { uid: 'other', kind: 'profile' });
  f.records.set(`server_technician_assets/${'f'.repeat(64)}`, { uid: 'other', kind: 'toolkit' });
  await submitTechnicianApplication('other', { ...input(), idFrontAssetId: 'b'.repeat(64), idBackAssetId: '8'.repeat(64), photoAssetId: 'e'.repeat(64), toolkitAssetId: 'f'.repeat(64) });
  await expect(reviewTechnicianApplication('other', 'owner', approve())).rejects.toThrow('another technician');
  expect(f.records.get('server_technicians/other').active).toBe(false);
});
it.each([[], ['600001', '600002'], Array.from({ length: 11 }, (_, n) => String(600001 + n)), ['600001', '600001', '600002'], ['600001', '600002', '123']])('rejects invalid service-area selection %j', pincodes => {
  expect(technicianApplicationSchema.safeParse({ ...input(), pincodes }).success).toBe(false);
});
it('accepts three to ten unique PIN codes and restricts Aadhaar input to the last four digits', () => {
  expect(technicianApplicationSchema.safeParse(input()).success).toBe(true);
  expect(technicianApplicationSchema.safeParse({ ...input(), pincodes: Array.from({ length: 10 }, (_, n) => String(600001 + n)) }).success).toBe(true);
  expect(technicianApplicationSchema.safeParse({ ...input(), idType: 'Aadhaar (last 4 digits)', idNumber: '123456789012' }).success).toBe(false);
  expect(technicianApplicationSchema.safeParse({ ...input(), idType: 'Aadhaar (last 4 digits)', idNumber: '1234' }).success).toBe(true);
  expect(technicianReviewSchema.safeParse({ ...approve(), action: 'reject', note: '' }).success).toBe(false);
});
it('allows signup without the removed biography and services fields', () => {
  const { bio, skills, ...details } = input();
  expect(technicianApplicationSchema.parse(details)).toMatchObject({ bio: '', skills: [] });
});
it.each(['photoAssetId', 'toolkitAssetId'])('requires %s on signup and when approving older applications', async field => {
  expect(technicianApplicationSchema.safeParse({ ...input(), [field]: undefined }).success).toBe(false);
  expect((await call('/api/technician/application', 'applicant', { ...input(), [field]: undefined })).status).toBe(400);
  await submitTechnicianApplication('applicant', input());
  delete f.records.get('server_technician_applications/applicant')[field];
  await expect(reviewTechnicianApplication('applicant', 'owner', approve())).rejects.toThrow('upload a profile photo and toolkit photo');
  expect(f.records.get('server_technicians/applicant').active).toBe(false);
});
it('rejects a profile photo used as a toolkit reference and rejects toolkit PDFs', async () => {
  await expect(submitTechnicianApplication('applicant', { ...input(), toolkitAssetId: 'c'.repeat(64) })).rejects.toThrow('your own');
  expect(f.records.has('server_technicians/applicant')).toBe(false);
  expect(validTechnicianAsset(Buffer.from('%PDF-1.7'), 'application/pdf', 'toolkit')).toBe(false);
  expect(validTechnicianAsset(Buffer.from([255, 216, 255]), 'image/jpeg', 'toolkit')).toBe(true);
});
it.each(['idFrontAssetId', 'idBackAssetId'])('requires %s for submission and approval', async field => {
  expect((await call('/api/technician/application', 'applicant', { ...input(), [field]: undefined })).status).toBe(400);
  await submitTechnicianApplication('applicant', input());
  delete f.records.get('server_technician_applications/applicant')[field];
  await expect(reviewTechnicianApplication('applicant', 'owner', approve())).rejects.toThrow('front and back');
  expect(f.records.get('server_technicians/applicant').active).toBe(false);
});
it('does not accept a front upload as the back or swap the two references', async () => {
  await expect(submitTechnicianApplication('applicant', { ...input(), idBackAssetId: input().idFrontAssetId })).rejects.toThrow('your own');
  await expect(submitTechnicianApplication('applicant', { ...input(), idFrontAssetId: input().idBackAssetId, idBackAssetId: input().idFrontAssetId })).rejects.toThrow('your own');
  expect(f.records.has('server_technicians/applicant')).toBe(false);
});
it('rejects someone else’s proof and validates private upload bytes and limits', async () => {
  await expect(submitTechnicianApplication('other', input())).rejects.toThrow('your own');
  expect(validTechnicianAsset(Buffer.from('%PDF-1.7'), 'application/pdf', 'identity-front')).toBe(true);
  expect(validTechnicianAsset(Buffer.from('%PDF-1.7'), 'application/pdf', 'profile')).toBe(false);
  expect(validTechnicianAsset(Buffer.from('<script>'), 'image/jpeg', 'identity-front')).toBe(false);
  expect(validTechnicianAsset(Buffer.alloc(6 * 1024 * 1024), 'image/jpeg', 'identity-front')).toBe(false);
});
it('uploads proof privately, returns a reference rather than a public URL, and enforces daily upload limits', async () => {
  const upload = () => fetch(`${base}/api/technician/assets/identity-front?mime=application%2Fpdf`, { method: 'POST', headers: { Authorization: 'Bearer applicant', 'Content-Type': 'application/octet-stream' }, body: Buffer.from('%PDF-1.7') });
  const response = await upload(); expect(response.status).toBe(200); const data = await response.json();
  expect(data.assetId).toMatch(/^[a-f0-9]{64}$/); expect(data.url).toBeUndefined();
  expect(f.records.get(`server_technician_assets/${data.assetId}`)).toMatchObject({ uid: 'applicant', kind: 'identity-front', mime: 'application/pdf' });
  const quota = [...f.records.keys()].find(path => path.startsWith('server_technician_upload_limits/'))!;
  f.records.set(quota, { count: 20 }); expect((await upload()).status).toBe(429);
});
it('recognizes both technician pages and their admin route without indexing private signup content', () => {
  expect(pageMetadata('/technician/signup')).toMatchObject({ status: 200, noindex: true });
  expect(pageMetadata('/technician')).toMatchObject({ status: 200, noindex: true });
  expect(pageMetadata('/admin/technicians')).toMatchObject({ status: 200, noindex: true });
});

it('blocks distant service districts in direct submission and legacy approval', async () => {
  const bad = { ...input(), pincodes: ['641004', '605757', '605754'] };
  const result = await call('/api/technician/application', 'applicant', bad);
  expect(result.status).toBe(400);
  expect(result.data.error).toMatch(/outside Coimbatore/);
  expect(f.records.has('server_technician_applications/applicant')).toBe(false);
  await submitTechnicianApplication('applicant', input());
  f.records.get('server_technician_applications/applicant').pincodes = bad.pincodes;
  const review = await call('/api/admin/technicians/applicant/review', 'owner', approve());
  expect(review.status).toBe(400);
  expect(f.records.get('server_technicians/applicant').active).toBe(false);
});

function seedJobs() {
  for (const uid of ['applicant', 'other']) {
    f.records.set(`server_technician_applications/${uid}`, { status: 'approved', name: uid, phone: '9000000001', pincodes: ['600001'] });
    f.records.set(`server_technicians/${uid}`, { active: true, pincodes: ['600001'] });
  }
  f.records.set('tickets/job', { type: 'service_request', status: 'paid', payment: { amount: 50, status: 'paid', paidAt: new Date().toISOString() } });
  f.records.set('server_service_requests/job', { id: 'job', ticketId: 'job', ticketNo: 'SUP-0001', pinCode: '600001', status: 'requested', dispatchReady: true, queueRound: 1, acceptBy: new Date(Date.now() + 1200000).toISOString(), type: 'dth_service', issue: { category: 'no_signal', description: 'PRIVATE description with phone 9876543210' }, customer: { uid: 'customer', name: 'Private Name', phone: '9876543210' }, fullAddress: 'PRIVATE ADDRESS', createdAt: '2026-11-30T12:00:00.000Z', updatedAt: '2026-11-30T12:00:00.000Z' });
}
it('does not offer unpaid requests or requests past the acceptance deadline', async () => {
  seedJobs();
  f.records.get('tickets/job').payment.status = 'pending';
  expect((await call('/api/technician/jobs', 'applicant')).data.jobs).toEqual([]);
  expect((await call('/api/technician/jobs/job/accept', 'applicant', {})).status).toBe(409);
  f.records.get('tickets/job').payment.status = 'paid';
  f.records.get('server_service_requests/job').acceptBy = new Date(Date.now() - 1).toISOString();
  expect((await call('/api/technician/jobs', 'applicant')).data.jobs).toEqual([]);
  expect((await call('/api/technician/jobs/job/accept', 'applicant', {})).status).toBe(409);
});
it('shows privacy-safe job notifications only to the intended approved technician while the job is open', async () => {
  seedJobs();
  f.records.set('server_technician_job_notifications/notice', { id: 'notice', technicianUid: 'applicant', requestId: 'job', ticketNo: 'SRQ-0001', pinCode: '600001', issueType: 'no_signal', round: 1, createdAt: new Date().toISOString() });
  const result = await call('/api/technician/job-notifications', 'applicant');
  expect(result.status).toBe(200); expect(result.data.notifications).toHaveLength(1);
  expect(JSON.stringify(result.data)).not.toMatch(/PRIVATE|9876543210/);
  expect((await call('/api/technician/job-notifications', 'other')).data.notifications).toEqual([]);
  await call('/api/technician/jobs/job/accept', 'applicant', {});
  expect((await call('/api/technician/job-notifications', 'applicant')).data.notifications).toEqual([]);
});
it('keeps customer contact, address and free text out of the open job API', async () => {
  seedJobs();
  const pinCode = '605757';
  Object.assign(f.records.get('server_technician_applications/applicant'), { pincodes: [pinCode], serviceAreas: [{ pincode: pinCode, district: 'Viluppuram' }] });
  f.records.get('server_technicians/applicant').pincodes = [pinCode];
  Object.assign(f.records.get('server_service_requests/job'), { pinCode, brand: 'airtel_dth', subscriberId: '1122334455', preferredVisitDate: '2027-01-05', preferredVisitSlot: 'evening' });
  const result = await call('/api/technician/jobs', 'applicant');
  expect(result.status).toBe(200); expect(result.data.jobs).toHaveLength(1);
  expect(result.data.jobs[0]).toMatchObject({ pinCode, district: 'Viluppuram', issueType: 'no_signal', brandName: 'Airtel Digital TV', preferredVisitDate: '2027-01-05', preferredVisitSlot: 'evening' });
  expect(JSON.stringify(result.data)).not.toMatch(/PRIVATE|9876543210|1122334455|Private Name|customer/);
  f.records.get('server_technician_applications/applicant').pincodes = ['600002'];
  expect((await call('/api/technician/jobs', 'applicant')).data.jobs).toHaveLength(0);
});
it('allows exactly one technician to accept and unlocks details only for that technician', async () => {
  seedJobs();
  f.records.get('tickets/job').brand = 'airtel_dth';
  const results = await Promise.all(['applicant', 'other'].map(uid => call('/api/technician/jobs/job/accept', uid, {})));
  expect(results.map(result => result.status).sort()).toEqual([200, 409]);
  const rejected = results.find(result => result.status === 409)!;
  expect(rejected.data.error).toBe('Already taken. This request is no longer available.');
  expect(JSON.stringify(rejected.data)).not.toMatch(/PRIVATE|9876543210/);
  const winner = f.records.get('server_service_requests/job').acceptedBy;
  expect(f.records.get('server_service_requests/job').acceptedTechnician).toEqual({ uid: winner, name: winner, phone: '9000000001' });
  expect((await call('/api/technician/jobs?mode=mine', winner)).data.jobs[0]).toMatchObject({ brandName: 'Airtel Digital TV', customer: { phone: '9876543210' }, fullAddress: 'PRIVATE ADDRESS' });
  const loser = winner === 'applicant' ? 'other' : 'applicant';
  expect((await call('/api/technician/jobs?mode=mine', loser)).data.jobs).toEqual([]);
  expect((await call('/api/technician/jobs/job/accept', winner, {})).status).toBe(409);
  expect(f.records.get('server_service_requests/job').acceptedBy).toBe(winner);
  expect([...f.records.keys()].filter(path => path.startsWith('server_service_request_events/'))).toHaveLength(1);
});
it('blocks guests, pending or suspended technicians, uncovered PINs and cancelled requests', async () => {
  seedJobs();
  expect((await call('/api/technician/jobs')).status).toBe(401);
  f.records.get('server_technician_applications/applicant').status = 'pending';
  expect((await call('/api/technician/jobs', 'applicant')).status).toBe(403);
  expect((await call('/api/technician/jobs/job/accept', 'applicant', {})).status).toBe(403);
  f.records.get('server_technician_applications/applicant').status = 'approved';
  f.records.get('server_technicians/applicant').active = false;
  expect((await call('/api/technician/jobs', 'applicant')).status).toBe(403);
  f.records.get('server_technicians/applicant').active = true;
  f.records.get('server_service_requests/job').pinCode = '600002';
  expect((await call('/api/technician/jobs/job/accept', 'applicant', {})).status).toBe(403);
  f.records.get('server_service_requests/job').pinCode = '600001';
  f.records.get('tickets/job').cancelledAt = new Date().toISOString();
  expect((await call('/api/technician/jobs/job/accept', 'applicant', {})).status).toBe(409);
  expect((await call('/api/technician/jobs', 'applicant')).data.jobs).toEqual([]);
});

it('lets the assignee complete a job, records history and blocks other technicians or later cancellation', async () => {
  seedJobs(); await call('/api/technician/jobs/job/accept', 'applicant', {});
  expect((await call('/api/technician/jobs/job/status', 'other', { status: 'completed' })).status).toBe(403);
  const done = await call('/api/technician/jobs/job/status', 'applicant', { status: 'completed', note: 'Dish aligned and tested.' });
  expect(done.status).toBe(200); expect(done.data.job.status).toBe('completed');
  expect(done.data.job.customer).toBeUndefined();
  expect(f.records.get('server_service_requests/job')).toMatchObject({ status: 'completed', updatedBy: 'applicant', outcomeNote: 'Dish aligned and tested.', completedAt: expect.any(String) });
  expect((await call('/api/technician/jobs?mode=history', 'applicant')).data.jobs[0].status).toBe('completed');
  expect((await call('/api/technician/jobs?mode=completed', 'applicant')).data.jobs).toMatchObject([{ id: 'job', status: 'completed' }]);
  expect((await call('/api/technician/jobs?mode=completed', 'other')).data.jobs).toEqual([]);
  expect((await call('/api/technician/jobs?mode=mine', 'applicant')).data.jobs).toEqual([]);
  expect((await call('/api/technician/jobs/job/status', 'applicant', { status: 'completed' })).status).toBe(200);
  expect((await call('/api/technician/jobs/job/status', 'applicant', { status: 'cancelled', note: 'Changed my mind' })).status).toBe(409);
  expect([...f.records.values()].filter(row => row.event === 'completed')).toHaveLength(1);
  expect(f.records.get('tickets/job').status).toBe('resolved');
});
it('keeps travel and rescheduling with the assignee and returns the latest state in My Jobs', async () => {
  seedJobs();
  await call('/api/technician/jobs/job/accept', 'applicant', {});
  const url = '/api/technician/jobs/job/status';
  const scheduledVisitAt = new Date(Date.now() + 86_400_000).toISOString();
  expect((await call(url, 'other', { status: 'on_the_way' })).status).toBe(403);
  expect((await call(url, 'other', { status: 'rescheduled', scheduledVisitAt })).status).toBe(403);
  expect((await call(url, 'applicant', { status: 'rescheduled', scheduledVisitAt: '2020-01-01T12:00:00Z' })).status).toBe(400);
  const travel = await call(url, 'applicant', { status: 'on_the_way' });
  expect(travel.data.job).toMatchObject({ status: 'accepted', onTheWayAt: expect.any(String) });
  expect((await call(url, 'applicant', { status: 'on_the_way' })).data.job.onTheWayAt).toBe(travel.data.job.onTheWayAt);
  const newVisit = await call(url, 'applicant', { status: 'rescheduled', scheduledVisitAt });
  expect(newVisit.data.job).toMatchObject({ status: 'accepted', scheduledVisitAt });
  expect(newVisit.data.job.onTheWayAt).toBeUndefined();
  expect((await call(url, 'applicant', { status: 'rescheduled', scheduledVisitAt })).status).toBe(200);
  expect((await call('/api/technician/jobs?mode=mine', 'applicant')).data.jobs).toMatchObject([{ status: 'accepted', scheduledVisitAt }]);
  expect((await call('/api/technician/jobs?mode=open', 'other')).data.jobs).toEqual([]);
  expect(f.records.get('server_service_requests/job')).toMatchObject({ acceptedBy: 'applicant', status: 'accepted' });
  expect([...f.records.values()].filter(row => row.event === 'rescheduled')).toHaveLength(1);
});

it('accepts a predefined unsuccessful visit reason and requires details for Other', async () => {
  seedJobs();
  await call('/api/technician/jobs/job/accept', 'applicant', {});
  const url = '/api/technician/jobs/job/status';
  expect((await call(url, 'applicant', { status: 'cancelled', reason: 'unknown' })).status).toBe(400);
  expect((await call(url, 'applicant', { status: 'cancelled', reason: 'other' })).status).toBe(400);
  expect((await call(url, 'applicant', { status: 'cancelled', reason: 'customer_unavailable' })).status).toBe(200);
  expect(f.records.get('server_service_requests/job').lastCancellation.reason).toBe('Customer unavailable');
  expect([...f.records.values()].find(row => row.event === 'cancelled')).toMatchObject({ reasonCode: 'customer_unavailable' });
});

it('requires a cancellation reason and locks the final outcome against concurrent changes', async () => {
  seedJobs();
  expect((await call('/api/technician/jobs/job/status', 'applicant', { status: 'completed' })).status).toBe(403);
  await call('/api/technician/jobs/job/accept', 'applicant', {});
  expect((await call('/api/technician/jobs/job/status', 'applicant', { status: 'cancelled', note: '' })).status).toBe(400);
  expect((await call('/api/technician/jobs/job/status', 'applicant', { status: 'requested' })).status).toBe(400);
  expect((await call('/api/technician/jobs/job/status', 'applicant', { status: 'completed', uid: 'other' })).status).toBe(400);
  const results = await Promise.all([
    call('/api/technician/jobs/job/status', 'applicant', { status: 'cancelled', note: 'Customer cancelled the visit' }),
    call('/api/technician/jobs/job/status', 'applicant', { status: 'completed', note: 'Work finished' }),
  ]);
  expect(results.map(result => result.status).sort()).toEqual([200, 403]);
  const saved = f.records.get('server_service_requests/job');
  expect(saved.status).toBe('requested'); expect(saved.lastCancellation.at).toBeTruthy();
  expect(saved.lastCancellation.reason).toBe('Customer cancelled the visit');
  expect(saved.excludedTechnicianUids).toContain('applicant');
  expect(saved.acceptedBy).toBeUndefined();
  expect((await call('/api/technician/jobs?mode=history', 'applicant')).data.jobs[0].status).toBe('cancelled');
  expect((await call('/api/technician/jobs?mode=completed', 'applicant')).data.jobs).toEqual([]);
  expect((await call('/api/technician/jobs', 'other')).data.jobs).toHaveLength(1);
  expect((await call('/api/technician/jobs', 'applicant')).data.jobs).toEqual([]);
});

it('allows an audited admin fee-waived request to be accepted without a payment', async () => {
  seedJobs();
  f.records.set('tickets/job', { type: 'dth_service', status: 'open', payment: { required: false, amount: 0, status: 'not_required' } });
  const job = f.records.get('server_service_requests/job');
  job.raisedBy = { uid: 'owner', role: 'admin' }; job.feeWaiver = { by: 'owner', reason: 'Complimentary request', at: new Date().toISOString() };
  expect((await call('/api/technician/jobs', 'applicant')).data.jobs).toHaveLength(1);
  expect((await call('/api/technician/jobs/job/accept', 'applicant', {})).status).toBe(200);
  expect(f.records.get('tickets/job').payment).toEqual({ required: false, amount: 0, status: 'not_required' });
});

it('alerts admin immediately after two distinct technicians cancel, without reopening the queue again', async () => {
  seedJobs();
  await call('/api/technician/jobs/job/accept', 'applicant', {});
  const first = await call('/api/technician/jobs/job/status', 'applicant', { status: 'cancelled', note: 'Unable to repair this box' });
  expect(first.status).toBe(200); expect(first.data.job.status).toBe('requested');
  expect(f.records.get('server_service_requests/job').cancellationCount).toBe(1);
  await call('/api/technician/jobs/job/status', 'applicant', { status: 'cancelled', note: 'Unable to repair this box' });
  expect(f.records.get('server_service_requests/job').cancellationCount).toBe(1);
  expect((await call('/api/technician/jobs/job/accept', 'other', {})).status).toBe(200);
  const second = await call('/api/technician/jobs/job/status', 'other', { status: 'cancelled', note: 'Replacement part unavailable' });
  expect(second.status).toBe(200); expect(second.data.job.status).toBe('operator_pending');
  const saved = f.records.get('server_service_requests/job');
  expect(saved).toMatchObject({ status: 'operator_pending', dispatchReady: false, cancellationCount: 2, operatorAlertAt: expect.any(String) });
  expect(saved.cancellationHistory.map((entry: any) => entry.reason)).toEqual(['Unable to repair this box', 'Replacement part unavailable']);
  expect((await call('/api/technician/jobs', 'applicant')).data.jobs).toEqual([]);
  expect((await call('/api/technician/jobs', 'other')).data.jobs).toEqual([]);
  expect((await call('/api/technician/jobs/job/accept', 'applicant', {})).status).toBe(409);
  const alerts = () => [...f.records].filter(([path]) => path.startsWith('server_service_operator_alerts/'));
  expect(alerts()).toHaveLength(1); expect(alerts()[0][1].reason).toMatch(/Two technicians cancelled/);
  await call('/api/technician/jobs/job/status', 'other', { status: 'cancelled', note: 'Replacement part unavailable' });
  expect(alerts()).toHaveLength(1); expect(f.records.get('server_service_requests/job').cancellationCount).toBe(2);
});
