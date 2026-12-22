import { emailIdempotencyKey } from './emailIdempotency';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { BUSINESS_DETAILS } from '../src/lib/trustContent';
import { readPaymentLedger } from './models/paymentLedger';
import { getRechargeOrders } from './models/paidRechargeOrders';
import type { PaymentLedgerEntry } from './models/paymentLedger';
import type { RechargeOrder } from '../src/types';
import { receiptEmail, type ReceiptEvent } from './receiptEmail';
import { receiptPdf, receiptDataFromText, type ReceiptPdfData } from './receiptPdf';
import { acquireStorageLease, collections, documentKey, readCollection, setRecord, usesFirestore, cleanData, type StorageLease } from './persistence';
import { getAdminFirestore } from './middleware/auth';
import { ORDER_ALERT_EMAIL } from './orderAlertConfig';
import { adminOrderEmail } from './adminOrderEmail';
import { limitedRecords } from './queries';
import { countAll } from '@google-cloud/firestore/pipelines';

export interface EmailJob {
  id: string; idempotencyKey: string; recipient: string; name: string; event: ReceiptEvent | 'admin_payment';
  subject: string; htmlContent: string; textContent: string;
  senderEmail: string; senderName: string;
  replyTo?: { email: string; name: string };
  pdfData?: ReceiptPdfData;
  attachment?: { name: string; content: string };
  attachmentParts?: number;
  attachmentName?: string;
  status: 'pending' | 'sending' | 'accepted' | 'failed' | 'review' | 'cancelled';
  attempts: number; nextAttemptAt: number; firstAttemptAt?: number; lastAttemptAt?: number;
  acceptedAt?: number; messageId?: string; error?: string;
}
const file = () => path.join(process.cwd(), 'data', 'email_outbox.json');
export async function readEmailOutbox(): Promise<EmailJob[]> {
  if (usesFirestore()) return readCollection<EmailJob>(collections.emails);
  if (!fs.existsSync(file())) return [];
  const jobs = JSON.parse(fs.readFileSync(file(), 'utf8'));
  if (!Array.isArray(jobs)) throw new Error('Invalid email outbox.');
  return jobs;
}
export async function saveEmailJobs(jobs: EmailJob[], lease?: StorageLease) {
  if (!jobs.length) return;
  await lease?.renew();
  if (usesFirestore()) {
    for (const job of jobs) {
      const { attachment, ...metadata } = job;
      if (attachment && !metadata.attachmentParts) {
        // Keep PDFs below Firestore's document limit, including older non-subset receipts.
        const chunks = attachment.content.match(/.{1,400000}/g) || [];
        for (let i = 0; i < chunks.length; i++) await setRecord('server_email_payloads', `${documentKey(job.id)}_${i}`, { content: chunks[i] });
        metadata.attachmentParts = chunks.length; metadata.attachmentName = attachment.name;
        job.attachmentParts = chunks.length; job.attachmentName = attachment.name;
      }
      await setRecord(collections.emails, documentKey(job.id), metadata);
    }
    return;
  }
  const existing = await readEmailOutbox();
  const merged = new Map(existing.map(job => [job.id, job]));
  for (const job of jobs) merged.set(job.id, job);
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(`${file()}.tmp`, JSON.stringify([...merged.values()], null, 2), 'utf8');
  fs.renameSync(`${file()}.tmp`, file());
}
let wakeWorker: (() => void) | undefined;
let scheduleWorker: ((delay: number) => void) | undefined;
// Events create deterministic outbox IDs. Retries never overwrite a previously sent job.
export async function enqueueReceiptEvents(payment: PaymentLedgerEntry, order?: RechargeOrder, now = Date.now()) {
  const config = emailDeliveryConfig();
  if (!config.enabled || !config.configured) return;
  let jobs = queueReceiptEmails([], [payment], order ? [order] : [], now);
  if (order) jobs = jobs.filter(job => job.event === 'recharge');
  else jobs = queueAdminPaymentEmails(jobs, [payment], now);
  if (usesFirestore()) {
    const db = getAdminFirestore();
    for (const job of jobs) {
      try { await db.collection(collections.emails).doc(documentKey(job.id)).create(cleanData(job)); }
      catch (error) { if ((error as { code?: number }).code !== 6) throw error; }
    }
    if (order) await db.collection(collections.recharges).doc(`${order.testMode ? 'test' : 'live'}_${order.orderId}`).update({ receiptPending: false });
    else await db.collection(collections.payments).doc(`${payment.testMode ? 'test' : 'live'}_${payment.id}`).update({ receiptPending: false });
  } else {
    const existing = await readEmailOutbox(); const ids = new Set(existing.map(job => job.id));
    await saveEmailJobs(jobs.filter(job => !ids.has(job.id)));
  }
  if (jobs.length) wakeWorker?.();
}

