import { initializeApp } from 'firebase/app';
import { getMessaging, onBackgroundMessage } from 'firebase/messaging/sw';
import config from '../firebase-applet-config.json';
import { offlinePage } from './lib/offlinePage';

const worker = globalThis as any;
// Handle clicks before loading Messaging. No customer information is put in push payloads.
worker.addEventListener('notificationclick', (event: any) => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL('/technician/jobs', worker.location.origin).href;
    const clients = await worker.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const client = clients.find((item: any) => item.url === url);
    if (client) return client.focus();
    return worker.clients.openWindow(url);
  })());
});
worker.addEventListener('install', (event: any) => {
  event.waitUntil(worker.skipWaiting());
});
worker.addEventListener('activate', (event: any) => {
  event.waitUntil((async () => {
    const legacyCaches = (await caches.keys()).filter(key => key.startsWith('dth-offline-'));
    await Promise.all(legacyCaches.map(key => caches.delete(key)));
    await worker.clients.claim();
  })());
});
worker.addEventListener('fetch', (event: any) => {
  const request = event.request as Request;
  if (request.mode !== 'navigate' || request.method !== 'GET') return;
  const { origin, pathname } = new URL(request.url);
  if (origin !== worker.location.origin || /^\/api(?:\/|$)/i.test(pathname)) return;

  // A synthetic response keeps the original URL and requires no precached assets.
  event.respondWith(fetch(request).catch(() => offlinePage(pathname)));
});
onBackgroundMessage(getMessaging(initializeApp(config)), payload => {
  const data = payload.data;
  if (data?.kind !== 'technician_job' || Number(data.expiresAt) <= Date.now()) return;
  return worker.registration.showNotification('New service request', {
    body: `PIN ${data.pinCode} · ${data.issueType}. Tap to view available jobs.`,
    icon: '/technician-icon-192.png?v=brand-20261230', badge: '/technician-icon-192.png?v=brand-20261230', tag: data.notificationId, data: { url: '/technician/jobs' },
  });
});
