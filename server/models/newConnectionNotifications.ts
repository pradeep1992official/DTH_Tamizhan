import { createHash } from 'node:crypto';
import { getAdminFirestore } from '../middleware/auth';
import { ORDER_ALERT_EMAIL } from '../orderAlertConfig';
import { sendBrevoMessage, emailDeliveryConfig } from '../emailDelivery';
import { queryRecords } from '../queries';
import type { NewConnectionOrder } from '../../src/lib/newConnectionOrders';
import { connectionEmail } from './newConnectionEmail';
export { connectionEmail } from './newConnectionEmail';

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
export function connectionNotificationErrorCode(error: unknown): string {
  const code = error instanceof Error ? error.message : '';
  if (/^(EMAIL_NOT_CONFIGURED|EMAIL_NOT_CONFIRMED|TEST_EMAILS_DISABLED|EMAIL_PROVIDER_[1-5]\d{2}_[A-Z_]{1,40})$/.test(code)) return code;
  if (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name)) return 'EMAIL_TIMEOUT';
  return 'EMAIL_DELIVERY_FAILED';
}
export function queueConnectionNotification(tx: FirebaseFirestore.Transaction, order: NewConnectionOrder, event: string, operation: string) {
  const admin = ['booking_received', 'payment_recorded', 'payment_needs_confirmation'].includes(event);
  const customer = ['booking_received', 'payment_recorded', 'contacted', 'scheduled', 'installed', 'cancelled', 'refund_recorded', 'cancellation_declined'].includes(event);
  const content = connectionEmail(order, event); const at = new Date().toISOString();
  for (const audience of [admin && 'admin', customer && order.customer.email && 'customer'].filter(Boolean) as string[]) {
    const id = hash(`${order.id}:${event}:${operation}:${audience}`);
    tx.create(getAdminFirestore().doc(`server_new_connection_notifications/${id}`), { id, orderId: order.id, createdAt: at, event, audience, testMode: order.testMode, recipient: audience === 'admin' ? ORDER_ALERT_EMAIL : order.customer.email, name: audience === 'admin' ? 'DTH Tamizhan orders' : order.customer.name, ...content, attempts: 0, status: 'pending', leaseUntil: 0 });
  }
}
async function refreshFailureFlag(orderId: string) {
  const failures = await queryRecords<{ event: string; errorCode?: string }>('server_new_connection_notifications', [{ field: 'orderId', op: 'eq', value: orderId }, { field: 'status', op: 'eq', value: 'failed' }], { limit: 100 });
  await getAdminFirestore().doc(`newConnectionOrders/${orderId}`).update({ notificationFailed: failures.length > 0, failedNotificationEvents: [...new Set(failures.map(f => f.event))], notificationFailureReasons: [...new Set(failures.map(f => f.errorCode || 'EMAIL_DELIVERY_FAILED'))] });
}
export async function deliverConnectionNotifications(orderId: string, retry = false) {
  try {
    const db = getAdminFirestore();
    const jobs = await queryRecords<any>('server_new_connection_notifications', [{ field: 'orderId', op: 'eq', value: orderId }, { field: 'status', op: 'in', value: retry ? ['pending', 'sending', 'failed'] : ['pending', 'sending'] }], { limit: 100 });
    for (const job of jobs) {
      const ref = db.doc(`server_new_connection_notifications/${job.id}`);
      for (let attempt = 0; attempt < 2; attempt++) {
        const claimed = await db.runTransaction(async tx => {
          const snapshot = await tx.get(ref); const current = snapshot.data(); const now = Date.now();
          if (!current || current.status === 'accepted' || current.leaseUntil > now) return false;
          if (!retry && current.attempts >= 2) { tx.update(ref, { status: 'failed', leaseUntil: 0 }); return false; }
          const config = emailDeliveryConfig(); const quota = db.doc(`server_runtime/connection_email_${new Date().toISOString().slice(0, 10)}`); const usage = await tx.get(quota);
          if ((usage.data()?.count || 0) >= Math.min(config.dailyLimit, 50)) {
            // Quota is temporary: keep the job queued without spending an attempt.
            const tomorrow = new Date(now); tomorrow.setUTCHours(24, 0, 0, 0);
            tx.update(ref, { status: 'pending', leaseUntil: tomorrow.getTime(), errorCode: 'EMAIL_DAILY_LIMIT' }); return false;
          }
          tx.set(quota, { count: (usage.data()?.count || 0) + 1 });
          tx.update(ref, { status: 'sending', attempts: (current.attempts || 0) + 1, leaseUntil: now + 60000 }); return true;
        });
        if (!claimed) break;
        try {
          // Keep the same provider idempotency key for automatic/manual retry.
          if (job.testMode && !emailDeliveryConfig().testEmails) throw new Error('TEST_EMAILS_DISABLED');
          // Upgrade older queued notifications when the admin retries them.
          let content = { subject: job.subject, text: job.text, htmlContent: job.htmlContent };
          if (!content.htmlContent) {
            const snapshot = await db.doc(`newConnectionOrders/${orderId}`).get();
            if (snapshot.exists) content = connectionEmail(snapshot.data() as NewConnectionOrder, job.event);
          }
          const messageId = await sendBrevoMessage(job.recipient, job.name, content.subject, content.text, job.id, content.htmlContent);
          await ref.update({ status: 'accepted', messageId, leaseUntil: 0, errorCode: '' }); break;
        } catch (error) { const errorCode = connectionNotificationErrorCode(error); console.warn('New connection notification failed', { orderId, event: job.event, errorCode }); await ref.update({ status: 'failed', leaseUntil: 0, errorCode }); }
      }
    }
    await refreshFailureFlag(orderId);
  } catch { console.warn('New connection notification queue unavailable', { orderId }); }
}
export async function processConnectionNotifications() {
  const jobs = await queryRecords<{ orderId: string }>('server_new_connection_notifications', [{ field: 'status', op: 'in', value: ['pending', 'sending'] }, { field: 'leaseUntil', op: 'lte', value: Date.now() }], { limit: 25 });
  for (const id of new Set(jobs.map(j => j.orderId))) await deliverConnectionNotifications(id);
}
