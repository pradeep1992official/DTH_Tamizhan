import type { RequestHandler } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { verifyAuthToken } from './auth';

// Firebase Hosting rewrites API requests to Cloud Run, where Host can be
// the backend service rather than the storefront origin. Trust the explicit
// public storefront/configuration, not a client-controlled forwarded host.
function checkoutOriginAllowed(origin: string, host: string | undefined) {
  let parsed: URL;
  try { parsed = new URL(origin); } catch { return false; }
  if (parsed.origin !== origin || !['https:', 'http:'].includes(parsed.protocol)) return false;
  if (process.env.NODE_ENV === 'production') {
    if (parsed.protocol !== 'https:') return false;
    if (parsed.origin === 'https://dthtamizhan.in') return true;
    try {
      const configured = new URL(process.env.APP_URL || '');
      if (configured.protocol === 'https:' && !configured.username && !configured.password && parsed.origin === configured.origin) return true;
    } catch { /* APP_URL is not configured. */ }
  }
  // Direct connections (including local development) retain the host check.
  return parsed.host === host;
}

// The cookie is a private capability; only its hash is stored on payment records.
export const rechargeCustomer: RequestHandler = async (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.headers['sec-fetch-site'] === 'cross-site' ||
        (req.headers.origin && !checkoutOriginAllowed(req.headers.origin, req.get('host')))) {
      res.status(403).json({ error: 'Please open checkout on this website.' }); return;
    }
    const customer = await verifyAuthToken(req);
    if (customer) { res.locals.customer = customer; next(); return; }
    if (req.headers.authorization) {
      res.status(401).json({ error: 'Your session could not be verified. Please sign in again.' }); return;
    }
    const cookies = req.headers.cookie?.split(';').map(part => part.trim()) || [];
    // Firebase Hosting forwards only its reserved __session cookie to Cloud Run.
    // Keep the legacy token if present on direct deployments and migrate it.
    const session = cookies.find(part => part.startsWith('__session=dth_'))?.slice('__session=dth_'.length);
    const legacy = cookies.find(part => part.startsWith('dth_recharge_guest='))?.slice('dth_recharge_guest='.length);
    const existing = session && /^[a-f0-9]{64}$/.test(session) ? session : legacy;
    const token = existing && /^[a-f0-9]{64}$/.test(existing) ? existing : randomBytes(32).toString('hex');
    if (token !== session) res.cookie('__session', 'dth_' + token, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax',
      path: '/', maxAge: 30 * 24 * 60 * 60 * 1000,
    });
    res.locals.customer = { uid: `guest_${createHash('sha256').update(token).digest('hex')}`, email: null, emailVerified: false };
    next();
  } catch { res.status(401).json({ error: 'Checkout session unavailable. Please retry.' }); }
};
