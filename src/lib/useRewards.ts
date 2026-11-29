import { useEffect, useState } from 'react';
import { defaultRewardsSettings, rewardsSettingsSchema, referralCodePattern } from './rewards';
import { paymentAuthHeaders } from './paymentAuth';
let cachedSettings: { value: typeof defaultRewardsSettings; at: number } | undefined;
let pendingSettings: Promise<typeof defaultRewardsSettings> | undefined;
function loadSettings() {
  if (cachedSettings && Date.now() - cachedSettings.at < 30000) return Promise.resolve(cachedSettings.value);
  return pendingSettings ??= fetch('/api/rewards/settings', { cache: 'no-store' }).then(async response => {
    const data = await response.json(); if (!response.ok || !data.success) throw new Error('Rewards unavailable');
    const value = rewardsSettingsSchema.parse(data.settings); cachedSettings = { value, at: Date.now() }; return value;
  }).finally(() => { pendingSettings = undefined; });
}

export function useRewardsSettings() {
  const [settings, setSettings] = useState(defaultRewardsSettings);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    void loadSettings().then(value => { if (active) { setSettings(value); setReady(true); } }).catch(() => {});
    return () => { active = false; };
  }, []);
  return { settings, ready };
}
const referralKey = 'dth:signup-referral';
export function savedReferralCode() {
  try { const fromLink = new URLSearchParams(window.location.search).get('ref'); if (fromLink && referralCodePattern.test(fromLink)) localStorage.setItem(referralKey, fromLink.toUpperCase()); return localStorage.getItem(referralKey) ?? ''; } catch { return ''; }
}
export function saveReferralCode(code: string) { try { if (code.trim()) localStorage.setItem(referralKey, code.trim().toUpperCase()); else localStorage.removeItem(referralKey); } catch {} }
export async function applySavedReferral() {
  const code = savedReferralCode(); if (!code) return;
  const response = await fetch('/api/referrals/apply', { method: 'POST', headers: { ...await paymentAuthHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error(data.error || 'Referral could not be applied.');
  saveReferralCode('');
  try { sessionStorage.removeItem('dth:referral-error'); } catch {}
  // Remove the consumed referral parameter so subsequent loads do not reapply it.
  const url = new URL(window.location.href); url.searchParams.delete('ref'); window.history.replaceState(window.history.state, '', url);
}
export function useSignupReferral(uid?: string) {
  useEffect(() => { savedReferralCode(); }, []);
  useEffect(() => { if (uid) void applySavedReferral().catch(error => { try { sessionStorage.setItem('dth:referral-error', error.message); } catch {} }); }, [uid]);
}
