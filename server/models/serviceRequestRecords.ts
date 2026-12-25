import type { Transaction } from 'firebase-admin/firestore';
import { getAdminFirestore } from '../middleware/auth';
import { pinCodeSchema, savedPinCode, type Ticket } from '../../src/lib/tickets';
import { serviceRequestRecordSchema } from '../../src/lib/serviceRequestRecords';

export type RequestActor = { uid: string; role: 'customer' | 'admin'; waiveFee?: boolean; customerType?: 'walk_in' };
// Admin-only projection, including a lookup for jobs accepted before snapshots existed.
export async function acceptedTechnicianDetails(record: { status: string; acceptedBy?: string; acceptedTechnician?: { uid: string; name: string; phone: string } }) {
  if (record.status === 'requested' || !record.acceptedBy) return undefined;
  if (record.acceptedTechnician?.uid === record.acceptedBy && record.acceptedTechnician.name) return { uid: record.acceptedBy, name: record.acceptedTechnician.name, phone: record.acceptedTechnician.phone };
  const application = (await getAdminFirestore().collection('server_technician_applications').doc(record.acceptedBy).get()).data();
  return { uid: record.acceptedBy, name: String(application?.name || 'Technician profile unavailable'), phone: String(application?.phone || '') };
}
export function buildServiceRequestRecord(ticket: Ticket, actor: RequestActor = { uid: ticket.uid, role: 'customer' }) {
  // Free support tickets and an incomplete help recommendation are not dispatch requests.
  const pinCode = savedPinCode(ticket);
  if (ticket.type === 'support' || !pinCodeSchema.safeParse(pinCode).success) return null;
  return serviceRequestRecordSchema.parse({ id: ticket.id, ticketId: ticket.id, ticketNo: ticket.ticketNo, status: 'requested', pinCode,
    issue: { category: ticket.issueCategory, description: ticket.description },
    customer: { uid: ticket.uid, name: ticket.name, phone: ticket.phone, ...(ticket.customerType === 'walk_in' ? { type: 'walk_in' } : {}) }, type: ticket.type,
    brand: ticket.brand, subscriberId: ticket.subscriberId, fullAddress: ticket.fullAddress ?? '', raisedBy: { uid: actor.uid, role: actor.role },
    ...(ticket.preferredVisitDate ? { preferredVisitDate: ticket.preferredVisitDate } : {}),
    ...(ticket.preferredVisitSlot ? { preferredVisitSlot: ticket.preferredVisitSlot } : {}),
    ...(actor.role === 'admin' && actor.waiveFee ? { feeWaiver: { by: actor.uid, reason: 'Admin-raised complimentary service request', at: ticket.createdAt } } : {}),
    createdAt: ticket.createdAt, updatedAt: ticket.updatedAt });
}
// Read before any transaction writes. Existing records retain their original history.
export async function prepareServiceRequestRecord(tx: Transaction, ticket: Ticket, actor?: RequestActor) {
  const record = buildServiceRequestRecord(ticket, actor); if (!record) return () => {};
  const ref = getAdminFirestore().collection('server_service_requests').doc(ticket.id);
  const saved = await tx.get(ref);
  return () => { if (!saved.exists) tx.create(ref, record); };
}
