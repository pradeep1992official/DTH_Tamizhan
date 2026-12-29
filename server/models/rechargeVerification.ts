import { createHmac, timingSafeEqual } from 'node:crypto';
import { normalizeSubscriberId } from '../../src/lib/subscriberValidation';
import { lookupOperatorId, type DthLookupResponse } from '../../src/lib/dthLookup';
import { PaymentError } from '../payments';

// Classification is proof-only; the explicit authenticated Check route separately allowlists display fields.
export function classifyRechargeVerification(response: DthLookupResponse, subscriberId: string): 'verified' | 'not_found' | 'unavailable' {
  if (response.mode !== 'live') return 'unavailable';
  if (response.success && response.outcome === 'found' && response.details && Object.keys(response.details).length) {
    const returnedId = response.verifiedSubscriberId ?? response.details.customer_id;
    if (returnedId && normalizeSubscriberId(returnedId) !== normalizeSubscriberId(subscriberId)) return 'unavailable';
    return 'verified';
  }
  if (response.outcome === 'failed' && ['account_not_found', 'invalid_input'].includes(response.errorCode || '')) return 'not_found';
  return 'unavailable';
}

const MAX_AGE = 10 * 60_000;
function signature(operator: string, subscriberId: string, expires: number, secret: string, manual = false) {
  return createHmac('sha256', secret).update(JSON.stringify([manual ? 'dth-recharge-manual-v1' : 'dth-recharge-verified-v1', lookupOperatorId(operator, subscriberId), normalizeSubscriberId(subscriberId), expires])).digest('hex');
}

// The proof contains no customer ID or details; it confirms only this exact
// operator/ID pair and expires. It is not a payment or user-auth credential.
export function createRechargeVerificationProof(operator: string, subscriberId: string, now = Date.now(), manual = false) {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) throw new PaymentError(503, 'Account verification is temporarily unavailable.');
  const expires = now + MAX_AGE;
  return (manual ? 'manual.' : '') + expires + '.' + signature(operator, subscriberId, expires, secret, manual);
}
export function validRechargeVerificationProof(proof: unknown, operator: string, subscriberId: string, now = Date.now()) {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret || typeof proof !== 'string' || !/^\d{13}\.[a-f0-9]{64}$/.test(proof)) return false;
  const [expiry, digest] = proof.split('.');
  const expires = Number(expiry);
  if (expires <= now || expires > now + MAX_AGE || !lookupOperatorId(operator, subscriberId)) return false;
  return timingSafeEqual(Buffer.from(digest, 'hex'), Buffer.from(signature(operator, subscriberId, expires, secret), 'hex'));
}

// Only the server can issue a manual-review proof for the same operator and ID.
export function validManualRechargeVerificationProof(proof: unknown, operator: string, subscriberId: string, now = Date.now()) {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret || typeof proof !== 'string' || !/^manual\.\d{13}\.[a-f0-9]{64}$/.test(proof)) return false;
  const [, expiry, digest] = proof.split('.');
  const expires = Number(expiry);
  if (expires <= now || expires > now + MAX_AGE || !lookupOperatorId(operator, subscriberId)) return false;
  return timingSafeEqual(Buffer.from(digest, 'hex'), Buffer.from(signature(operator, subscriberId, expires, secret, true), 'hex'));
}
