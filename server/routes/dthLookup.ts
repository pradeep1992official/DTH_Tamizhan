import { rechargeGuard } from '../rechargeFeature';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { isCallerAdminAuthorized, verifyAuthToken } from '../middleware/auth';
import { forwardAsyncErrors } from '../asyncRoutes';
import { customerLookupInput, adminDthLookupInput } from '../../src/lib/dthLookup';
import { dthLookupConfigured, dthLookupProviders, lookupDth } from '../models/dthLookup';
import { customerDthLookup, LookupLimitError, rememberVerifiedCustomerLookup } from '../models/customerDthLookup';
import { ticketProtection } from '../middleware/ticketProtection';
import { getAdminFirestore } from '../middleware/auth';
import { usesFirestore } from '../persistence';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { refreshAdminCustomerRenewal, ManualRenewalError } from '../models/adminCustomerRenewal';

export const dthLookupRouter = Router();
function normalizeLookupDate(value?: string): string | undefined {
  if (!value) return undefined;
  const text = value.trim();
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|[T\s])/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  const dmy = text.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  const date = new Date(text);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : undefined;
}
export async function persistLookupConnection(uid: string, operator: string, subscriberId: string, details: Record<string, string>) {
  if (!usesFirestore()) return;
  const nextRechargeDate = normalizeLookupDate(details.next_recharge_date);
  if (!nextRechargeDate) return;
  const db = getAdminFirestore();
  const snapshot = await db.collection('dth_connections').where('user_id', '==', uid).get();
  const operatorId = operator === 'videocon_d2h' ? 'd2h' : operator;
  const optionalDetails = Object.fromEntries(Object.entries({
    balance: details.balance?.trim() && Number.isFinite(Number(details.balance)) ? Number(details.balance) : undefined,
    customerName: details.name || undefined,
    registeredMobile: details.registered_mobile || undefined,
    packName: details.plan || undefined,
  }).filter(([, value]) => value !== undefined));
  const matching = snapshot.docs.find(doc => {
    const connection = doc.data();
    return connection.operator === operatorId && String(connection.smartCardNumber || '') === subscriberId;
  });
  const operatorNames: Record<string, string> = { sun_direct: 'Sun Direct', tata_play: 'Tata Play', airtel_dth: 'Airtel DTH', dish_tv: 'Dish TV', d2h: 'D2H' };
  if (matching) {
    await matching.ref.set({
      nextRechargeDate,
      expiryDate: nextRechargeDate,
      ...optionalDetails,
    }, { merge: true });
    return;
  }
  await db.collection('dth_connections').doc(`conn-${randomUUID()}`).set({
    user_id: uid,
    operator: operatorId,
    operatorName: operatorNames[operatorId] || operatorId,
    smartCardNumber: subscriberId,
    nickname: `${operatorNames[operatorId] || 'DTH'} Box`,
    ...optionalDetails,
    nextRechargeDate,
    expiryDate: nextRechargeDate,
    createdAt: new Date().toISOString(),
  });
}
dthLookupRouter.use(rechargeGuard);
dthLookupRouter.use('/api/admin/dth-lookup', async (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const account = await verifyAuthToken(req);
    if (!account) { res.status(401).json({ success: false, error: 'Please sign in.' }); return; }
    if (!(await isCallerAdminAuthorized(req, new Set())).authorized) { res.status(403).json({ success: false, error: 'Administrator access required.' }); return; }
    res.locals.lookupUid = account.uid;
    next();
  } catch { res.status(503).json({ success: false, error: 'Admin access could not be verified.' }); }
});
dthLookupRouter.get('/api/admin/dth-lookup/config', (_req, res) => { res.json({ success: true, configured: dthLookupConfigured(), providers: dthLookupProviders() }); });
const limiter = rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: true, legacyHeaders: false, message: { success: false, error: 'Wait a minute before another test.' } });
dthLookupRouter.post('/api/admin/dth-lookup/test', limiter, async (req, res) => {
  const parsed = adminDthLookupInput.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ success: false, error: 'Choose an operator and enter a 9–13 digit subscriber ID.' }); return; }
  if (parsed.data.mode === 'live' && !parsed.data.consent) { res.status(400).json({ success: false, error: 'Confirm permission and lookup charges.' }); return; }
  if (parsed.data.mode === 'live' && !dthLookupProviders().some(provider => provider.ready && (parsed.data.provider === 'auto' || provider.id === parsed.data.provider))) { res.status(503).json({ success: false, error: 'Configure the selected lookup provider on the server and restart.' }); return; }
  try { const { provider, ...input } = parsed.data; const result = await lookupDth(input, provider); rememberVerifiedCustomerLookup(res.locals.lookupUid, input, result); res.json(result); }
  catch { res.status(502).json({ success: false, error: 'Lookup unavailable. Check provider request history before retrying.' }); }
});
const manualRenewalInput = z.object({ customerId: z.string().max(100), consent: z.literal(true) }).strict();
dthLookupRouter.post('/api/admin/dth-lookup/refresh-renewal', limiter, async (req, res) => {
  const parsed = manualRenewalInput.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ success: false, error: 'Confirm customer permission and lookup charges.' }); return; }
  try { res.json({ success: true, ...await refreshAdminCustomerRenewal(parsed.data.customerId) }); }
  catch (error) {
    res.status(error instanceof ManualRenewalError ? error.status : 503).json({
      success: false, error: error instanceof ManualRenewalError ? error.message : 'Date refresh unavailable. Check provider history before retrying. Existing date unchanged.',
    });
  }
});
const customerEnabled = () => dthLookupConfigured() && process.env.DTH_CUSTOMER_LOOKUP_ENABLED !== 'false';
dthLookupRouter.get('/api/dth-lookup/config', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store'); res.json({ enabled: customerEnabled() });
});
dthLookupRouter.post('/api/dth-lookup', async (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  const account = await verifyAuthToken(req);
  if (!account) { res.status(401).json({ success: false, error: 'Sign in to check your DTH details.' }); return; }
  res.locals.uid = account.uid; next();
}, ticketProtection, async (req, res) => {
  const parsed = customerLookupInput.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ success: false, error: 'Confirm permission and enter a valid operator and subscriber ID.' }); return; }
  if (!customerEnabled()) { res.status(503).json({ success: false, error: 'Details check is unavailable. You can continue manually.' }); return; }
  try {
    const result = await customerDthLookup(res.locals.uid, parsed.data);
    if (result.success && result.details) {
      try { await persistLookupConnection(res.locals.uid, parsed.data.operator, parsed.data.subscriberId, result.details); }
      catch { console.warn('[dth-lookup] Verified details could not be saved to the connection.'); }
    }
    res.json(result);
  }
  catch (error) { res.status(error instanceof LookupLimitError ? 429 : 503).json({ success: false, error: error instanceof LookupLimitError ? error.message : 'Details check is unavailable. You can continue manually.' }); }
});
forwardAsyncErrors(dthLookupRouter);
