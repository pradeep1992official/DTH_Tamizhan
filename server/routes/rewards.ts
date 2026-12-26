import { Router } from 'express';
import { forwardAsyncErrors } from '../asyncRoutes';
import { z } from 'zod';
import { getAdminFirestore, isCallerAdminAuthorized, verifyAuthToken } from '../middleware/auth';
import { orderCreateLimiter, adminLimiter } from '../middleware/rateLimiter';
import { applyReferral, ensureReferralCode, readRewardsSettings, readPublicRewardsSettings, clearPublicRewardsSettings, prepareReferralReward } from '../models/rewards';
import { rewardsSettingsSchema } from '../../src/lib/rewards';
import { queryRecords } from '../queries';
import { collections, paymentKey } from '../persistence';
import { getAuth } from 'firebase-admin/auth';
import { getWallet, prepareWalletMovement } from '../models/wallet';
import { logServerError, setRetryAfterForResourceExhaustion } from '../errorDiagnostics';

export const rewardsRouter = Router();
rewardsRouter.get('/api/rewards/settings', async (_req, res) => {
  try {
    const settings = await readPublicRewardsSettings();
    res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=30');
    res.json({ success: true, settings });
  } catch (error) { logServerError('GET /api/rewards/settings', error); setRetryAfterForResourceExhaustion(error, res); res.setHeader('Cache-Control', 'no-store'); res.status(503).json({ success: false, error: 'Rewards are temporarily unavailable.' }); }
});
rewardsRouter.use('/api/referrals', orderCreateLimiter, async (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store'); const caller = await verifyAuthToken(req);
  if (!caller) { res.status(401).json({ success: false }); return; } res.locals.rewardUid = caller.uid; next();
});
rewardsRouter.get('/api/referrals', async (_req, res) => {
  try {
    const uid = res.locals.rewardUid; const code = await ensureReferralCode(uid);
    const [referral, invited] = await Promise.all([getAdminFirestore().doc(`server_referrals/${uid}`).get(), queryRecords<any>('server_referrals', [{ field: 'referrerUid', op: 'eq', value: uid }], { limit: 50, idField: 'uid' })]);
    res.json({ success: true, code, applied: referral.exists ? { code: referral.data()?.code, recharge: referral.data()?.recharge, connection: referral.data()?.connection } : null,
      invited: invited.map(row => ({ id: row.uid, recharge: row.recharge, connection: row.connection, createdAt: row.createdAt, rechargeAmountPaise: row.rechargeAmountPaise ?? 0, connectionAmountPaise: row.connectionAmountPaise ?? 0 })) });
  } catch { res.status(503).json({ success: false, error: 'Referral details are temporarily unavailable.' }); }
});
rewardsRouter.post('/api/referrals/apply', async (req, res) => {
  try { const { code } = z.object({ code: z.string().min(1).max(30) }).strict().parse(req.body); await applyReferral(res.locals.rewardUid, code); res.json({ success: true }); }
  catch (error) { res.status(400).json({ success: false, error: error instanceof z.ZodError ? 'Enter a valid referral code.' : error instanceof Error ? error.message : 'Referral could not be applied.' }); }
});
rewardsRouter.use('/api/admin/rewards', adminLimiter, async (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const verdict = await isCallerAdminAuthorized(req, new Set());
    if (!verdict.authorized) { res.status(403).json({ success: false }); return; }
    res.locals.rewardActor = verdict.email; next();
  } catch { res.status(503).json({ success: false }); }
});
rewardsRouter.get('/api/admin/rewards', async (req, res) => {
  try {
    const cursor = typeof req.query.cursor === 'string' && req.query.cursor.length <= 512 ? JSON.parse(Buffer.from(req.query.cursor, 'base64url').toString()) : undefined;
    if (cursor && (typeof cursor.time !== 'string' || typeof cursor.id !== 'string')) throw new Error('Invalid cursor');
    const [settings, rows] = await Promise.all([readRewardsSettings(), queryRecords<any>('server_referrals', [], { limit: 51, cursor, idField: 'uid' })]);
    const referrals = rows.slice(0, 50); const last = referrals.at(-1);
    res.json({ success: true, settings, referrals, nextCursor: rows.length > 50 && last ? Buffer.from(JSON.stringify({ time: last.createdAt, id: last.uid })).toString('base64url') : null });
  } catch { res.status(503).json({ success: false, error: 'Rewards could not be loaded.' }); }
});
rewardsRouter.post('/api/admin/rewards/settings', async (req, res) => {
  try {
    const settings = rewardsSettingsSchema.parse(req.body); const db = getAdminFirestore();
    await db.runTransaction(async tx => {
      const ref = db.doc('server_rewards_settings/current'); const previous = await tx.get(ref);
      const at = new Date().toISOString(); tx.set(ref, { settings, updatedAt: at, by: res.locals.rewardActor });
      tx.create(db.collection('server_rewards_audit').doc(), { previous: previous.data()?.settings ?? null, settings, by: res.locals.rewardActor, at });
    });
    clearPublicRewardsSettings();
    res.json({ success: true, settings });
  } catch { res.status(400).json({ success: false, error: 'Check the reward amounts and retry.' }); }
});
rewardsRouter.get('/api/admin/rewards/wallet', async (req, res) => {
  try {
    const account = z.string().trim().min(1).max(254).parse(req.query.account);
    const customer = account.includes('@') ? await getAuth().getUserByEmail(account) : await getAuth().getUser(account);
    const cursor = req.query.cursor === undefined ? undefined : z.string().max(512).parse(req.query.cursor);
    res.json({ success: true, customer: { uid: customer.uid, displayName: customer.displayName ?? '', email: customer.email ?? '' }, wallet: await getWallet(customer.uid, cursor) });
  } catch { res.status(400).json({ success: false, error: 'Customer wallet could not be loaded. Check the email or UID.' }); }
});
rewardsRouter.post('/api/admin/rewards/wallet/adjust', async (req, res) => {
  try {
    const value = z.object({ uid: z.string().min(1).max(128).regex(/^[^/]+$/), type: z.enum(['credit', 'debit']), amountPaise: z.number().int().positive().max(10000000), reason: z.string().trim().min(5).max(160), idempotencyKey: z.string().uuid() }).strict().parse(req.body);
    await getAuth().getUser(value.uid); const db = getAdminFirestore();
    await db.runTransaction(async tx => {
      const wallet = await prepareWalletMovement(db, tx, value.uid, { operationId: `admin-adjustment:${value.idempotencyKey}`, type: value.type, amountPaise: value.amountPaise, reason: value.reason, reference: `admin:${res.locals.rewardActor}` });
      wallet.commit();
    }); res.json({ success: true });
  } catch (error) { res.status(409).json({ success: false, error: error instanceof Error && /INSUFFICIENT|IDEMPOTENCY/.test(error.message) ? error.message : 'Check the amount and reason. Wallet adjustment was not confirmed.' }); }
});
rewardsRouter.post('/api/admin/rewards/retry', async (req, res) => {
  try {
    const { uid, kind } = z.object({ uid: z.string().min(1).max(128).regex(/^[^/]+$/), kind: z.enum(['recharge', 'connection']) }).strict().parse(req.body);
    const db = getAdminFirestore();
    await db.runTransaction(async tx => {
      const referral = (await tx.get(db.doc(`server_referrals/${uid}`))).data(); const id = referral?.[`${kind}OrderId`];
      if (!id || typeof id !== 'string' || id.includes('/')) throw new Error('No completed service to retry.');
      const order = (await tx.get(db.doc(kind === 'connection' ? `newConnectionOrders/${id}` : `${collections.recharges}/${paymentKey(id, false)}`))).data();
      if (!order || (kind === 'connection' ? order.uid !== uid || order.status !== 'installed' : order.user_id !== uid || order.rechargeStatus !== 'completed')) throw new Error('Completed service required.');
      const commit = await prepareReferralReward(tx, uid, kind, id, order.testMode === true); commit();
    }); res.json({ success: true });
  } catch (error) { res.status(409).json({ success: false, error: error instanceof Error ? error.message : 'Reward could not be retried.' }); }
});
forwardAsyncErrors(rewardsRouter);
