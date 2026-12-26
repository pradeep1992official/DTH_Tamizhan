import { createHash } from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import type { Transaction } from 'firebase-admin/firestore';
import { getAdminFirestore } from '../middleware/auth';
import { rewardsSettingsSchema, referralMonth, referralCodePattern } from '../../src/lib/rewards';
import { prepareWalletMovement } from './wallet';
import { ReadCache } from '../utils/readCache';

const displaySettings = new ReadCache<Awaited<ReturnType<typeof readRewardsSettings>>>(30_000, 1, 60_000);
export function clearPublicRewardsSettings() { displaySettings.clear(); }
export function readPublicRewardsSettings() { return displaySettings.get('settings', readRewardsSettings); }

export const rewardHash = (s: string) => createHash('sha256').update(s).digest('hex');
export async function readRewardsSettings() {
  const snapshot = await getAdminFirestore().doc('server_rewards_settings/current').get();
  return rewardsSettingsSchema.parse(snapshot.data()?.settings ?? {});
}
export async function ensureReferralCode(uid: string) {
  const words = ['STAR', 'MOON', 'GOLD', 'BLUE', 'MINT', 'ROSE', 'JADE', 'RUBY', 'PEAR', 'LIME', 'KIWI', 'PLUM', 'DOVE', 'SWAN', 'DEER', 'LION', 'BEAR', 'WOLF', 'FROG', 'FISH', 'TREE', 'LEAF', 'PALM', 'PINE', 'RAIN', 'SNOW', 'WIND', 'WAVE', 'SAND', 'ROCK', 'LAKE', 'HILL'];
  const db = getAdminFirestore(); const owner = db.doc(`server_referral_customers/${uid}`);
  for (let attempt = 0; attempt < 64; attempt++) {
    const digest = createHash('sha256').update(`${uid}:${attempt}`).digest();
    const candidate = words[digest[0] % words.length] + [...digest.subarray(1, 5)].map(byte => String(2 + byte % 8)).join('');
    const code = await db.runTransaction(async tx => {
      const saved = await tx.get(owner); if (saved.exists) return saved.data()!.code as string;
      const ref = db.doc(`server_referral_codes/${candidate}`); const existing = await tx.get(ref);
      if (existing.exists && existing.data()?.uid !== uid) return null;
      const at = new Date().toISOString();
      if (!existing.exists) tx.create(ref, { uid, code: candidate, createdAt: at });
      tx.create(owner, { uid, code: candidate, createdAt: at }); return candidate;
    });
    if (code) return code;
  }
  throw new Error('Referral code unavailable. Please retry.');
}
export async function applyReferral(uid: string, rawCode: string) {
  const code = rawCode.trim().toUpperCase();
  if (!referralCodePattern.test(code)) throw new Error('Enter a valid referral code.');
  const account = await getAuth().getUser(uid);
  const createdAt = Date.parse(account.metadata.creationTime);
  if (!Number.isFinite(createdAt) || Date.now() - createdAt > 24 * 3600000) throw new Error('Referral codes can only be applied when creating an account.');
  const db = getAdminFirestore();
  await db.runTransaction(async tx => {
    const ref = db.doc(`server_referrals/${uid}`);
    const [owner, previous] = await Promise.all([tx.get(db.doc(`server_referral_codes/${code}`)), tx.get(ref)]);
    if (!owner.exists) throw new Error('Referral code was not found.');
    if (owner.data()!.uid === uid) throw new Error('You cannot refer yourself.');
    if (previous.exists) { if (previous.data()?.code !== code) throw new Error('A referral is already applied to this account.'); return; }
    tx.create(ref, { uid, referrerUid: owner.data()!.uid, code, recharge: 'pending', connection: 'pending', createdAt: new Date().toISOString() });
  });
}

/** Stages the reward with the service completion. Only verified Auth phone numbers qualify. */
export async function prepareReferralReward(tx: Transaction, uid: string, kind: 'recharge' | 'connection', orderId: string, testMode: boolean, now = new Date()) {
  if (testMode) return () => {};
  const db = getAdminFirestore(); const ref = db.doc(`server_referrals/${uid}`);
  const referral = (await tx.get(ref)).data();
  if (!referral || !['pending', 'awaiting_phone', 'awaiting_account', 'awaiting_wallet', 'monthly_cap'].includes(referral[kind])) return () => {};
  const settings = rewardsSettingsSchema.parse((await tx.get(db.doc('server_rewards_settings/current'))).data()?.settings ?? {});
  const event = { [`${kind}OrderId`]: orderId, [`${kind}CompletedAt`]: now.toISOString() };
  if (!settings.enabled) return () => tx.set(ref, { ...event, [kind]: 'disabled' }, { merge: true });
  let account, referrer;
  try { [account, referrer] = await Promise.all([getAuth().getUser(uid), getAuth().getUser(referral.referrerUid)]); }
  catch { return () => tx.set(ref, { ...event, [kind]: 'awaiting_account' }, { merge: true }); }
  const phone = account.phoneNumber;
  if (!phone) return () => tx.set(ref, { ...event, [kind]: 'awaiting_phone' }, { merge: true });
  if (referral.referrerUid === uid || (referrer.phoneNumber && referrer.phoneNumber === phone)) return () => tx.set(ref, { ...event, [kind]: 'blocked_self_referral' }, { merge: true });
  const claimRef = db.doc(`server_referral_phone_claims/${rewardHash(`${phone}:${kind}`)}`);
  const month = referralMonth(now); const capRef = db.doc(`server_referral_months/${rewardHash(`${referral.referrerUid}:${month}`)}`);
  const [claim, cap] = await Promise.all([tx.get(claimRef), tx.get(capRef)]);
  if (claim.exists) return () => tx.set(ref, { ...event, [kind]: 'phone_already_rewarded' }, { merge: true });
  const amountPaise = kind === 'recharge' ? settings.rechargeReferralPaise : settings.connectionReferralPaise;
  if (Number(cap.data()?.earnedPaise ?? 0) + amountPaise > settings.monthlyReferralCapPaise) return () => tx.set(ref, { ...event, [kind]: 'monthly_cap' }, { merge: true });
  if (!amountPaise) return () => tx.set(ref, { ...event, [kind]: 'disabled' }, { merge: true });
  let wallet;
  try { wallet = await prepareWalletMovement(db, tx, referral.referrerUid, { operationId: `referral:${uid}:${kind}`, type: 'credit', amountPaise, reason: kind === 'recharge' ? 'Referral: first completed recharge' : 'Referral: completed new connection', reference: orderId }, now); }
  catch { return () => tx.set(ref, { ...event, [kind]: 'awaiting_wallet' }, { merge: true }); }
  return () => {
    wallet.commit();
    tx.create(claimRef, { uid, referrerUid: referral.referrerUid, kind, orderId, createdAt: now.toISOString() });
    tx.set(capRef, { uid: referral.referrerUid, month, earnedPaise: Number(cap.data()?.earnedPaise ?? 0) + amountPaise });
    tx.set(ref, { ...event, [kind]: 'credited', [`${kind}AmountPaise`]: amountPaise, [`${kind}CreditedAt`]: now.toISOString() }, { merge: true });
  };
}
