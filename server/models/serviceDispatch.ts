import { field } from '@google-cloud/firestore/pipelines';
import type { Transaction } from 'firebase-admin/firestore';
import { getAdminFirestore } from '../middleware/auth';
import { queryRecords } from '../queries';
import { documentKey } from '../persistence';
import { buildServiceRequestRecord } from './serviceRequestRecords';
import type { Ticket } from '../../src/lib/tickets';
import type { ServiceRequestRecord } from '../../src/lib/serviceRequestRecords';
import { ORDER_ALERT_EMAIL } from '../orderAlertConfig';

export const ACCEPT_WINDOW_MS = 20 * 60_000;
export function paidDispatchTicket(ticket: any) {
  return ticket?.type === 'service_request' && ticket.payment?.amount === 50 && ticket.payment?.status === 'paid' && !!ticket.payment?.paidAt && !ticket.cancelledAt && ['paid', 'placed_with_company'].includes(ticket.status);
}
export function dispatchEligibleTicket(ticket: any, record?: Pick<ServiceRequestRecord, 'feeWaiver' | 'raisedBy'>) {
  if (paidDispatchTicket(ticket)) return true;
  return !!record?.feeWaiver?.by && record.raisedBy?.role === 'admin' && record.raisedBy.uid === record.feeWaiver.by && ticket?.type === 'dth_service' && ticket.payment?.required === false && ticket.payment?.amount === 0 && ticket.payment?.status === 'not_required' && !ticket.cancelledAt && ['open', 'in_progress'].includes(ticket.status);
}
export function queueFields(now: number, round = 1) { return { dispatchReady: true, queueRound: round, queuedAt: new Date(now).toISOString(), acceptBy: new Date(now + ACCEPT_WINDOW_MS).toISOString() }; }
export async function registerWaivedOperatorComplaint(id: string, adminUid: string, companyRefNo: string) {
  const db = getAdminFirestore();
  return db.runTransaction(async tx => {
    const ref = db.collection('server_service_requests').doc(id); const record = (await tx.get(ref)).data() as ServiceRequestRecord | undefined;
    if (!record?.feeWaiver) throw new Error('This action is only available for admin fee-waived requests.');
    if (record.status === 'operator_registered' && record.companyRefNo === companyRefNo) return;
    const ticketRef = db.collection('tickets').doc(record.ticketId); const ticket = (await tx.get(ticketRef)).data();
    if (!['requested', 'operator_pending'].includes(record.status) || !dispatchEligibleTicket(ticket, record)) throw new Error('This request cannot be registered with the operator now.');
    const at = new Date().toISOString();
    tx.set(ref, { ...record, status: 'operator_registered', dispatchReady: false, companyRefNo, operatorRegisteredAt: at, updatedAt: at, updatedBy: adminUid });
    tx.set(ticketRef, { ...ticket, status: 'in_progress', companyRefNo, updatedAt: at, statusHistory: [...(ticket?.statusHistory ?? []), { status: 'in_progress', timestamp: at, by: adminUid, event: 'operator_registered' }] });
    tx.create(db.collection('server_service_request_events').doc(), { requestId: id, event: 'operator_registered', by: adminUid, companyRefNo, createdAt: at });
  });
}
export function queueDispatchEvent(tx: Transaction, record: ServiceRequestRecord, now: number) {
  const id = documentKey(`${record.id}:round:${record.queueRound ?? 1}`);
  tx.set(getAdminFirestore().collection('server_service_dispatch_events').doc(id), { id, requestId: record.id, round: record.queueRound ?? 1, cursor: '', status: 'pending', createdAt: new Date(now).toISOString() });
}
export async function preparePaidServiceDispatch(tx: Transaction, ticket: Ticket, now: number) {
  if (!paidDispatchTicket(ticket)) return () => {};
  const built = buildServiceRequestRecord(ticket);
  if (!built) return () => {
    const db = getAdminFirestore(); const id = documentKey(`${ticket.id}:missing_pin`);
    tx.set(db.collection('server_ticket_private').doc(ticket.id), { dispatchNeedsReview: true }, { merge: true });
    tx.set(db.collection('server_service_operator_alerts').doc(id), { id, requestId: ticket.id, ticketNo: ticket.ticketNo, pinCode: '', brand: ticket.brand, reason: 'Paid request is missing a valid PIN code; manual review is required', status: 'pending', attempts: 0, leaseUntil: 0, createdAt: new Date(now).toISOString() });
  };
  const ref = getAdminFirestore().collection('server_service_requests').doc(ticket.id); const old = (await tx.get(ref)).data() as ServiceRequestRecord | undefined;
  if (old?.dispatchReady || (old && old.status !== 'requested')) return () => {};
  const record: ServiceRequestRecord = { ...old, ...built, raisedBy: old?.raisedBy ?? built.raisedBy, type: 'service_request', ...queueFields(now), updatedAt: new Date(now).toISOString() };
  return () => { tx.set(ref, record); queueDispatchEvent(tx, record, now); };
}
export function queueOperatorAlert(tx: Transaction, record: ServiceRequestRecord, now: number) {
  const id = documentKey(`${record.id}:operator:${record.queueRound ?? 1}`);
  tx.set(getAdminFirestore().collection('server_service_operator_alerts').doc(id), { id, requestId: record.id, ticketNo: record.ticketNo, pinCode: record.pinCode, brand: record.brand, reason: record.operatorAlertReason || 'No technician accepted within 20 minutes', status: 'pending', attempts: 0, leaseUntil: 0, createdAt: new Date(now).toISOString() });
}
export async function expireUnacceptedJobs(now = Date.now()) {
  const rows = await queryRecords<ServiceRequestRecord>('server_service_requests', [{ field: 'status', op: 'eq', value: 'requested' }, { field: 'dispatchReady', op: 'eq', value: true }, { field: 'acceptBy', op: 'lte', value: new Date(now).toISOString() }], { limit: 100 });
  let alerted = 0;
  for (const row of rows) {
    const result = await getAdminFirestore().runTransaction(async tx => {
      const db = getAdminFirestore(); const ref = db.collection('server_service_requests').doc(row.id); const current = (await tx.get(ref)).data() as ServiceRequestRecord | undefined;
      if (!current || current.status !== 'requested' || !current.dispatchReady || !current.acceptBy || Date.parse(current.acceptBy) > now) return false;
      const ticket = (await tx.get(db.collection('tickets').doc(current.ticketId))).data();
      if (!dispatchEligibleTicket(ticket, current)) { tx.set(ref, { ...current, dispatchReady: false }); return false; }
      const at = new Date(now).toISOString();
      tx.set(ref, { ...current, status: 'operator_pending', operatorAlertAt: at, updatedAt: at });
      queueOperatorAlert(tx, current, now);
      tx.create(db.collection('server_service_request_events').doc(), { requestId: row.id, event: 'operator_pending', createdAt: at, note: 'No acceptance within 20 minutes' });
      return true;
    });
    if (result) alerted++;
  }
  return alerted;
}
// Durable, paginated fan-out. Notification payloads contain no customer details.
export async function fanOutServiceJobs(now = Date.now()) {
  const db = getAdminFirestore();
  const events = await queryRecords<any>('server_service_dispatch_events', [{ field: 'status', op: 'eq', value: 'pending' }], { limit: 20 });
  let notified = 0;
  for (const event of events) {
    const requestRef = db.collection('server_service_requests').doc(event.requestId); const eventRef = db.collection('server_service_dispatch_events').doc(event.id);
    const record = (await requestRef.get()).data() as ServiceRequestRecord | undefined;
    if (!record) continue;
    let q = db.pipeline().collection('server_technicians').where(field('active').equal(true)).where(field('pincodes').arrayContains(record.pinCode));
    if (event.cursor) q = q.where(field('uid').greaterThan(event.cursor));
    const candidates = (await q.sort(field('uid').ascending()).limit(101).execute()).results.map(result => result.data());
    const batch = candidates.slice(0, 100);
    await db.runTransaction(async tx => {
      const currentEvent = (await tx.get(eventRef)).data(); const current = (await tx.get(requestRef)).data() as ServiceRequestRecord | undefined;
      if (!currentEvent || currentEvent.status !== 'pending' || currentEvent.cursor !== event.cursor) return;
      const ticket = current ? (await tx.get(db.collection('tickets').doc(current.ticketId))).data() : null;
      if (!current || current.status !== 'requested' || !current.dispatchReady || current.queueRound !== event.round || !current.acceptBy || Date.parse(current.acceptBy) <= now || !dispatchEligibleTicket(ticket, current)) { tx.set(eventRef, { ...currentEvent, status: 'done' }); return; }
      const eligible: any[] = [];
      for (const technician of batch) {
        const application = (await tx.get(db.collection('server_technician_applications').doc(technician.uid))).data();
        const registry = (await tx.get(db.collection('server_technicians').doc(technician.uid))).data();
        if (registry?.active === true && registry.pincodes?.includes(current.pinCode) && application?.status === 'approved' && application.pincodes?.includes(current.pinCode) && !current.excludedTechnicianUids?.includes(technician.uid)) eligible.push(technician);
      }
      for (const technician of eligible) {
        const id = documentKey(`${event.id}:${technician.uid}`);
        tx.set(db.collection('server_technician_job_notifications').doc(id), { id, technicianUid: technician.uid, requestId: current.id, ticketNo: current.ticketNo, pinCode: current.pinCode, issueType: current.issue.category, round: event.round, createdAt: new Date(now).toISOString() });
      }
      tx.set(eventRef, { ...currentEvent, status: candidates.length > 100 ? 'pending' : 'done', cursor: batch.at(-1)?.uid ?? event.cursor });
      notified += eligible.length;
    });
  }
  return notified;
}
export async function sendOperatorAlerts() {
  const { emailDeliveryConfig, sendBrevoMessage } = await import('../emailDelivery');
  const config = emailDeliveryConfig(); if (!config.enabled || !config.configured) return 0;
  const db = getAdminFirestore(); let sent = 0;
  const alerts = await queryRecords<any>('server_service_operator_alerts', [{ field: 'status', op: 'in', value: ['pending', 'sending'] }, { field: 'leaseUntil', op: 'lte', value: Date.now() }], { limit: 20 });
  for (const alert of alerts) {
    const ref = db.collection('server_service_operator_alerts').doc(alert.id);
    const claimed = await db.runTransaction(async tx => {
      const current = (await tx.get(ref)).data(); const now = Date.now();
      if (!current || !['pending', 'sending'].includes(current.status) || current.leaseUntil > now) return false;
      const job = (await tx.get(db.collection('server_service_requests').doc(current.requestId))).data();
      if (job && job.status !== 'operator_pending') { tx.set(ref, { ...current, status: 'dismissed' }); return false; }
      if (current.firstAttemptAt && now - current.firstAttemptAt > 10 * 60_000) { tx.set(ref, { ...current, status: 'review' }); return false; }
      const quotaRef = db.collection('server_runtime').doc(`service_alert_email_${new Date(now).toISOString().slice(0, 10)}`); const quota = (await tx.get(quotaRef)).data();
      if ((quota?.count ?? 0) >= Math.min(config.dailyLimit, 50)) return false;
      tx.set(quotaRef, { count: (quota?.count ?? 0) + 1 });
      tx.set(ref, { ...current, status: 'sending', attempts: current.attempts + 1, firstAttemptAt: current.firstAttemptAt || now, leaseUntil: now + 60000 }); return true;
    });
    if (!claimed) continue;
    try {
      const messageId = await sendBrevoMessage(ORDER_ALERT_EMAIL, 'DTH Tamizhan', `${alert.ticketNo}: register with DTH operator`, `${alert.reason}.\nRequest: ${alert.ticketNo}\nPIN: ${alert.pinCode}\nOperator: ${alert.brand}\nPlease register this complaint manually with the operator.\nhttps://dthtamizhan.in/admin/tickets`, alert.id);
      await ref.set({ status: 'sent', messageId, leaseUntil: 0 }, { merge: true }); sent++;
    } catch { await ref.set({ status: 'pending', leaseUntil: Date.now() + 60000 }, { merge: true }); }
  }
  return sent;
}
let running = false;
export async function processServiceDispatch() {
  if (running) return { busy: true }; running = true;
  try { return { timedOut: await expireUnacceptedJobs(), notified: await fanOutServiceJobs(), emailed: await sendOperatorAlerts() }; } finally { running = false; }
}
