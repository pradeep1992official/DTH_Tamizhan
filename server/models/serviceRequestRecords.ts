import type { Transaction } from 'firebase-admin/firestore';
import { getAdminFirestore } from '../middleware/auth';
import { pinCodeSchema, savedPinCode, type Ticket } from '../../src/lib/tickets';
import { serviceRequestRecordSchema } from '../../src/lib/serviceRequestRecords';

export type RequestActor = { uid: string; role: 'customer' | 'admin' };
export function buildServiceRequestRecord(ticket: Ticket, actor: RequestActor = { uid: ticket.uid, role: 'customer' }) {
  // Free support tickets and an incomplete help recommendation are not dispatch requests.
  const pinCode = savedPinCode(ticket);
  if (ticket.type === 'support' || !pinCodeSchema.safeParse(pinCode).success) return null;
  return serviceRequestRecordSchema.parse({ id: ticket.id, ticketId: ticket.id, ticketNo: ticket.ticketNo, status: 'requested', pinCode,
    issue: { category: ticket.issueCategory, description: ticket.description },
    customer: { uid: ticket.uid, name: ticket.name, phone: ticket.phone }, type: ticket.type,
    brand: ticket.brand, subscriberId: ticket.subscriberId, fullAddress: ticket.fullAddress ?? '', raisedBy: actor,
    createdAt: ticket.createdAt, updatedAt: ticket.updatedAt });
}
// Read before any transaction writes. Existing records retain their original history.
export async function prepareServiceRequestRecord(tx: Transaction, ticket: Ticket, actor?: RequestActor) {
  const record = buildServiceRequestRecord(ticket, actor); if (!record) return () => {};
  const ref = getAdminFirestore().collection('server_service_requests').doc(ticket.id);
  const saved = await tx.get(ref);
  return () => { if (!saved.exists) tx.create(ref, record); };
}
