import { checkPersistence } from './persistence';

// A daily read cap is a temporary dependency outage, not a broken deployment.
// Keep the HTTP server available for static pages and existing API error handling.
// Missing credentials, invalid configuration and permission failures still abort.
export async function checkStartupPersistence(check: () => Promise<void> = checkPersistence) {
  try { await check(); }
  catch (error) {
    if ((error as { code?: unknown })?.code !== 8) throw error;
    console.warn('[storage] Firestore daily read quota exhausted. Starting HTTP server; database-dependent features remain unavailable until the quota resets.');
  }
}
