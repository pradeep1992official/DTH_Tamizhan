import type { RequestHandler } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { verifyAuthToken } from './auth';

// The cookie is a private capability; only its hash is stored on payment records.
export const rechargeCustomer: RequestHandler = async (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.headers['sec-fetch-site'] === 'cross-site' ||
        (req.headers.origin && new URL(req.headers.origin).host !== req.get('host'))) {
      res.status(403).json({ error: 'Please open checkout on this website.' }); return;
    }
    const customer = await verifyAuthToken(req);
    if (customer) { res.locals.customer = customer; next(); return; }
    if (req.headers.authorization) {
      res.status(401).json({ error: 'Your session could not be verified. Please sign in again.' }); return;
    }
    const existing = req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith('dth_recharge_guest='))?.slice('dth_recharge_guest='.length);
    const token = existing && /^[a-f0-9]{64}$/.test(existing) ? existing : randomBytes(32).toString('hex');
    if (token !== existing) res.cookie('dth_recharge_guest', token, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax',
      path: '/', maxAge: 30 * 24 * 60 * 60 * 1000,
    });
    res.locals.customer = { uid: `guest_${createHash('sha256').update(token).digest('hex')}`, email: null, emailVerified: false };
    next();
  } catch { res.status(401).json({ error: 'Checkout session unavailable. Please retry.' }); }
};
