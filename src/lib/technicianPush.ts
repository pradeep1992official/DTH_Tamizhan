import { beforeAuthStateChanged } from 'firebase/auth';
import { app, auth } from './firebase';
import { paymentAuthHeaders } from './paymentAuth';
import { registerAppWorker } from './pwa';
const STORAGE = 'dth-push-device';
export function pushDevice() { try { return JSON.parse(localStorage.getItem(STORAGE) || 'null') as { uid: string; token: string } | null; } catch { return null; } }
async function removeDevice(device: { uid: string; token: string }) {
  if (auth?.currentUser?.uid === device.uid) {
    const response = await fetch('/api/technician/push', { method: 'DELETE', headers: { ...await paymentAuthHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ token: device.token }), signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('Could not turn off job alerts. Please retry.');
  }
  const { isSupported, deleteToken, getMessaging } = await import('firebase/messaging');
  if (app && await isSupported()) await deleteToken(getMessaging(app));
  localStorage.removeItem(STORAGE);
}
export function observePushAccount() {
  if (!auth) return;
  return beforeAuthStateChanged(auth, async next => {
    const device = pushDevice(); if (device && device.uid !== next?.uid) await removeDevice(device);
  });
}
export async function disableTechnicianPush() { const device = pushDevice(); if (device) await removeDevice(device); }
export async function enableTechnicianPush() {
  const { isSupported, getToken, getMessaging } = await import('firebase/messaging');
  if (!app || !auth?.currentUser || !await isSupported()) throw new Error('Use a supported browser. On iPhone, install this app from Safari first.');
  const uid = auth.currentUser.uid;
  const response = await fetch('/api/push/config', { cache: 'no-store' }); const config = await response.json();
  if (!response.ok || !config.vapidKey) throw new Error('Job push alerts are being set up. Please try again later.');
  if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications are blocked. Allow notifications in your browser settings to enable job alerts.');
  const registration = await registerAppWorker();
  const token = await getToken(getMessaging(app), { vapidKey: config.vapidKey, serviceWorkerRegistration: registration });
  if (auth.currentUser?.uid !== uid) throw new Error('Your account changed. Please try again.');
  const saved = await fetch('/api/technician/push', { method: 'POST', headers: { ...await paymentAuthHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
  const data = await saved.json(); if (!saved.ok || !data.success) throw new Error(data.error || 'Job alerts could not be enabled. Please retry.');
  localStorage.setItem(STORAGE, JSON.stringify({ uid, token }));
  window.dispatchEvent(new Event('dth-push-enabled'));
}
export async function listenForJobPush(callback: () => void) {
  if (!app || !pushDevice() || typeof Notification === 'undefined' || Notification.permission !== 'granted') return () => {};
  const { isSupported, onMessage, getMessaging } = await import('firebase/messaging');
  if (!await isSupported()) return () => {};
  return onMessage(getMessaging(app), async payload => {
    if (auth?.currentUser?.uid !== pushDevice()?.uid) return;
    if (payload.data?.kind !== 'technician_job' || Number(payload.data.expiresAt) <= Date.now()) return;
    callback(); const registration = await registerAppWorker();
    await registration.showNotification('New service request', { body: `PIN ${payload.data.pinCode} · ${payload.data.issueType}. Tap to view available jobs.`, icon: '/technician-icon-192.png?v=brand-20261230', tag: payload.data.notificationId, data: { url: '/technician/jobs' } });
  });
}
