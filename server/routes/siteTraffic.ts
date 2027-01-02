import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { isCallerAdminAuthorized } from '../middleware/auth';
import { APPROVED_ADMIN_EMAILS } from '../models/store';
import { forwardAsyncErrors } from '../asyncRoutes';
import { recordTraffic, siteTrafficReport, trafficEventSchema } from '../models/siteTraffic';

export const siteTrafficRouter = Router();
const limiter = rateLimit({ windowMs: 60000, max: 30, standardHeaders: true, legacyHeaders: false });
siteTrafficRouter.post('/api/site-traffic', limiter, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  // No analytics writes from cross-site requests or conventional crawlers.
  if (req.get('sec-fetch-site') && req.get('sec-fetch-site') !== 'same-origin') { res.sendStatus(204); return; }
  if (!req.is('application/json') || /bot|crawler|spider|headless|curl|preview/i.test(req.get('user-agent') || '')) { res.sendStatus(204); return; }
  if (process.env.NODE_ENV === 'production' && !['https://dthtamizhan.in', 'https://www.dthtamizhan.in'].includes(req.get('origin') || '')) { res.sendStatus(204); return; }
  const parsed = trafficEventSchema.safeParse(req.body);
  if (!parsed.success) { res.sendStatus(400); return; }
  recordTraffic(parsed.data);
  res.sendStatus(204);
});
siteTrafficRouter.get('/api/admin/site-traffic', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const verdict = await isCallerAdminAuthorized(req, APPROVED_ADMIN_EMAILS);
  if (!verdict.authorized) { res.status(403).json({ success: false }); return; }
  try { res.json({ success: true, ...await siteTrafficReport() }); }
  catch { res.status(503).json({ success: false, error: 'Traffic metrics are unavailable. Try again shortly.' }); }
});
forwardAsyncErrors(siteTrafficRouter);
