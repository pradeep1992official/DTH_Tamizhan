import { useEffect, useState } from 'react';
import { defaultRewardsSettings, rewardsSettingsSchema, referralCodePattern } from './rewards';
import { paymentAuthHeaders } from './paymentAuth';
import { notifyCatalogChanged, subscribeCatalogRefresh } from './catalogRefresh';
let cachedSettings: { value: typeof defaultRewardsSettings; at: number } | undefined;
let pendingSettings: Promise<typeof defaultRewardsSettings> | undefined;
let generation = 0;
function loadSettings(force = false) {
  if (!force && cachedSettings && Date.now() - cachedSettings.at < 30000) return Promise.resolve(cachedSettings.value);
  if (!force && pendingSettings) return pendingSettings;
  const current = ++generation;
  if (force) cachedSettings = undefined;
  const request = fetch('/api/rewards/settings', { cache: 'no-store' }).then(async response => {
    const data = await response.json(); if (!response.ok || !data.success) throw new Error('Rewards unavailable');
    const value = rewardsSettingsSchema.parse(data.settings);
    if (current === generation) cachedSettings = { value, at: Date.now() };
    return value;
  }).finally(() => { if (pendingSettings === request) pendingSettings = undefined; });
  pendingSettings = request;
  return request;
}

type RewardsObserver = { apply: (value: typeof defaultRewardsSettings) => void; failed: () => void };
const observers = new Set<RewardsObserver>();
let stopWatching: (() => void) | undefined;
// All mounted rewards displays share a single refresh lifecycle and request.
export function subscribeRewardsSettings(apply: RewardsObserver['apply'], failed: () => void = () => {}) {
  const observer = { apply, failed }; observers.add(observer);
  const fresh = cachedSettings && Date.now() - cachedSettings.at < 30000;
  if (fresh) apply(structuredClone(cachedSettings!.value));
  if (!stopWatching || !fresh) {
    stopWatching?.();
    stopWatching = subscribeCatalogRefresh('rewards_settings_updated', loadSettings,
      value => { for (const item of observers) item.apply(structuredClone(value)); },
      () => { for (const item of observers) item.failed(); }, 30_000);
  }
  return () => {
    observers.delete(observer);
    if (!observers.size) { stopWatching?.(); stopWatching = undefined; }
  };
}
export function notifyRewardsSettingsChanged() {
  generation++; cachedSettings = undefined; pendingSettings = undefined;
  notifyCatalogChanged('rewards_settings_updated');
}

export function useRewardsSettings() {
  const [settings, setSettings] = useState({ ...defaultRewardsSettings, enabled: false });
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    return subscribeRewardsSettings(value => { setSettings(value); setReady(true); setFailed(false); }, () => {
      setSettings({ ...defaultRewardsSettings, enabled: false }); setReady(false); setFailed(true);
    });
  }, []);
  return { settings, ready, failed };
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
