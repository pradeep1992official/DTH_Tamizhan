import express, { Router } from 'express';
import { createHash } from 'node:crypto';
import { getStorage } from 'firebase-admin/storage';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import config from '../../firebase-applet-config.json';
import { verifyAuthToken, isCallerAdminAuthorized, getAdminFirestore } from '../middleware/auth';
import { orderCreateLimiter, adminLimiter } from '../middleware/rateLimiter';
import { technicianApplication, technicianApplicationDraft, saveTechnicianApplicationDraft, submitTechnicianApplication, reviewTechnicianApplication, updateTechnicianProfilePhoto, TechnicianError } from '../models/technicians';
import { technicianStatuses } from '../../src/lib/technicians';
import { queryRecords } from '../queries';
import { lookupTechnicianPin, PostalValidationError } from '../technicianPostal';
import { technicianJobs, acceptTechnicianJob, updateTechnicianJob, technicianEligibility } from '../models/technicianJobs';
import { dispatchEligibleTicket } from '../models/serviceDispatch';
import { parsePage } from '../models/paymentPages';
import { readTechnicianAsset } from '../technicianAssetDownload';
import { saveTechnicianPush } from '../models/technicianPush';

export const techniciansRouter = Router();
const postalLookupLimiter = rateLimit({ windowMs: 60000, limit: 120, standardHeaders: true, legacyHeaders: false, message: { success: false, error: 'Too many postal lookups. Please wait a minute and retry.' } });
const uidSchema = z.string().min(1).max(128).regex(/^[^/]+$/);
function failure(res: express.Response, error: unknown) {
  const message = error instanceof z.ZodError ? error.issues.map(issue => issue.message).join(' ') : (error instanceof TechnicianError || error instanceof PostalValidationError) ? error.message : 'Technician details are temporarily unavailable. Please retry.';
  res.status(error instanceof z.ZodError ? 400 : (error instanceof TechnicianError || error instanceof PostalValidationError) ? error.status : 503).json({ success: false, error: message });
}
techniciansRouter.use(['/api/technician', '/api/admin/technicians'], async (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  const account = await verifyAuthToken(req);
  if (!account) { res.status(401).json({ success: false, error: 'Please sign in to continue.' }); return; }
  res.locals.technicianUid = account.uid; next();
});
techniciansRouter.use('/api/admin/technicians', adminLimiter, async (req, res, next) => {
  try {
    const verdict = await isCallerAdminAuthorized(req, new Set());
    if (!verdict.authorized || !verdict.isSuperAdmin) { res.status(403).json({ success: false, error: 'Only the owner can review and activate technicians.' }); return; }
    res.locals.technicianReviewer = verdict.email; next();
  } catch (error) { failure(res, error); }
});
techniciansRouter.get('/api/technician/jobs', postalLookupLimiter, async (req, res) => {
  try {
    const mode = z.enum(['open', 'mine', 'history', 'completed']).parse(req.query.mode ?? 'open');
    res.json({ success: true, ...await technicianJobs(res.locals.technicianUid, mode, parsePage(req.query as Record<string, unknown>)) });
  } catch (error) { failure(res, error); }
});
techniciansRouter.get('/api/technician/job-notifications', postalLookupLimiter, async (_req, res) => {
  try {
    const uid = res.locals.technicianUid; const { pins } = await technicianEligibility(uid);
    const rows = await queryRecords<any>('server_technician_job_notifications', [{ field: 'technicianUid', op: 'eq', value: uid }], { limit: 20 });
    const notifications = await Promise.all(rows.map(async row => {
      const record = (await getAdminFirestore().collection('server_service_requests').doc(row.requestId).get()).data();
      if (!record || record.status !== 'requested' || !record.dispatchReady || record.queueRound !== row.round || !pins.includes(record.pinCode) || record.excludedTechnicianUids?.includes(uid) || !record.acceptBy || Date.parse(record.acceptBy) <= Date.now()) return null;
      const ticket = (await getAdminFirestore().collection('tickets').doc(record.ticketId).get()).data();
      if (!dispatchEligibleTicket(ticket, record as any)) return null;
      return { id: row.id, requestId: row.requestId, ticketNo: row.ticketNo, pinCode: row.pinCode, issueType: row.issueType, createdAt: row.createdAt };
    }));
    res.json({ success: true, notifications: notifications.filter(row => row !== null) });
  } catch (error) { failure(res, error); }
});
techniciansRouter.post('/api/technician/jobs/:id/status', orderCreateLimiter, async (req, res) => {
  try { const id = z.string().regex(/^[\w-]{1,128}$/).parse(req.params.id); res.json({ success: true, job: await updateTechnicianJob(res.locals.technicianUid, id, req.body) }); } catch (error) { failure(res, error); }
});
techniciansRouter.post('/api/technician/push', orderCreateLimiter, async (req, res) => {
  try { await saveTechnicianPush(res.locals.technicianUid, req.body); res.json({ success: true }); } catch (error) { failure(res, error); }
});
techniciansRouter.delete('/api/technician/push', orderCreateLimiter, async (req, res) => {
  try { await saveTechnicianPush(res.locals.technicianUid, req.body, true); res.json({ success: true }); } catch (error) { failure(res, error); }
});
techniciansRouter.post('/api/technician/jobs/:id/accept', orderCreateLimiter, async (req, res) => {
  try {
    const id = z.string().regex(/^[\w-]{1,128}$/).parse(req.params.id); z.object({}).strict().parse(req.body);
    res.json({ success: true, job: await acceptTechnicianJob(res.locals.technicianUid, id) });
  } catch (error) { failure(res, error); }
});
techniciansRouter.get('/api/technician/pincodes/:pin', postalLookupLimiter, async (req, res) => {
  try { res.json({ success: true, area: await lookupTechnicianPin(String(req.params.pin)) }); } catch (error) { failure(res, error); }
});
techniciansRouter.get('/api/technician/application', async (_req, res) => {
  try { res.json({ success: true, application: await technicianApplication(res.locals.technicianUid) }); } catch (error) { failure(res, error); }
});
techniciansRouter.post('/api/technician/application', orderCreateLimiter, async (req, res) => {
  try { res.json({ success: true, application: await submitTechnicianApplication(res.locals.technicianUid, req.body) }); } catch (error) { failure(res, error); }
});
techniciansRouter.get('/api/technician/application/draft', async (_req, res) => {
  try { res.json({ success: true, draft: await technicianApplicationDraft(res.locals.technicianUid) }); } catch (error) { failure(res, error); }
});
techniciansRouter.post('/api/technician/application/draft', orderCreateLimiter, async (req, res) => {
  try {
    await saveTechnicianApplicationDraft(res.locals.technicianUid, req.body);
    res.json({ success: true });
  } catch (error) { failure(res, error); }
});
techniciansRouter.post('/api/technician/profile/photo', orderCreateLimiter, async (req, res) => {
  try {
    const { photoAssetId } = z.object({ photoAssetId: z.string().regex(/^[a-f0-9]{64}$/) }).strict().parse(req.body);
    res.json({ success: true, photoAssetId: await updateTechnicianProfilePhoto(res.locals.technicianUid, photoAssetId) });
  } catch (error) { failure(res, error); }
});
export function validTechnicianAsset(bytes: Buffer, mime: string, kind: 'identity-front' | 'identity-back' | 'profile' | 'toolkit') {
  if (!bytes.length || bytes.length > (kind === 'profile' ? 2 : 5) * 1024 * 1024) return false;
  if (mime === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if (mime === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  return kind.startsWith('identity-') && mime === 'application/pdf' && bytes.toString('ascii', 0, 5) === '%PDF-';
}
techniciansRouter.post('/api/technician/assets/:kind', orderCreateLimiter, express.raw({ type: 'application/octet-stream', limit: '5mb' }), async (req, res) => {
  try {
    const kind = z.enum(['identity-front', 'identity-back', 'profile', 'toolkit']).parse(req.params.kind); const mime = z.enum(['image/png', 'image/jpeg', 'application/pdf']).parse(req.query.mime);
    if (!Buffer.isBuffer(req.body) || !validTechnicianAsset(req.body, mime, kind)) throw new TechnicianError('Upload a JPG or PNG: profile photo up to 2 MB, toolkit photo up to 5 MB. ID documents also accept PDF up to 5 MB.', 400);
    const uid = res.locals.technicianUid; const db = getAdminFirestore(); const at = new Date().toISOString();
    const id = createHash('sha256').update(uid).update(kind).update(req.body).digest('hex');
    const path = `technician-private/${uid}/${id}`;
    await db.runTransaction(async tx => {
      const ref = db.doc(`server_technician_upload_limits/${uid}_${at.slice(0, 10)}`); const counter = (await tx.get(ref)).data();
      if (Number(counter?.count ?? 0) >= 20) throw new TechnicianError('Upload limit reached. Please try again tomorrow.', 429);
      tx.set(ref, { count: Number(counter?.count ?? 0) + 1 });
    });
    await getStorage().bucket(config.storageBucket).file(path).save(req.body, { resumable: false, contentType: mime, metadata: { cacheControl: 'private,no-store' } });
    await db.doc(`server_technician_assets/${id}`).set({ uid, kind, path, mime, size: req.body.length, createdAt: at });
    res.json({ success: true, assetId: id });
  } catch (error) { failure(res, error); }
});
techniciansRouter.get('/api/technician/assets/:id', async (req, res) => {
  try {
    const id = z.string().regex(/^[a-f0-9]{64}$/).parse(req.params.id);
    const asset = (await getAdminFirestore().doc(`server_technician_assets/${id}`).get()).data();
    if (!asset) throw new TechnicianError('Document not found.', 404);
    if (asset.uid !== res.locals.technicianUid) {
      const verdict = await isCallerAdminAuthorized(req, new Set());
      if (!verdict.authorized || !verdict.isSuperAdmin) throw new TechnicianError('Document not found.', 404);
    }
    const bytes = await readTechnicianAsset(asset.path);
    res.setHeader('Content-Type', asset.mime); res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="technician-${asset.kind}.${asset.mime === 'application/pdf' ? 'pdf' : asset.mime === 'image/png' ? 'png' : 'jpg'}"`);
    res.send(bytes);
  } catch (error) { failure(res, error); }
});
techniciansRouter.get('/api/admin/technicians', async (req, res) => {
  try {
    const status = req.query.status === undefined || req.query.status === 'all' ? undefined : z.enum(technicianStatuses).parse(req.query.status);
    const cursor = req.query.cursor === undefined ? undefined : z.object({ time: z.iso.datetime(), id: uidSchema }).strict().parse(JSON.parse(Buffer.from(z.string().max(512).parse(req.query.cursor), 'base64url').toString()));
    const rows = await queryRecords<any>('server_technician_applications', status ? [{ field: 'status', op: 'eq', value: status }] : [], { limit: 26, cursor, idField: 'uid' });
    const applications = rows.slice(0, 25).map(({ uid, name, phone, city, pincodes, status, revision, createdAt, submittedAt }: any) => ({ uid, name, phone, city, pincodes, status, revision, createdAt, submittedAt })); const last = applications.at(-1);
    res.json({ success: true, applications, nextCursor: rows.length > 25 && last ? Buffer.from(JSON.stringify({ time: last.createdAt, id: last.uid })).toString('base64url') : null });
  } catch (error) { failure(res, error); }
});
techniciansRouter.get('/api/admin/technicians/:uid', async (req, res) => {
  try { const application = await technicianApplication(uidSchema.parse(req.params.uid)); if (!application) throw new TechnicianError('Application not found.', 404); res.json({ success: true, application }); } catch (error) { failure(res, error); }
});
techniciansRouter.post('/api/admin/technicians/:uid/review', async (req, res) => {
  try { res.json({ success: true, application: await reviewTechnicianApplication(uidSchema.parse(req.params.uid), res.locals.technicianReviewer, req.body) }); } catch (error) { failure(res, error); }
});