async function recoverReceiptEvents() {
  if (!usesFirestore()) return;
  const pending = await limitedRecords<PaymentLedgerEntry>(collections.payments, [{ field: 'receiptPending', op: 'eq', value: true }], 25);
  for (const payment of pending) await enqueueReceiptEvents(payment);
  const recharges = await limitedRecords<RechargeOrder>(collections.recharges, [{ field: 'receiptPending', op: 'eq', value: true }], 25);
  for (const order of recharges) {
    const doc = await getAdminFirestore().collection(collections.payments).doc(`${order.testMode ? 'test' : 'live'}_${order.paymentId}`).get();
    if (doc.exists) await enqueueReceiptEvents(doc.data() as PaymentLedgerEntry, order);
  }
}

async function dueEmailJobs(now: number): Promise<EmailJob[]> {
  if (!usesFirestore()) return (await readEmailOutbox()).filter(job => ['pending', 'sending'].includes(job.status) && job.nextAttemptAt <= now).slice(0, 5);
  return limitedRecords<EmailJob>(collections.emails, [{ field: 'status', op: 'in', value: ['pending', 'sending'] }, { field: 'nextAttemptAt', op: 'lte', value: now }], 5);
}

// Called only while holding receipt_email_worker. Bootstrap once from existing
// jobs; subsequent batches read one compact rolling-allowance document.
async function emailAllowance(now: number) {
  const ref = getAdminFirestore().collection(collections.runtime).doc('receipt_email_allowance');
  const snapshot = await ref.get();
  let entries: { id: string; time: number }[];
  if (snapshot.exists) {
    const saved = snapshot.data()?.entries;
    if (!Array.isArray(saved) || saved.some(entry => typeof entry.id !== 'string' || !Number.isFinite(entry.time))) throw new Error('Invalid email allowance.');
    entries = saved.filter(entry => entry.time > now - 86_400_000);
  } else {
    const recent = (await Promise.all([
      limitedRecords<EmailJob>(collections.emails, [{ field: 'lastAttemptAt', op: 'gt', value: now - 86_400_000 }], 301),
      limitedRecords<EmailJob>(collections.emails, [{ field: 'acceptedAt', op: 'gt', value: now - 86_400_000 }], 301),
    ])).flat();
    entries = [...new Map(recent.map(job => [job.id, { id: job.id, time: Math.max(job.lastAttemptAt || 0, job.acceptedAt || 0) }])).values()];
    await ref.set({ entries });
  }
  return {
    async reserve(id: string, limit: number) {
      if (entries.some(entry => entry.id === id)) return true;
      if (entries.length >= limit) return false;
      entries.push({ id, time: now }); await ref.set({ entries }); return true;
    },
    async accepted(id: string) {
      const entry = entries.find(entry => entry.id === id);
      if (entry) { entry.time = Math.max(now, Date.now()); await ref.set({ entries }); }
    },
    availableAt: () => entries.length ? Math.min(...entries.map(entry => entry.time)) + 86_400_001 : now + 60_000,
  };
}
export function emailDeliveryConfig() {
  const enabled = process.env.BREVO_ENABLED === 'true';
  const configured = Boolean(process.env.BREVO_API_KEY && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(process.env.BREVO_SENDER_EMAIL || ''));
  const raw = Number(process.env.BREVO_DAILY_LIMIT || 300);
  const dailyLimit = Number.isInteger(raw) && raw > 0 ? Math.min(raw, 300) : 300;
  return { enabled, configured, dailyLimit, testEmails: process.env.BREVO_SEND_TEST_EMAILS === 'true' };
}
/** Shared Brevo transport; callers own durable outboxes and retry policies. */
export async function sendBrevoMessage(recipient: string, name: string, subject: string, textContent: string, idempotencyKey: string, htmlContent?: string) {
  const config = emailDeliveryConfig();
  if (!config.enabled || !config.configured) throw new Error('EMAIL_NOT_CONFIGURED');
  const response = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', signal: AbortSignal.timeout(15_000), headers: { 'api-key': process.env.BREVO_API_KEY!, 'Content-Type': 'application/json' }, body: JSON.stringify({ sender: { email: process.env.BREVO_SENDER_EMAIL, name: process.env.BREVO_SENDER_NAME || 'DTH Tamizhan' }, replyTo: { email: BUSINESS_DETAILS.email, name: 'DTH Tamizhan Support' }, to: [{ email: recipient, name }], subject, textContent, ...(htmlContent ? { htmlContent } : {}), headers: { idempotencyKey: emailIdempotencyKey(idempotencyKey) } }) });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    // Preserve only a bounded provider code, never response bodies or recipient details.
    const code = typeof data?.code === 'string' && /^[a-z_]{1,40}$/i.test(data.code) ? data.code.toUpperCase() : 'UNKNOWN';
    throw new Error(`EMAIL_PROVIDER_${response.status}_${code}`);
  }
  if (!data?.messageId) throw new Error('EMAIL_NOT_CONFIRMED');
  return String(data.messageId);
}

