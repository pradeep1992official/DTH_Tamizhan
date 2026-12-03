import { initializeApp } from 'firebase/app';
import { getMessaging, onBackgroundMessage } from 'firebase/messaging/sw';
import config from '../firebase-applet-config.json';

const worker = globalThis as any;
const CACHE = 'dth-offline-v1';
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
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(['/offline.html', '/icon-192.png', '/icon-512.png'])));
});
worker.addEventListener('activate', (event: any) => {
  event.waitUntil((async () => { for (const key of await caches.keys()) if (key.startsWith('dth-offline-') && key !== CACHE) await caches.delete(key); await worker.clients.claim(); })());
});
worker.addEventListener('fetch', (event: any) => {
  // Never cache account pages, API responses, payment requests or customer data.
  if (event.request.mode === 'navigate' && event.request.method === 'GET') event.respondWith(fetch(event.request).catch(() => caches.match('/offline.html')));
});
onBackgroundMessage(getMessaging(initializeApp(config)), payload => {
  const data = payload.data;
  if (data?.kind !== 'technician_job' || Number(data.expiresAt) <= Date.now()) return;
  return worker.registration.showNotification('New service request', {
    body: `PIN ${data.pinCode} · ${data.issueType}. Tap to view available jobs.`,
    icon: '/icon-192.png', badge: '/icon-192.png', tag: data.notificationId, data: { url: '/technician/jobs' },
  });
});
