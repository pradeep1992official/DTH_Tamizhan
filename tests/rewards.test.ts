import { beforeEach, expect, it, vi } from 'vitest';
import { defaultRewardsSettings, rechargeDiscountPaise, referralMonth } from '../src/lib/rewards';
import { applyBookingWallet } from '../src/lib/newConnectionPricing';
const fixture = vi.hoisted(() => ({ records: new Map<string, any>(), users: new Map<string, any>(), tail: Promise.resolve() }));
const ref = (path: string): any => ({ path, collection: (name: string) => ({ doc: (id: string) => ref(`${path}/${name}/${id}`) }) });
const db: any = { doc: ref };
vi.mock('../server/middleware/auth', () => ({ getAdminFirestore: () => db }));
vi.mock('firebase-admin/auth', () => ({ getAuth: () => ({ getUser: async (uid: string) => { if (!fixture.users.has(uid)) throw new Error('User not found'); return fixture.users.get(uid); } }) }));
import { applyReferral, ensureReferralCode, prepareReferralReward } from '../server/models/rewards';
db.runTransaction = (action: any) => {
  const operation = fixture.tail.then(async () => {
    const writes: (() => void)[] = []; let writing = false;
    const tx: any = {
      get: async (r: any) => { if (writing) throw new Error('Read after write'); const value = fixture.records.get(r.path); return { exists: value !== undefined, data: () => structuredClone(value) }; },
      create: (r: any, value: any) => { writing = true; writes.push(() => { if (fixture.records.has(r.path)) throw new Error('Duplicate'); fixture.records.set(r.path, structuredClone(value)); }); },
      set: (r: any, value: any, options?: any) => { writing = true; writes.push(() => fixture.records.set(r.path, options?.merge ? { ...fixture.records.get(r.path), ...structuredClone(value) } : structuredClone(value))); },
    };
    const result = await action(tx); writes.forEach(write => write()); return result;
  }); fixture.tail = operation.then(() => {}, () => {}); return operation;
};
beforeEach(() => {
  fixture.records.clear(); fixture.users.clear(); fixture.tail = Promise.resolve();
  fixture.users.set('referrer', { phoneNumber: '+919000000001', metadata: { creationTime: new Date().toISOString() } });
  fixture.users.set('customer', { phoneNumber: '+919000000002', metadata: { creationTime: new Date().toISOString() } });
  fixture.records.set('server_referrals/customer', { uid: 'customer', referrerUid: 'referrer', recharge: 'pending', connection: 'pending' });
});
async function reward(uid = 'customer', kind: 'recharge' | 'connection' = 'recharge', testMode = false) {
  await db.runTransaction(async (tx: any) => { const commit = await prepareReferralReward(tx, uid, kind, `order-${uid}-${kind}`, testMode, new Date('2026-11-30T12:00:00Z')); commit(); });
}
it('awards both rewards once, only when invoked by completion, without read-after-write errors', async () => {
  expect(fixture.records.has('server_wallets/referrer')).toBe(false);
  await reward(); await reward(); await reward('customer', 'connection'); await reward('customer', 'connection');
  expect(fixture.records.get('server_wallets/referrer').balancePaise).toBe(12000);
  expect([...fixture.records.keys()].filter(key => key.includes('/entries/'))).toHaveLength(2);
  expect(fixture.records.get('server_referrals/customer')).toMatchObject({ recharge: 'credited', connection: 'credited' });
});
it('leaves test services uncredited and holds unverified phones pending', async () => {
  await reward('customer', 'recharge', true); expect(fixture.records.has('server_wallets/referrer')).toBe(false);
  fixture.users.get('customer').phoneNumber = undefined; await reward();
  expect(fixture.records.get('server_referrals/customer').recharge).toBe('awaiting_phone');
  fixture.users.get('customer').phoneNumber = '+919000000002'; await reward();
  expect(fixture.records.get('server_wallets/referrer').balancePaise).toBe(2000);
});
it('blocks self-referrals using verified phone identity', async () => {
  fixture.users.get('customer').phoneNumber = fixture.users.get('referrer').phoneNumber;
  await reward(); expect(fixture.records.get('server_referrals/customer').recharge).toBe('blocked_self_referral');
  expect(fixture.records.has('server_wallets/referrer')).toBe(false);
});
it('permits each kind once per phone across multiple accounts', async () => {
  await reward();
  fixture.users.set('second', fixture.users.get('customer'));
  fixture.records.set('server_referrals/second', { uid: 'second', referrerUid: 'referrer', recharge: 'pending', connection: 'pending' });
  await reward('second'); expect(fixture.records.get('server_referrals/second').recharge).toBe('phone_already_rewarded');
  await reward('second', 'connection'); expect(fixture.records.get('server_wallets/referrer').balancePaise).toBe(12000);
});
it('serializes concurrent awards against the monthly cap', async () => {
  fixture.records.set('server_rewards_settings/current', { settings: { ...defaultRewardsSettings, monthlyReferralCapPaise: 10000 } });
  fixture.users.set('second', { phoneNumber: '+919000000003' });
  fixture.records.set('server_referrals/second', { uid: 'second', referrerUid: 'referrer', recharge: 'pending', connection: 'pending' });
  await Promise.all([reward('customer', 'connection'), reward('second', 'connection')]);
  expect(fixture.records.get('server_wallets/referrer').balancePaise).toBe(10000);
  expect(fixture.records.get('server_referrals/second').connection).toBe('monthly_cap');
});
it('assigns a stable referral code and makes signup attribution immutable', async () => {
  fixture.records.delete('server_referrals/customer'); const code = await ensureReferralCode('referrer');
  expect(code).toMatch(/^[A-Z]{4}[2-9]{4}$/);
  expect(await ensureReferralCode('referrer')).toBe(code);
  await applyReferral('customer', code); await applyReferral('customer', code);
  expect(fixture.records.get('server_referrals/customer')).toMatchObject({ recharge: 'pending', connection: 'pending', code });
  await expect(applyReferral('referrer', code)).rejects.toThrow('yourself');
});
it('rejects referral attribution for established accounts', async () => {
  fixture.users.get('customer').metadata.creationTime = '2020-01-01T00:00:00Z';
  await expect(applyReferral('customer', 'DT000000000000')).rejects.toThrow('creating an account');
});
it('rejects an invalid referral code without attributing or crediting the customer', async () => {
  fixture.records.delete('server_referrals/customer');
  await expect(applyReferral('customer', 'STAR9999')).rejects.toThrow('not found');
  expect(fixture.records.has('server_referrals/customer')).toBe(false);
  expect(fixture.records.has('server_wallets/referrer')).toBe(false);
});
it('keeps old shared referral codes working and resolves short-code collisions without reassigning an owner', async () => {
  fixture.records.delete('server_referrals/customer');
  const first = await ensureReferralCode('referrer');
  fixture.records.delete('server_referral_customers/referrer');
  fixture.records.set(`server_referral_codes/${first}`, { uid: 'another-owner' });
  const replacement = await ensureReferralCode('referrer'); expect(replacement).not.toBe(first);
  expect(fixture.records.get(`server_referral_codes/${first}`).uid).toBe('another-owner');
  fixture.records.set('server_referral_codes/DT123456ABCDEF', { uid: 'referrer' });
  await applyReferral('customer', 'dt123456abcdef');
  expect(fixture.records.get('server_referrals/customer').referrerUid).toBe('referrer');
});
it('calculates discounts for exact 6/12-month terms, preserves face value and never discounts custom terms', () => {
  expect(rechargeDiscountPaise(6, 100000)).toBe(3000); expect(rechargeDiscountPaise(12, 200000)).toBe(6000);
  expect(rechargeDiscountPaise(3, 100000)).toBe(0); expect(rechargeDiscountPaise(12, 1000)).toBe(1000);
  expect(rechargeDiscountPaise(12, 100000, { ...defaultRewardsSettings, enabled: false })).toBe(0);
  expect(referralMonth(new Date('2026-11-30T19:00:00Z'))).toBe('2026-12');
});
it('allows 100% booking wallet coverage and rejects excess or fractional paise', () => {
  const quote: any = { priceBreakdown: { total: 900 }, amountDueNow: 500, balanceAtInstallation: 400, advanceMode: 'partial' };
  expect(applyBookingWallet(quote, 90000)).toMatchObject({ amountDueNow: 0, balanceAtInstallation: 0, walletApplied: 900 });
  expect(applyBookingWallet(quote, 10000)).toMatchObject({ amountDueNow: 400, balanceAtInstallation: 400, walletApplied: 100 });
  expect(() => applyBookingWallet(quote, 90001)).toThrow(); expect(() => applyBookingWallet(quote, 1.5)).toThrow();
});
