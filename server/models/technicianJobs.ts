import { getAdminFirestore } from '../middleware/auth';
import { queryRecords } from '../queries';
import { TechnicianError } from './technicians';
import type { ServiceRequestRecord } from '../../src/lib/serviceRequestRecords';
import type { Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { dispatchEligibleTicket, queueFields, queueDispatchEvent, queueOperatorAlert } from './serviceDispatch';
import { documentKey } from '../persistence';
import { serviceVisitFields, stripTicketHtml } from '../../src/lib/tickets';
import { canonicalDistrict, type TechnicianServiceArea } from '../../src/lib/technicianServiceAreas';
import { defaultServiceBrands } from '../../src/lib/serviceBrands';
import { readPublicServiceBrands } from './serviceBrands';
import { unsuccessfulVisitReasons, type UnsuccessfulVisitReason } from '../../src/lib/technicianJobReasons';

export async function technicianEligibility(uid: string, tx?: Transaction) {
  const db = getAdminFirestore(); const read = (path: string) => tx ? tx.get(db.doc(path)) : db.doc(path).get();
  const [registry, application] = await Promise.all([read(`server_technicians/${uid}`), read(`server_technician_applications/${uid}`)]);
  const active = registry.data(); const approved = application.data();
  if (active?.active !== true || approved?.status !== 'approved') throw new TechnicianError('Your technician profile must be approved and active to view jobs.', 403);
  const savedAreas = approved.serviceAreas ?? active.serviceAreas;
  const areas: TechnicianServiceArea[] = Array.isArray(savedAreas) ? savedAreas : [];
  return { pins: (approved.pincodes as string[]).filter(pin => active.pincodes?.includes(pin)), areas, name: String(approved.name ?? ''), phone: String(approved.phone ?? '') };
}
function available(ticket: any) { return ticket && !ticket.cancelledAt && (ticket.type !== 'service_request' || ticket.payment?.status === 'paid') && ['open', 'in_progress', 'paid', 'placed_with_company'].includes(ticket.status); }
export function technicianJobView(record: ServiceRequestRecord, uid: string) {
  const own = record.status === 'accepted' && record.acceptedBy === uid;
  return { id: record.id, ticketNo: record.ticketNo, pinCode: record.pinCode, issueType: record.issue.category, type: record.type, createdAt: record.createdAt, status: record.status, completedAt: record.completedAt, cancelledAt: record.cancelledAt,
    ...(own ? { acceptedAt: record.acceptedAt, onTheWayAt: record.onTheWayAt, scheduledVisitAt: record.scheduledVisitAt, customer: { name: record.customer.name, phone: record.customer.phone }, fullAddress: record.fullAddress, description: record.issue.description } : {}) };
}
export async function technicianJobs(uid: string, mode: 'open' | 'mine' | 'history' | 'completed', page: { limit: number; cursor?: { time: string; id: string } }) {
  const { pins, areas } = await technicianEligibility(uid);
  if (!pins.length && mode === 'open') return { jobs: [], nextCursor: null };
  if (mode === 'history' || mode === 'completed') {
    const outcomes = mode === 'completed' ? ['completed'] : ['completed', 'cancelled'];
    const events = await queryRecords<any>('server_service_request_events', [{ field: 'technicianUid', op: 'eq', value: uid }, { field: 'event', op: 'in', value: outcomes }], { ...page, limit: page.limit + 1 });
    const rows = events.slice(0, page.limit); const last = rows.at(-1);
    return { jobs: rows.map(event => ({ id: event.requestId, ticketNo: event.ticketNo, pinCode: event.pinCode, issueType: event.issueType, type: 'service_request', createdAt: event.createdAt, status: event.event, completedAt: event.event === 'completed' ? event.createdAt : undefined, cancelledAt: event.event === 'cancelled' ? event.createdAt : undefined })), nextCursor: events.length > page.limit && last ? Buffer.from(JSON.stringify({ time: last.createdAt, id: last.id })).toString('base64url') : null };
  }
  const filters = mode === 'mine' ? [{ field: 'status', op: 'eq' as const, value: 'accepted' }, { field: 'acceptedBy', op: 'eq' as const, value: uid }] : [{ field: 'status', op: 'eq' as const, value: 'requested' }, { field: 'dispatchReady', op: 'eq' as const, value: true }, { field: 'pinCode', op: 'in' as const, value: pins }];
  const rows = await queryRecords<ServiceRequestRecord>('server_service_requests', filters, { ...page, limit: page.limit + 1 });
  const selected = rows.slice(0, page.limit);
  const brands = selected.length ? await readPublicServiceBrands().catch(() => defaultServiceBrands) : [];
  const jobs = await Promise.all(selected.map(async record => {
    const ticket = (await getAdminFirestore().doc(`tickets/${record.ticketId}`).get()).data();
    if ((mode === 'open' && (!dispatchEligibleTicket(ticket, record) || !record.acceptBy || Date.parse(record.acceptBy) <= Date.now() || record.excludedTechnicianUids?.includes(uid) || !pins.includes(record.pinCode))) || (mode !== 'open' && record.acceptedBy !== uid)) return null;
    const brandId = ticket?.brand || record.brand;
    const brandName = brands.find(brand => brand.id === brandId)?.displayName
      ?? defaultServiceBrands.find(brand => brand.id === brandId)?.displayName;
    const job = { ...technicianJobView(record, uid), brandName };
    if (mode === 'open') {
      const district = canonicalDistrict(areas.find(area => area.pincode === record.pinCode)?.district ?? '');
      return {
        ...job,
        district: district || undefined,
        queuedAt: record.queuedAt,
        preferredVisitDate: serviceVisitFields.preferredVisitDate.safeParse(ticket?.preferredVisitDate ?? record.preferredVisitDate).data,
        preferredVisitSlot: serviceVisitFields.preferredVisitSlot.safeParse(ticket?.preferredVisitSlot ?? record.preferredVisitSlot).data,
      };
    }
    if (!available(ticket)) return { ...job, customer: undefined, fullAddress: undefined, description: undefined };
    return job;
  }));
  const last = selected.at(-1);
  return { jobs: jobs.filter(job => job !== null), nextCursor: rows.length > page.limit && last ? Buffer.from(JSON.stringify({ time: last.createdAt, id: last.id })).toString('base64url') : null };
}
const outcomeNote = z.string().max(500).transform(stripTicketHtml).default('');
export const technicianJobOutcomeSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('completed'), note: outcomeNote }).strict(),
  z.object({ status: z.literal('cancelled'), reason: z.enum(Object.keys(unsuccessfulVisitReasons) as UnsuccessfulVisitReason[]).optional(), note: outcomeNote }).strict(),
  z.object({ status: z.literal('on_the_way') }).strict(),
  z.object({ status: z.literal('rescheduled'), scheduledVisitAt: z.iso.datetime() }).strict(),
]).superRefine((value, context) => {
  if (value.status !== 'cancelled') return;
  if ((!value.reason || value.reason === 'other') && value.note.length < 5) {
    context.addIssue({ code: 'custom', path: ['note'], message: 'Give a cancellation reason of at least 5 characters.' });
  }
  if (value.reason && value.note.length > 450) {
    context.addIssue({ code: 'custom', path: ['note'], message: 'Keep the details to 450 characters or fewer.' });
  }
});
export async function updateTechnicianJob(uid: string, id: string, input: unknown) {
  const value = technicianJobOutcomeSchema.parse(input); const db = getAdminFirestore();
  return db.runTransaction(async tx => {
    await technicianEligibility(uid, tx);
    const ref = db.doc(`server_service_requests/${id}`); const record = (await tx.get(ref)).data() as ServiceRequestRecord | undefined;
    if (value.status === 'cancelled' && record && ['requested', 'operator_pending'].includes(record.status) && !record.acceptedBy && record.lastCancellation?.technicianUid === uid) return technicianJobView(record, uid);
    if (!record || record.acceptedBy !== uid) throw new TechnicianError('Only the assigned technician can update this job.', 403);
    if (record.status === value.status) return technicianJobView(record, uid);
    if (record.status !== 'accepted') throw new TechnicianError('This job has already been finalised. Refresh to see its status.');
    const ticket = (await tx.get(db.doc(`tickets/${record.ticketId}`))).data();
    if (value.status !== 'cancelled' && !available(ticket)) throw new TechnicianError('The customer request is no longer open. Contact the admin or cancel the job.');
    const at = new Date().toISOString();
    if (value.status === 'on_the_way' || value.status === 'rescheduled') {
      const updated = { ...record, updatedAt: at, updatedBy: uid };
      if (value.status === 'on_the_way') {
        if (record.onTheWayAt) return technicianJobView(record, uid);
        updated.onTheWayAt = at;
      } else {
        if (record.scheduledVisitAt === value.scheduledVisitAt) return technicianJobView(record, uid);
        if (Date.parse(value.scheduledVisitAt) <= Date.parse(at)) throw new TechnicianError('Choose a future visit date and time.', 400);
        updated.scheduledVisitAt = value.scheduledVisitAt;
        delete updated.onTheWayAt;
      }
      tx.set(ref, updated);
      tx.create(db.collection('server_service_request_events').doc(), {
        requestId: id, technicianUid: uid, ticketNo: record.ticketNo, issueType: record.issue.category, event: value.status, createdAt: at,
        ...(value.status === 'rescheduled' ? { scheduledVisitAt: value.scheduledVisitAt } : {}),
      });
      return technicianJobView(updated, uid);
    }
    const lockRef = db.collection('server_ticket_locks').doc(documentKey(`${record.customer.uid}:${record.brand}:${record.subscriberId}`));
    const held = value.status === 'completed' ? await tx.get(lockRef) : null;
    const reason = value.status === 'cancelled' ? value.reason : undefined;
    const note = reason ? [unsuccessfulVisitReasons[reason].en, value.note].filter(Boolean).join(' — ') : value.note;
    const updated: ServiceRequestRecord = { ...record, status: value.status, outcomeNote: note, updatedBy: uid, updatedAt: at, ...(value.status === 'completed' ? { completedAt: at } : { cancelledAt: at }) };
    if (value.status === 'cancelled' && dispatchEligibleTicket(ticket, record)) {
      const excluded = [...new Set([...(record.excludedTechnicianUids ?? []), uid])];
      updated.status = 'requested'; Object.assign(updated, queueFields(Date.parse(at), (record.queueRound ?? 1) + 1));
      updated.lastCancellation = { technicianUid: uid, name: record.acceptedTechnician?.name || uid, reason: note, at };
      updated.excludedTechnicianUids = excluded;
      updated.cancellationCount = excluded.length;
      const history = record.cancellationHistory ?? (record.lastCancellation ? [record.lastCancellation] : []);
      updated.cancellationHistory = [...history.filter(entry => entry.technicianUid !== uid), updated.lastCancellation];
      delete updated.acceptedBy; delete updated.acceptedAt; delete updated.acceptedTechnician; delete updated.cancelledAt;
      delete updated.onTheWayAt; delete updated.scheduledVisitAt;
      delete updated.outcomeNote; delete updated.completedAt;
      if (excluded.length >= 2) {
        updated.status = 'operator_pending'; updated.dispatchReady = false; updated.operatorAlertAt = at;
        updated.operatorAlertReason = 'Two technicians cancelled this request. Register the complaint with the DTH operator.';
        queueOperatorAlert(tx, updated, Date.parse(at));
      } else queueDispatchEvent(tx, updated, Date.parse(at));
    }
    tx.set(ref, updated);
    if (value.status === 'completed') {
      tx.set(db.doc(`tickets/${record.ticketId}`), { ...ticket, status: 'resolved', updatedAt: at, statusHistory: [...(ticket?.statusHistory ?? []), { status: 'resolved', timestamp: at, by: uid, event: 'technician_completed' }] });
      if (held?.data()?.ticketId === record.ticketId) tx.set(lockRef, { active: false, ticketId: record.ticketId });
    }
    const eventRef = db.collection('server_service_request_events').doc();
    tx.create(eventRef, { id: eventRef.id, requestId: id, ticketNo: record.ticketNo, pinCode: record.pinCode, issueType: record.issue.category, event: value.status, technicianUid: uid, note: value.note, createdAt: at, ...(reason ? { reasonCode: reason } : {}) });
    return technicianJobView(updated, uid);
  });
}
export async function acceptTechnicianJob(uid: string, id: string) {
  const db = getAdminFirestore();
  return db.runTransaction(async tx => {
    const { pins, name, phone } = await technicianEligibility(uid, tx);
    const ref = db.doc(`server_service_requests/${id}`); const record = (await tx.get(ref)).data() as ServiceRequestRecord | undefined;
    if (!record) throw new TechnicianError('This request is no longer available.', 404);
    if (record.status !== 'requested') throw new TechnicianError('Already taken. This request is no longer available.');
    const ticket = (await tx.get(db.doc(`tickets/${record.ticketId}`))).data();
    if (!dispatchEligibleTicket(ticket, record) || !record.dispatchReady) throw new TechnicianError('This request is not available for dispatch until payment is verified or an admin waives the fee.');
    if (!record.acceptBy || Date.parse(record.acceptBy) <= Date.now()) throw new TechnicianError('The acceptance window has ended. This request needs admin review.');
    if (record.excludedTechnicianUids?.includes(uid)) throw new TechnicianError('You cancelled this job. It is now available to other technicians.', 403);
    if (!pins.includes(record.pinCode)) throw new TechnicianError('This request is outside your approved service PIN codes.', 403);
    const at = new Date().toISOString(); const updated = { ...record, status: 'accepted' as const, acceptedBy: uid, acceptedTechnician: { uid, name, phone }, acceptedAt: at, updatedAt: at };
    tx.set(ref, updated);
    tx.create(db.collection('server_service_request_events').doc(), { requestId: id, event: 'accepted', technicianUid: uid, createdAt: at });
    return technicianJobView(updated, uid);
  });
}
