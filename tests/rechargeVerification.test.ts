import { afterEach, describe, expect, it, vi } from 'vitest';
import { classifyRechargeVerification, createRechargeVerificationProof, validRechargeVerificationProof, validManualRechargeVerificationProof } from '../server/models/rechargeVerification';
import type { DthLookupResponse } from '../src/lib/dthLookup';
describe('background recharge verification', () => {
  afterEach(() => vi.unstubAllEnvs());
  const response = (overrides: Partial<DthLookupResponse> = {}): DthLookupResponse => ({ mode: 'live', outcome: 'found', success: true, charged: true, reference: null, details: { customer_id: '3012345678', name: 'Example' }, ...overrides });
  it('distinguishes verified, genuine not-found and provider outage without returning details', () => {
    expect(classifyRechargeVerification(response(), '3012345678')).toBe('verified');
    expect(classifyRechargeVerification(response(), '3012345679')).toBe('unavailable');
    expect(classifyRechargeVerification(response({ mode: 'demo' }), '3012345678')).toBe('unavailable');
    expect(classifyRechargeVerification(response({ success: false, outcome: 'failed', errorCode: 'account_not_found', details: null }), '3012345678')).toBe('not_found');
    expect(classifyRechargeVerification(response({ success: false, outcome: 'failed', errorCode: 'provider_unavailable', details: null }), '3012345678')).toBe('unavailable');
    expect(classifyRechargeVerification(response({ success: false, outcome: 'pending', details: null }), '3012345678')).toBe('unavailable');
  });
  it('accepts an exact provider-echoed smart card number even when the account ID differs', () => {
    const verified = response({ verifiedSubscriberId: '02589412356', details: { customer_id: '9700000123', name: 'Fixture' } });
    expect(classifyRechargeVerification(verified, '02589412356')).toBe('verified');
    expect(classifyRechargeVerification(verified, '02589412357')).toBe('unavailable');
  });
  it('binds an opaque proof to the exact operator and ID, and expires it', () => {
    vi.stubEnv('RAZORPAY_KEY_SECRET', 'test-secret'); const now = 1800000000000;
    const proof = createRechargeVerificationProof('airtel_dth', '3012345678', now);
    expect(proof).not.toContain('3012345678');
    expect(validRechargeVerificationProof(proof, 'airtel_dth', '3012345678', now)).toBe(true);
    expect(validRechargeVerificationProof(proof, 'tata_play', '3012345678', now)).toBe(false);
    expect(validRechargeVerificationProof(proof, 'airtel_dth', '3012345679', now)).toBe(false);
    expect(validRechargeVerificationProof(proof, 'airtel_dth', '3012345678', now + 600000)).toBe(false);
    expect(validRechargeVerificationProof(proof.replace(/.$/, 'z'), 'airtel_dth', '3012345678', now)).toBe(false);
  });
});

it('cannot promote a manual proof into a verified proof or change its target', () => {
  vi.stubEnv('RAZORPAY_KEY_SECRET', 'fixture-secret');
  try {
    const now = 1800000000000, proof = createRechargeVerificationProof('tata_play', '1552135000', now, true);
    expect(validManualRechargeVerificationProof(proof, 'tata_play', '1552135000', now)).toBe(true);
    expect(validRechargeVerificationProof(proof.replace('manual.', ''), 'tata_play', '1552135000', now)).toBe(false);
    expect(validManualRechargeVerificationProof(proof, 'airtel_dth', '1552135000', now)).toBe(false);
    expect(validManualRechargeVerificationProof(proof, 'tata_play', '1552135001', now)).toBe(false);
    expect(validManualRechargeVerificationProof(proof, 'tata_play', '1552135000', now + 600000)).toBe(false);
  } finally { vi.unstubAllEnvs(); }
});
