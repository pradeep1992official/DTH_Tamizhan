import { getAdminFirestore } from '../middleware/auth';
import { queryRecords } from '../queries';
import { TechnicianError } from './technicians';
import type { ServiceRequestRecord } from '../../src/lib/serviceRequestRecords';
import type { Transaction } from 'firebase-admin/firestore';

async function eligibility(uid: string, tx?: Transaction) {
  const db = getAdminFirestore(); const read = (path: string) => tx ? tx.get(db.doc(path)) : db.doc(path).get();
  const [registry, application] = await Promise.all([read(`server_technicians/${uid}`), read(`server_technician_applications/${uid}`)]);
  const active = registry.data(); const approved = application.data();
  if (active?.active !== true || approved?.status !== 'approved') throw new TechnicianError('Your technician profile must be approved and active to view jobs.', 403);
  return (approved.pincodes as string[]).filter(pin => active.pincodes?.includes(pin));
}
function available(ticket: any) { return ticket && !ticket.cancelledAt && ['open', 'in_progress', 'paid', 'placed_with_company'].includes(ticket.status); }
export function technicianJobView(record: ServiceRequestRecord, uid: string) {
  const own = record.status === 'accepted' && record.acceptedBy === uid;
  return { id: record.id, ticketNo: record.ticketNo, pinCode: record.pinCode, issueType: record.issue.category, type: record.type, createdAt: record.createdAt, status: record.status,
    ...(own ? { acceptedAt: record.acceptedAt, customer: { name: record.customer.name, phone: record.customer.phone }, fullAddress: record.fullAddress, description: record.issue.description } : {}) };
}
export async function technicianJobs(uid: string, mode: 'open' | 'mine', page: { limit: number; cursor?: { time: string; id: string } }) {
  const pins = await eligibility(uid);
  if (!pins.length) return { jobs: [], nextCursor: null };
  const filters = mode === 'mine' ? [{ field: 'status', op: 'eq' as const, value: 'accepted' }, { field: 'acceptedBy', op: 'eq' as const, value: uid }] : [{ field: 'status', op: 'eq' as const, value: 'requested' }, { field: 'pinCode', op: 'in' as const, value: pins }];
  const rows = await queryRecords<ServiceRequestRecord>('server_service_requests', filters, { ...page, limit: page.limit + 1 });
  const selected = rows.slice(0, page.limit);
  const jobs = await Promise.all(selected.map(async record => {
    const ticket = (await getAdminFirestore().doc(`tickets/${record.ticketId}`).get()).data();
    if (!available(ticket) || (mode === 'open' && !pins.includes(record.pinCode)) || (mode === 'mine' && record.acceptedBy !== uid)) return null;
    return technicianJobView(record, uid);
  }));
  const last = selected.at(-1);
  return { jobs: jobs.filter(job => job !== null), nextCursor: rows.length > page.limit && last ? Buffer.from(JSON.stringify({ time: last.createdAt, id: last.id })).toString('base64url') : null };
}
export async function acceptTechnicianJob(uid: string, id: string) {
  const db = getAdminFirestore();
  return db.runTransaction(async tx => {
    const pins = await eligibility(uid, tx);
    const ref = db.doc(`server_service_requests/${id}`); const record = (await tx.get(ref)).data() as ServiceRequestRecord | undefined;
    if (!record) throw new TechnicianError('This request is no longer available.', 404);
    const ticket = (await tx.get(db.doc(`tickets/${record.ticketId}`))).data();
    if (!available(ticket)) throw new TechnicianError('This request is no longer open.');
    if (record.status === 'accepted' && record.acceptedBy === uid) return technicianJobView(record, uid);
    if (record.status !== 'requested') throw new TechnicianError('Another technician has already accepted this request.');
    if (!pins.includes(record.pinCode)) throw new TechnicianError('This request is outside your approved service PIN codes.', 403);
    const at = new Date().toISOString(); const updated = { ...record, status: 'accepted' as const, acceptedBy: uid, acceptedAt: at, updatedAt: at };
    tx.set(ref, updated);
    tx.create(db.collection('server_service_request_events').doc(), { requestId: id, event: 'accepted', technicianUid: uid, createdAt: at });
    return technicianJobView(updated, uid);
  });
}
