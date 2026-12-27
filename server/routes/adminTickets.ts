import { ticketQueueFilters, operatorEscalationFilters } from '../models/adminQueueFilters';
import { Router } from 'express';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { verifyAuthToken, isCallerAdminAuthorized, getAdminFirestore } from '../middleware/auth';
import { queryRecords, type Filter } from '../queries';
import { parsePage } from '../models/paymentPages';
import { updateAdminTicket } from '../models/ticketAdmin';
import { replySchema } from './tickets';
import { canArchiveTestTicket, isOperationalRefundTicket, stripTicketHtml, type Ticket } from '../../src/lib/tickets';
import { refundServiceRequest } from '../models/serviceRefunds';
import { createHelpTicket, reclassifyHelpTicket, upgradeHelpTicket } from '../models/help';
import { getAuth } from 'firebase-admin/auth';
import { helpInputSchema, helpProblems } from '../../src/lib/help';
import { fullAddressSchema, pinCodeSchema } from '../../src/lib/tickets';
import { TicketRequestError } from '../middleware/ticketProtection';
import type { ServiceRequestRecord } from '../../src/lib/serviceRequestRecords';
import { adminLimiter } from '../middleware/rateLimiter';
import { attachServiceCheckout } from '../models/servicePayments';
import { matchingTechnicians } from '../models/technicianMatching';
import { acceptedTechnicianDetails } from '../models/serviceRequestRecords';
import { registerWaivedOperatorComplaint } from '../models/serviceDispatch';
export const adminTicketsRouter = Router();
adminTicketsRouter.use('/api/admin/tickets', async (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  try { const account = await verifyAuthToken(req); if (!account) { res.sendStatus(401); return; }
    if (!(await isCallerAdminAuthorized(req, new Set())).authorized) { res.sendStatus(403); return; }
    res.locals.uid = account.uid; next();
  } catch { res.status(503).json({ success: false, error: 'Administrator access could not be verified.' }); }
});
adminTicketsRouter.get('/api/admin/tickets/service-records/:id/technicians', adminLimiter, async (req, res) => {
  try {
    const id = z.string().regex(/^[\w-]{1,128}$/).parse(req.params.id);
    const { cursor } = z.object({ cursor: z.string().min(1).max(128).regex(/^[^/]+$/).optional() }).strict().parse(req.query);
    const result = await matchingTechnicians(id, cursor);
    if (!result) { res.status(404).json({ success: false, error: 'Service request not found.' }); return; }
    res.json({ success: true, ...result });
  } catch (error) { res.status(error instanceof z.ZodError ? 400 : 503).json({ success: false, error: 'Matching technicians could not be loaded. Please retry.' }); }
});
adminTicketsRouter.get('/api/admin/tickets/service-records', adminLimiter, async (req, res) => {
  try {
    const page = parsePage(req.query as Record<string, unknown>);
    const records = await queryRecords<ServiceRequestRecord>('server_service_requests', req.query.queue === 'operator' ? operatorEscalationFilters : [], { ...page, limit: page.limit + 1 });
    const rows = records.slice(0, page.limit); const last = rows.at(-1);
    const enriched = await Promise.all(rows.map(async record => ({ ...record, acceptedTechnician: await acceptedTechnicianDetails(record) })));
    res.json({ success: true, records: enriched, nextCursor: records.length > page.limit && last ? Buffer.from(JSON.stringify({ time: last.createdAt, id: last.id })).toString('base64url') : null });
  } catch { res.status(503).json({ success: false, error: 'Service records could not be loaded. Please retry.' }); }
});
adminTicketsRouter.post('/api/admin/tickets/service-records/:id/operator', adminLimiter, async (req, res) => {
  try {
    const id = z.string().regex(/^[\w-]{1,128}$/).parse(req.params.id);
    const { companyRefNo } = z.object({ companyRefNo: z.string().transform(stripTicketHtml).pipe(z.string().min(1).max(120)) }).strict().parse(req.body);
    await registerWaivedOperatorComplaint(id, res.locals.uid, companyRefNo); res.json({ success: true });
  } catch (error) { res.status(error instanceof z.ZodError ? 400 : 409).json({ success: false, error: error instanceof Error ? error.message : 'Operator registration could not be saved.' }); }
});
adminTicketsRouter.get('/api/admin/tickets/service-records/alerts', adminLimiter, async (_req, res) => {
  try {
    const rows = await queryRecords<ServiceRequestRecord>('server_service_requests', [{ field: 'status', op: 'eq', value: 'operator_pending' }], { limit: 25 });
    res.json({ success: true, alerts: rows.map(row => ({ id: row.id, ticketNo: row.ticketNo, pinCode: row.pinCode, brand: row.brand, operatorAlertAt: row.operatorAlertAt })) });
  } catch { res.status(503).json({ success: false, error: 'Operator alerts could not be loaded.' }); }
});
adminTicketsRouter.post('/api/admin/tickets/service-records/statuses', adminLimiter, async (req, res) => {
  try {
    const { ids } = z.object({ ids: z.array(z.string().regex(/^[\w-]{1,128}$/)).min(1).max(100) }).strict().parse(req.body);
    const records = await Promise.all([...new Set(ids)].map(async id => {
      const record = (await getAdminFirestore().collection('server_service_requests').doc(id).get()).data();
      return record ? { id, status: record.status, acceptedBy: record.acceptedBy ?? null, acceptedAt: record.acceptedAt ?? null, dispatchReady: record.dispatchReady ?? false, queuedAt: record.queuedAt ?? null, acceptBy: record.acceptBy ?? null, operatorAlertAt: record.operatorAlertAt ?? null, operatorRegisteredAt: record.operatorRegisteredAt ?? null, companyRefNo: record.companyRefNo ?? null, lastCancellation: record.lastCancellation ?? null, cancellationHistory: record.cancellationHistory ?? [], cancellationCount: record.cancellationCount ?? 0, operatorAlertReason: record.operatorAlertReason ?? null, completedAt: record.completedAt ?? null, cancelledAt: record.cancelledAt ?? null, outcomeNote: record.outcomeNote ?? null, updatedBy: record.updatedBy ?? null, acceptedTechnician: await acceptedTechnicianDetails(record as ServiceRequestRecord) } : null;
    }));
    res.json({ success: true, records: records.filter(record => record !== null) });
  } catch (error) { res.status(error instanceof z.ZodError ? 400 : 503).json({ success: false, error: 'Job statuses could not be refreshed.' }); }
});
adminTicketsRouter.post('/api/admin/tickets/service-records', adminLimiter, async (req, res) => {
  try {
    const value = z.object({ customerType: z.enum(['registered', 'walk_in']).default('registered'), customer: z.string().trim().max(254).default(''), name: z.string().trim().min(1).max(100), waiveFee: z.boolean().default(true), request: helpInputSchema }).strict().parse(req.body);
    const problem = helpProblems[value.request.problem as keyof typeof helpProblems];
    if (problem?.route !== 'dth_service') throw new TicketRequestError(400, 'Choose a DTH service issue.');
    fullAddressSchema.parse(value.request.fullAddress); pinCodeSchema.parse(value.request.pinCode);
    let customerUid: string;
    if (value.customerType === 'walk_in') {
      if (!value.waiveFee) throw new TicketRequestError(400, 'Walk-in requests require the admin fee waiver. Link a registered account to collect payment.');
      if (value.customer) throw new TicketRequestError(400, 'Choose Existing account to link a registered customer.');
      // A private request owner, not an Auth account. Stable across retries, never linked by an unverified phone.
      customerUid = `walkin_${createHash('sha256').update(`${res.locals.uid}:${value.request.requestKey}`).digest('hex')}`;
    } else {
      if (!value.customer) throw new TicketRequestError(400, 'Enter the registered customer email or UID, or choose New / walk-in customer.');
      const customer = value.customer.includes('@') ? await getAuth().getUserByEmail(value.customer) : await getAuth().getUser(value.customer);
      if (customer.disabled) throw new TicketRequestError(400, 'This customer account is disabled.');
      customerUid = customer.uid;
    }
    const ticket = await createHelpTicket(customerUid, value.request, value.name, { uid: res.locals.uid, role: 'admin', waiveFee: value.waiveFee, ...(value.customerType === 'walk_in' ? { customerType: 'walk_in' as const } : {}) });
    res.status(201).json({ success: true, ticket });
  } catch (error) {
    const missing = (error as { code?: string })?.code === 'auth/user-not-found';
    res.status(missing ? 404 : error instanceof TicketRequestError ? error.status : error instanceof z.ZodError ? 400 : 503).json({ success: false, error: missing ? 'Account not found. Choose New / walk-in customer to raise a request without signup.' : error instanceof TicketRequestError ? error.message : error instanceof z.ZodError ? error.issues[0].message : 'Request could not be saved. Please retry.' });
  }
});
adminTicketsRouter.post('/api/admin/tickets/:id/reclassify', async (req, res) => {
  try { if (!/^[\w-]{1,128}$/.test(req.params.id)) { res.sendStatus(404); return; }
    const value = z.object({ route: z.enum(['free', 'dth_service']), reason: z.string().transform(stripTicketHtml).pipe(z.string().min(5).max(200)) }).strict().parse(req.body);
    res.json({ success: true, ticket: await reclassifyHelpTicket(req.params.id, res.locals.uid, value.route, value.reason) });
  } catch { res.status(409).json({ success: false, error: 'Only open, unpaid tickets can be reclassified.' }); }
});
adminTicketsRouter.post('/api/admin/tickets/:id/upgrade', async (req, res) => {
  try { if (!/^[\w-]{1,128}$/.test(req.params.id)) { res.sendStatus(404); return; }
    const value = z.object({ brand: z.string(), subscriberId: z.string(), fullAddress: z.string().max(500).optional(), pinCode: z.string().max(6).optional() }).strict().parse(req.body);
    const ticket = await upgradeHelpTicket('', req.params.id, { ...value, acceptedTerms: true }, res.locals.uid, true);
    res.json({ success: true, ticket }); // Never mark paid or charge on an administrator's assertion.
  } catch { res.status(409).json({ success: false, error: 'Upgrade requires an open ticket and valid subscriber details.' }); }
});
const listSchema = z.object({ type: z.enum(['support', 'service_request']), status: z.string().max(30).optional(), queue: z.enum(['open', 'overdue', 'refunding']).optional(), brand: z.string().max(50).optional(), from: z.iso.date().optional(), to: z.iso.date().optional(), searchBy: z.enum(['ticketNo', 'phone', 'subscriberId']).optional(), search: z.string().trim().max(128).optional(), cursor: z.string().optional(), limit: z.string().optional() }).strict();
adminTicketsRouter.get('/api/admin/tickets', async (req, res) => {
  try {
    const value = listSchema.parse(req.query); const page = parsePage({ limit: value.limit || '25', cursor: value.cursor });
    const filters = ticketQueueFilters(value);
    if (value.brand) filters.push({ field: 'brand', op: 'eq', value: value.brand });
    if (value.search && value.searchBy) filters.push({ field: value.searchBy, op: 'eq', value: value.search });
    if (value.from && value.to && value.from > value.to) throw new Error('Invalid date range.');
    if (value.from) filters.push({ field: 'createdAt', op: 'gt', value: new Date(Date.parse(value.from + 'T00:00:00+05:30') - 1).toISOString() });
    if (value.to) filters.push({ field: 'createdAt', op: 'lte', value: new Date(Date.parse(value.to + 'T00:00:00+05:30') + 86_399_999).toISOString() });
    const rows = await queryRecords<Ticket>('tickets', filters, { ...page, limit: page.limit + 1 }); const rawTickets = rows.slice(0, page.limit); const last = rawTickets.at(-1);
    const tickets = value.type === 'service_request' && (value.queue === 'overdue' || value.queue === 'refunding')
      ? rawTickets.filter(isOperationalRefundTicket) : rawTickets;
    res.json({ success: true, tickets, nextCursor: rows.length > page.limit && last ? Buffer.from(JSON.stringify({ time: last.createdAt, id: last.id })).toString('base64url') : null });
  } catch { res.status(400).json({ success: false, error: 'Tickets could not be loaded. Check the filters and retry.' }); }
});
adminTicketsRouter.get('/api/admin/tickets/blocked', async (_req, res) => {
  try { res.json({ success: true, attempts: await queryRecords('server_ticket_blocks', [], { limit: 100 }) }); }
  catch { res.status(503).json({ success: false, error: 'Blocked attempts could not be loaded.' }); }
});
adminTicketsRouter.get('/api/admin/tickets/:id', async (req, res) => {
  try {
    if (!/^[\w-]{1,128}$/.test(req.params.id)) { res.sendStatus(404); return; }
    const db = getAdminFirestore(); const snapshot = await db.collection('tickets').doc(req.params.id).get();
    if (!snapshot.exists) { res.sendStatus(404); return; }
    const privateSnapshot = await db.collection('server_ticket_private').doc(req.params.id).get();
    const messages = await queryRecords(`tickets/${req.params.id}/messages`, [], { limit: 100 });
    res.json({ success: true, ticket: { ...snapshot.data(), adminNotes: privateSnapshot.data()?.adminNotes || '' }, messages: messages.reverse(), refundNeedsAttention: privateSnapshot.data()?.refundNeedsAttention === true, refundProviderStatus: privateSnapshot.data()?.refundProviderStatus || null });
  } catch { res.status(503).json({ success: false, error: 'Ticket details could not be loaded.' }); }
});
adminTicketsRouter.post('/api/admin/tickets/:id', async (req, res) => {
  try {
    if (!/^[\w-]{1,128}$/.test(req.params.id)) { res.sendStatus(404); return; }
    res.json({ success: true, ticket: await updateAdminTicket(req.params.id, res.locals.uid, req.body) });
  } catch { res.status(400).json({ success: false, error: 'This change is unavailable. Placement requires a company reference before the 24-hour deadline. Refresh and check the status.' }); }
});
adminTicketsRouter.post('/api/admin/tickets/:id/reply', async (req, res) => {
  try {
    if (!/^[\w-]{1,128}$/.test(req.params.id)) { res.sendStatus(404); return; }
    const { message } = replySchema.parse(req.body); const db = getAdminFirestore(); const ref = db.collection('tickets').doc(req.params.id);
    const snapshot = await ref.get(); if (!snapshot.exists) { res.sendStatus(404); return; }
    const messageRef = ref.collection('messages').doc();
    await db.runTransaction(async tx => {
      const current = await tx.get(ref);
      if (!current.exists) throw new Error('Ticket unavailable.');
      const timestamp = new Date().toISOString();
      tx.create(messageRef, { id: messageRef.id, message, author: 'admin', createdAt: timestamp });
      tx.update(ref, { updatedAt: timestamp });
    });
    res.json({ success: true });
  } catch { res.status(400).json({ success: false, error: 'Reply could not be posted. Check its length and retry.' }); }
});
adminTicketsRouter.post('/api/admin/tickets/:id/test-archive', adminLimiter, async (req, res) => {
  try {
    if (!/^[\w-]{1,128}$/.test(req.params.id)) { res.sendStatus(404); return; }
    const { archived } = z.object({ archived: z.boolean(), confirmed: z.literal(true) }).strict().parse(req.body);
    const db = getAdminFirestore();
    const ref = db.collection('tickets').doc(req.params.id);
    const privateRef = db.collection('server_ticket_private').doc(req.params.id);
    await db.runTransaction(async tx => {
      const snapshot = await tx.get(ref);
      const ticket = snapshot.data() as Ticket | undefined;
      if (!ticket || ticket.type !== 'service_request') throw new Error('Service ticket unavailable.');
      if (archived && !canArchiveTestTicket(ticket)) {
        throw new Error('Only confirmed test payments or legacy refunding test records can be archived.');
      }
      if (!archived && ticket.adminTestArchived !== true) return;
      // Do not alter payment status, gateway mode, refund ID or transaction history.
      tx.update(ref, { adminTestArchived: archived });
      tx.set(privateRef, { operationsTestArchived: archived, operationsTestArchiveUpdatedAt: new Date().toISOString(), operationsTestArchiveUpdatedBy: res.locals.uid }, { merge: true });
    });
    res.json({ success: true, archived });
  } catch { res.status(409).json({ success: false, error: 'Test ticket could not be archived or restored. Verified live charges cannot be archived.' }); }
});
adminTicketsRouter.post('/api/admin/tickets/:id/refund', async (req, res) => {
  try {
    if (!/^[\w-]{1,128}$/.test(req.params.id)) { res.sendStatus(404); return; }
    const { reason } = z.object({ reason: z.string().trim().min(5).max(200), confirmed: z.literal(true) }).strict().parse(req.body);
    await refundServiceRequest(req.params.id, reason, res.locals.uid);
    res.json({ success: true });
  } catch { res.status(409).json({ success: false, error: 'Refund could not be confirmed. Refresh this ticket; the same refund will be reconciled safely.' }); }
});
