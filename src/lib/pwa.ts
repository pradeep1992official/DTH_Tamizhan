let registration: Promise<ServiceWorkerRegistration> | undefined;
export function registerAppWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return Promise.reject(new Error('This browser does not support app notifications.'));
  return registration ||= navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then(() => navigator.serviceWorker.ready).catch(error => { registration = undefined; throw error; });
}
