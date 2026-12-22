import { getAdminFirestore } from '../middleware/auth';
import { queryRecords } from '../queries';
import { documentKey } from '../persistence';
import { ticketSchema, type Ticket } from '../../src/lib/tickets';

const INACTIVITY_MS = 30 * 24 * 60 * 60_000;
const CLOSABLE = ['open', 'in_progress', 'placed_with_company', 'resolved'];

export async function closeInactiveTickets(now = Date.now(), renewLease: () => Promise<void> = async () => {}) {
  const cutoff = now - INACTIVITY_MS;
  const rows = await queryRecords<Ticket>('tickets', [
    { field: 'status', op: 'in', value: CLOSABLE },
    { field: 'updatedAt', op: 'lte', value: new Date(cutoff).toISOString() },
  ], { limit: 100 });
  const db = getAdminFirestore();
  let closed = 0;
  for (const row of rows) {
    await renewLease();
    const changed = await db.runTransaction(async tx => {
      const ref = db.collection('tickets').doc(row.id);
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) return false;
      const ticket = ticketSchema.parse(snapshot.data());
      if (!CLOSABLE.includes(ticket.status) || Date.parse(ticket.updatedAt) > cutoff) return false;
      // Include replies written before reply endpoints started updating updatedAt.
      const messages = await tx.get(ref.collection('messages').orderBy('createdAt', 'desc').limit(1));
      const latestReply = messages.docs[0]?.data().createdAt;
      if (latestReply && Date.parse(latestReply) > cutoff) {
        tx.update(ref, { updatedAt: latestReply });
        return false;
      }
      const lock = db.collection('server_ticket_locks').doc(documentKey(`${ticket.uid}:${ticket.brand}:${ticket.subscriberId}`));
      const held = await tx.get(lock);
      const jobRef = db.collection('server_service_requests').doc(ticket.id);
      const job = (await tx.get(jobRef)).data();
      const timestamp = new Date(now).toISOString();
      tx.update(ref, { status: 'closed', updatedAt: timestamp, statusHistory: [...ticket.statusHistory,
        { status: 'closed', timestamp, by: 'scheduler', event: 'auto_closed_30_days_inactive' }] });
      if (job?.status === 'operator_registered') tx.update(jobRef, { status: 'completed', completedAt: timestamp, updatedAt: timestamp, updatedBy: 'scheduler' });
      if (held.data()?.ticketId === ticket.id) tx.set(lock, { active: false, ticketId: ticket.id });
      tx.set(db.collection('server_ticket_events').doc(`${ticket.id}_closed`), {
        ticketId: ticket.id, event: 'closed', createdAt: timestamp, processed: false,
      });
      return true;
    });
    if (changed) closed++;
  }
  return closed;
}