export async function receiptEmailStatus() {
  if (usesFirestore()) {
    const result = await getAdminFirestore().pipeline().collection(collections.emails).aggregate({ groups: ['status'], accumulators: [countAll().as('count')] }).execute();
    const counts = new Map(result.results.map(row => { const value = row.data(); return [value.status, Number(value.count)]; }));
    return { ...emailDeliveryConfig(), pending: (counts.get('pending') || 0) + (counts.get('sending') || 0), accepted: counts.get('accepted') || 0, failed: counts.get('failed') || 0, review: counts.get('review') || 0 };
  }
  const jobs = await readEmailOutbox();
  return { ...emailDeliveryConfig(), pending: jobs.filter(job => ['pending', 'sending'].includes(job.status)).length,
    accepted: jobs.filter(job => job.status === 'accepted').length,
    failed: jobs.filter(job => job.status === 'failed').length, review: jobs.filter(job => job.status === 'review').length };
}
export async function retryRejectedEmails() {
  if (processing) throw new Error('Email delivery is busy. Please retry shortly.');
  processing = true;
  let lease: StorageLease | null = null;
  try {
  const failedJobs = () => usesFirestore() ? limitedRecords<EmailJob>(collections.emails, [{ field: 'status', op: 'eq', value: 'failed' }], 25) : readEmailOutbox().then(jobs => jobs.filter(job => job.status === 'failed'));
  if (!(await failedJobs()).length) return 0;
  lease = await acquireStorageLease('receipt_email_worker');
  if (!lease) throw new Error('Email delivery is busy. Please retry shortly.');
  const jobs = await failedJobs();
  let retried = 0;
  for (const job of jobs) {
    // Only explicit provider rejections are safe to retry after correcting configuration.
    if (job.status !== 'failed') continue;
    job.status = 'pending'; job.idempotencyKey = randomUUID(); job.attempts = 0; job.nextAttemptAt = Date.now();
    job.senderEmail = process.env.BREVO_SENDER_EMAIL || ''; job.senderName = process.env.BREVO_SENDER_NAME || 'DTH Tamizhan';
    job.replyTo = { email: BUSINESS_DETAILS.email, name: 'DTH Tamizhan Support' };
    delete job.firstAttemptAt; delete job.error; retried++;
  }
  await saveEmailJobs(jobs.filter(job => job.status === 'pending'), lease);
  return retried;
  } finally { try { await lease?.release(); } finally { processing = false; } }
}

export function queueReceiptEmails(jobs: EmailJob[], payments: PaymentLedgerEntry[], orders: RechargeOrder[], now = Date.now()) {
  const ids = new Set(jobs.map(job => job.id));
  for (const payment of payments) {
    if (payment.status !== 'paid' || payment.providerStatus !== 'captured' || !payment.customerUid ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payment.customerEmail || '') || (payment.testMode && !emailDeliveryConfig().testEmails)) continue;
    const order = orders.find(item => item.orderId === payment.orderId && item.paymentId === payment.id && Boolean(item.testMode) === payment.testMode);
    for (const event of ['payment', 'recharge'] as const) {
      if (event === 'recharge' && order?.rechargeStatus !== 'completed') continue;
      const id = `${payment.testMode ? 'test' : 'live'}:${payment.id}:${event}`;
      if (ids.has(id)) continue;
      jobs.push({ id, idempotencyKey: randomUUID(), recipient: payment.customerEmail!, name: payment.customerName,
        senderEmail: process.env.BREVO_SENDER_EMAIL || '', senderName: process.env.BREVO_SENDER_NAME || 'DTH Tamizhan',
        replyTo: { email: BUSINESS_DETAILS.email, name: 'DTH Tamizhan Support' },
        event, ...receiptEmail(payment, event, order), status: 'pending', attempts: 0, nextAttemptAt: now });
      ids.add(id);
    }
  }
  return jobs;
}

