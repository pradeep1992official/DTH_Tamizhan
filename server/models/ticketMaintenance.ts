import { closeInactiveTickets } from './ticketAutoClose';
import { getAdminFirestore } from '../middleware/auth';
import { acquireStorageLease } from '../persistence';
import { queryRecords } from '../queries';
import { processServiceDispatch } from './serviceDispatch';
import { processConnectionNotifications } from './newConnectionNotifications';
import { expireUnpaidServiceRequests } from './serviceSchedule';
import { ensureServiceReceipt } from './serviceReceipts';
import { processTicketNotifications } from './ticketNotifications';
import { processOverdueServiceRefunds } from './serviceRefunds';

// Shared by the external scheduler and optional in-process fallback.
export async function processTicketMaintenance(now = Date.now()) {
  const lease = await acquireStorageLease('ticket_maintenance');
  if (!lease) return { busy: true };
  let renewalFailure: unknown;
  let renewing: Promise<void> | undefined;
  const renew = () => {
    if (renewalFailure) return Promise.reject(renewalFailure);
    if (!renewing) renewing = lease.renew().catch(error => { renewalFailure = error; throw error; }).finally(() => { renewing = undefined; });
    return renewing;
  };
  // Refund/provider batches can outlast the lease. Keep ownership across those
  // awaits and propagate a lost lease before proceeding to the next stage.
  const heartbeat = setInterval(() => { void renew().catch(() => {}); }, 30_000);
  heartbeat.unref();
  try {
    const checkpoint = getAdminFirestore().collection('server_runtime').doc('ticket_maintenance_schedule');
    const schedule = (await checkpoint.get()).data();
    if (schedule?.nextRunAt > now) return { skipped: true };
    const dispatch = await processServiceDispatch();
    await renew();
    await processConnectionNotifications();
    await renew();
    if (schedule?.nextRecoveryAt > now) {
      await checkpoint.set({ nextRunAt: now + 55_000 }, { merge: true });
      return { dispatch, recoveryDeferred: true };
    }
    await renew();
    const expired = await expireUnpaidServiceRequests();
    const waiting = await queryRecords<{ id: string }>('tickets', [{ field: 'payment.status', op: 'eq', value: 'paid' }, { field: 'receipt.generatedAt', op: 'eq', value: null }], { limit: 50 });
    let receipts = 0;
    for (const ticket of waiting) {
      await renew();
      try { await ensureServiceReceipt(ticket.id); receipts++; } catch { /* Durable receipt retries on the next recovery pass. */ }
    }
    await renew();
    const refunds = await processOverdueServiceRefunds();
    await renew();
    const closed = await closeInactiveTickets(now, renew);
    await renew();
    const emails = await processTicketNotifications(renew);
    await renew();
    // Failed stages remain eligible for a retry; only success advances the clock.
    await checkpoint.set({ nextRunAt: now + 55_000, nextRecoveryAt: now + 5 * 60_000 }, { merge: true });
    return { dispatch, expired, receipts, refunds, closed, emails };
  } finally {
    clearInterval(heartbeat);
    try { await renewing; } finally { await lease.release(); }
  }
}
