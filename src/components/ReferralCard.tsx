import { useEffect, useState } from 'react';
import { LinkSimple } from '@phosphor-icons/react';
import type { Language } from '../types';
import { paymentAuthHeaders } from '../lib/paymentAuth';
import { useRewardsSettings } from '../lib/useRewards';

export function ReferralCard({ uid, lang }: { uid: string; lang: Language }) {
  const ta = lang === 'ta'; const { settings } = useRewardsSettings();
  const [data, setData] = useState<any>(null); const [notice, setNotice] = useState('');
  const money = (n: number) => new Intl.NumberFormat(ta ? 'ta-IN' : 'en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n / 100);
  async function load(signal?: AbortSignal) {
    try { const response = await fetch('/api/referrals', { headers: await paymentAuthHeaders(), cache: 'no-store', signal }); const result = await response.json(); if (!response.ok || !result.success) throw new Error(); if (!signal?.aborted) setData(result); }
    catch { if (!signal?.aborted) setNotice(ta ? 'பரிந்துரை விவரங்களை ஏற்ற முடியவில்லை.' : 'Could not load referral details. Please retry.'); }
  }
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [uid]);
  const status = (s: string) => ({ awaiting_account: ta ? 'கணக்கு சரிபார்ப்பு நிலுவையில் உள்ளது' : 'Account check pending', awaiting_wallet: ta ? 'வாலட் சேர்ப்பு நிலுவையில் உள்ளது' : 'Wallet credit pending', disabled: ta ? 'வெகுமதிகள் இடைநிறுத்தப்பட்டுள்ளன' : 'Rewards paused', pending: ta ? 'சேவை முடிவுக்குக் காத்திருக்கிறது' : 'Pending completion', credited: ta ? 'வாலட்டில் சேர்க்கப்பட்டது' : 'Credited to wallet', awaiting_phone: ta ? 'தொலைபேசி சரிபார்ப்பு தேவை' : 'Phone verification needed', monthly_cap: ta ? 'மாத வரம்பை எட்டியது' : 'Monthly limit reached', blocked_self_referral: ta ? 'சுய பரிந்துரை அனுமதியில்லை' : 'Self-referral blocked', phone_already_rewarded: ta ? 'ஏற்கெனவே வழங்கப்பட்டது' : 'Phone already rewarded' }[s] || s);
  return <section className="account-card referral-card"><h2>{ta ? 'நண்பர்களைப் பரிந்துரைக்கவும்' : 'Refer friends, earn rewards'}</h2>
    <p>{!settings.enabled ? (ta ? 'பரிந்துரை வெகுமதிகள் தற்போது இடைநிறுத்தப்பட்டுள்ளன.' : 'Referral rewards are currently paused.') : ta ? `முதல் ரீசார்ஜுக்கு ${money(settings.rechargeReferralPaise)}, புதிய இணைப்புக்கு ${money(settings.connectionReferralPaise)}. சேவை முடிந்த பிறகு வாலட்டில் சேரும்.` : `Earn ${money(settings.rechargeReferralPaise)} for their first recharge and ${money(settings.connectionReferralPaise)} for a new connection, after completion.`}</p>
    {data && <><div className="referral-share-row"><label>{ta ? 'உங்கள் பரிந்துரை குறியீடு' : 'Your referral code'}<input readOnly value={data.code} className="referral-code" onFocus={e => e.currentTarget.select()} /></label><div className="account-actions"><button className="referral-copy-icon" type="button" title={ta ? 'இணைப்பை நகலெடு' : 'Copy referral link'} aria-label={ta ? 'இணைப்பை நகலெடு' : 'Copy referral link'} onClick={async () => { try { await navigator.clipboard.writeText(`${window.location.origin}/?ref=${data.code}`); setNotice(ta ? 'இணைப்பு நகலெடுக்கப்பட்டது.' : 'Referral link copied.'); } catch { setNotice(ta ? 'குறியீட்டை நகலெடுக்கவும்.' : 'Select and copy your referral code.'); } }}><LinkSimple size={20} aria-hidden="true" /></button></div></div>
    {data.applied && <p>{ta ? 'பயன்படுத்திய குறியீடு' : 'Applied code'}: <strong>{data.applied.code}</strong></p>}
    {data.invited.length > 0 && <ul className="account-boxes">{data.invited.map((invite: any, index: number) => <li key={invite.id}><span><strong>{ta ? 'பரிந்துரை' : 'Referral'} {index + 1}</strong><small>{ta ? 'ரீசார்ஜ்' : 'Recharge'}: {status(invite.recharge)}</small><small>{ta ? 'புதிய இணைப்பு' : 'Connection'}: {status(invite.connection)}</small></span></li>)}</ul>}</>}
    {notice && <p role="status">{notice}</p>}{!data && <button type="button" className="account-text-link" onClick={() => void load()}>{ta ? 'மீண்டும் முயல்க' : 'Retry'}</button>}
  </section>;
}