export function queueAdminPaymentEmails(jobs: EmailJob[], payments: PaymentLedgerEntry[], now = Date.now()) {
  if (process.env.ADMIN_ORDER_ALERTS_ENABLED === 'false') return jobs;
  const ids = new Set(jobs.map(job => job.id));
  for (const payment of payments) {
    if (payment.status !== 'paid' || payment.providerStatus !== 'captured' ||
      (payment.testMode && !emailDeliveryConfig().testEmails)) continue;
    const id = `${payment.testMode ? 'test' : 'live'}:${payment.id}:admin_payment`;
    if (ids.has(id)) continue;
    jobs.push({ id, idempotencyKey: randomUUID(), recipient: ORDER_ALERT_EMAIL, name: 'DTH Tamizhan orders',
      event: 'admin_payment', ...adminOrderEmail(payment),
      senderEmail: process.env.BREVO_SENDER_EMAIL || '', senderName: process.env.BREVO_SENDER_NAME || 'DTH Tamizhan',
      status: 'pending', attempts: 0, nextAttemptAt: now });
    ids.add(id);
  }
  return jobs;
}

let processing = false;
export async function processReceiptEmails(now = Date.now()) {
  const config = emailDeliveryConfig();
  if (!config.enabled || !config.configured || processing) return;
  processing = true;
  let lease: StorageLease | null = null;
  let nextDelay: number | undefined;
  try {
    // One bounded due-job query when idle, no lock writes or ledger scans.
    if (!usesFirestore()) {
      const existing = await readEmailOutbox();
      const payments = await readPaymentLedger();
      const jobs = queueAdminPaymentEmails(queueReceiptEmails(existing, payments, await getRechargeOrders(), now), payments, now);
      await saveEmailJobs(jobs);
    }
    if (!(await dueEmailJobs(now)).length) return;
    lease = await acquireStorageLease('receipt_email_worker');
    if (!lease) return;
    const jobs = await dueEmailJobs(now);
    const allowance = usesFirestore() ? await emailAllowance(now) : null;
    const recent = usesFirestore() ? [] : await readEmailOutbox();
    let used = recent.filter(item => (item.acceptedAt || item.lastAttemptAt || 0) > now - 86_400_000).length;
    let attempted = 0;
    for (const job of jobs) {
      if (!['pending', 'sending'].includes(job.status) || job.nextAttemptAt > now) continue;
      const key = job.id.slice(0, job.id.lastIndexOf(':'));
      const payment = usesFirestore() ? (await getAdminFirestore().collection(collections.payments).doc(key.replace(':', '_')).get()).data() as PaymentLedgerEntry | undefined :
        (await readPaymentLedger()).find(payment => `${payment.testMode ? 'test' : 'live'}:${payment.id}` === key);
      if (!payment || payment.status !== 'paid' || payment.providerStatus !== 'captured') {
        job.status = 'cancelled'; job.error = 'Payment no longer captured; pending email cancelled.'; await saveEmailJobs([job], lease); continue;
      }
      if (job.id.startsWith('test:') && !config.testEmails) continue;
      if (job.firstAttemptAt && now - job.firstAttemptAt >= 14 * 60_000) {
        job.status = 'review'; job.error = 'Delivery unconfirmed; check Brevo logs before retrying.'; await saveEmailJobs([job], lease); continue;
      }
      // A rolling 24-hour cap is conservative across daily-reset timezones.
      const alreadyReserved = Boolean(job.lastAttemptAt && job.lastAttemptAt > now - 86_400_000);
      if (allowance) {
        if (!await allowance.reserve(job.id, config.dailyLimit)) {
          job.nextAttemptAt = allowance.availableAt(); await saveEmailJobs([job], lease); continue;
        }
      } else if (used >= config.dailyLimit && !alreadyReserved) continue;
      if (!alreadyReserved) used++;
      if (attempted++ >= 5) break;
      if (!job.attachment && job.attachmentParts) {
        let content = '';
        for (let i = 0; i < job.attachmentParts; i++) {
          const part = await getAdminFirestore().collection('server_email_payloads').doc(`${documentKey(job.id)}_${i}`).get();
          if (typeof part.data()?.content !== 'string') throw new Error('Receipt payload unavailable.');
          content += part.data()!.content;
        }
        job.attachment = { name: job.attachmentName!, content };
      }
      if (job.event !== 'admin_payment' && !job.attachment && job.attempts === 0) {
        const pdf = await receiptPdf(job.pdfData || receiptDataFromText(job.textContent));
        job.attachment = { name: `DTH-Tamizhan-${job.event}-receipt.pdf`, content: pdf.toString('base64') };
        await saveEmailJobs([job], lease);
      }
      job.status = 'sending'; job.attempts++; job.firstAttemptAt ||= now; job.lastAttemptAt = now;
      await saveEmailJobs([job], lease); // Persist before the network call so a restart reuses the same key and payload.
      try {
        const response = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST',
          headers: { 'api-key': process.env.BREVO_API_KEY!, 'Content-Type': 'application/json', Accept: 'application/json' },
          signal: AbortSignal.timeout(15000), body: JSON.stringify({
            sender: { email: job.senderEmail, name: job.senderName },
            ...(job.replyTo && { replyTo: job.replyTo }),
            to: [{ email: job.recipient, name: job.name }], subject: job.subject,
            htmlContent: job.htmlContent, textContent: job.textContent,
            headers: { idempotencyKey: job.idempotencyKey },
            // Preserve the original payload for any pre-upgrade request already attempted.
            ...(job.event !== 'admin_payment' && { attachment: [job.attachment || { name: `${job.event}-receipt.html`, content: Buffer.from(job.htmlContent).toString('base64') }] }),
          }) });
        const result = await response.json().catch(() => ({})) as { messageId?: string; code?: string };
        if (response.ok && result.messageId) {
          job.status = 'accepted'; job.acceptedAt = now; job.messageId = result.messageId; delete job.error;
          await allowance?.accepted(job.id);
        } else if (result.code === 'duplicate_parameter') {
          job.status = 'review'; job.error = 'Provider reported a duplicate; check Brevo delivery logs.';
        } else if (response.status === 429) {
          job.status = 'pending'; job.nextAttemptAt = now + 3_600_000; delete job.firstAttemptAt;
          job.error = 'Provider limit reached; retry deferred.';
        } else if (response.status >= 400 && response.status < 500) {
          job.status = 'failed'; job.error = `Brevo rejected email (HTTP ${response.status}). Check sender, recipient and account configuration.`;
        } else { throw new Error('Provider response unconfirmed.'); }
      } catch {
        job.status = job.attempts >= 5 ? 'review' : 'pending';
        job.nextAttemptAt = now + 30_000 * 2 ** Math.min(job.attempts - 1, 4);
        job.error = 'Delivery unconfirmed; retrying with the same provider idempotency key.';
      }
      await saveEmailJobs([job], lease);
    }
    const waiting = jobs.filter(job => ['pending', 'sending'].includes(job.status));
    if (waiting.length) nextDelay = Math.max(1000, Math.min(15 * 60_000, ...waiting.map(job => job.nextAttemptAt > now ? job.nextAttemptAt - now : 15 * 60_000)));
    else if (jobs.length === 5) nextDelay = 1000;
  } finally { try { await lease?.release(); } finally { processing = false; if (nextDelay !== undefined) scheduleWorker?.(nextDelay); } }
}

export function startReceiptEmailWorker() {
  let stopped = false;
  let nextTimer: ReturnType<typeof setTimeout> | undefined;
  const schedule = (delay: number) => { if (stopped) return; clearTimeout(nextTimer); nextTimer = setTimeout(tick, delay); nextTimer.unref(); };
  const tick = () => {
    if (stopped) return;
    if (processing) { schedule(1000); return; }
    void processReceiptEmails().catch(() => console.warn('[email] Outbox processing failed. Check persistent storage.'));
  };
  const wake = () => schedule(250);
  wakeWorker = wake; scheduleWorker = schedule;
  tick();
  const timer = setInterval(() => {
    if (!emailDeliveryConfig().enabled || !emailDeliveryConfig().configured) return;
    void recoverReceiptEvents().then(tick).catch(() => console.warn('[email] Receipt recovery deferred.'));
  }, 15 * 60_000); timer.unref();
  return () => { stopped = true; if (wakeWorker === wake) { wakeWorker = undefined; scheduleWorker = undefined; } clearTimeout(nextTimer); clearInterval(timer); };
}
