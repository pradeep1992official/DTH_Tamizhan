import { afterEach, expect, it, vi } from 'vitest';
vi.mock('../src/lib/ticketAppCheck', () => ({ ticketAuthHeaders: async () => ({ 'Content-Type': 'application/json', 'X-Firebase-AppCheck': 'test' }) }));
import { checkRechargeSubscriber, verifyRechargeSubscriber } from '../src/lib/rechargeVerification';
afterEach(() => vi.unstubAllGlobals());
function simulate(status: number, code: string) {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ mode: 'production' })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ success: false, code }), { status })));
}
it('gives a clear operator-specific message for a confirmed mismatch', async () => {
  simulate(422, 'NOT_FOUND');
  await expect(verifyRechargeSubscriber('tata_play', '3012345678', 'Tata Play', 'en')).rejects.toThrow('This customer ID was not found with Tata Play. Check the ID and operator.');
});
it('does not claim a mismatch when the provider is uncertain, but guides the customer to check their selection', async () => {
  simulate(503, 'UNAVAILABLE');
  await expect(verifyRechargeSubscriber('tata_play', '3012345678', 'Tata Play', 'en')).rejects.toThrow('Could not verify this customer ID with Tata Play. Check the ID and operator, or try again shortly.');
});

it('opens the manual confirmation flow only when the server returns its manual proof', async () => {
  const proof = 'manual.1800000600000.' + 'a'.repeat(64);
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ mode: 'production' })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ success: false, code: 'MANUAL_REVIEW', proof }), { status: 503 })));
  await expect(verifyRechargeSubscriber('tata_play', '1552135000', 'Tata Play', 'en')).resolves.toBe(proof);
});

it('asks for allowlisted details only when the customer explicitly presses Check', async () => {
  const proof = '1800000600000.' + 'a'.repeat(64);
  const payload = { success: true, proof, details: { name: 'Example customer', last_recharge_date: '25/12/2026', next_recharge_date: '25/01/2027', registered_mobile: '9000000000', raw: 'secret' } };
  const api = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ mode: 'production' })))
    .mockResolvedValueOnce(new Response(JSON.stringify(payload)))
    .mockResolvedValueOnce(new Response(JSON.stringify({ mode: 'production' })))
    .mockResolvedValueOnce(new Response(JSON.stringify(payload)));
  vi.stubGlobal('fetch', api);
  expect(await checkRechargeSubscriber('airtel_dth', '3012345678', 'Airtel', 'en')).toEqual({ proof, details: { name: 'Example customer', last_recharge_date: '25/12/2026', next_recharge_date: '25/01/2027' } });
  expect(JSON.parse(api.mock.calls[1][1].body).includeDetails).toBe(true);
  expect(await verifyRechargeSubscriber('airtel_dth', '3012345678', 'Airtel', 'en')).toBe(proof);
  expect(JSON.parse(api.mock.calls[3][1].body)).not.toHaveProperty('includeDetails');
});
it('does not return details or claim successful checks in sandbox or outages', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ mode: 'sandbox' }))));
  expect(await checkRechargeSubscriber('airtel_dth', '3012345678', 'Airtel', 'en')).toEqual({});
  const proof = 'manual.1800000600000.' + 'a'.repeat(64);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ mode: 'production' }))).mockResolvedValueOnce(new Response(JSON.stringify({ code: 'MANUAL_REVIEW', proof, details: { name: 'Private' } }), { status: 503 })));
  expect(await checkRechargeSubscriber('airtel_dth', '3012345678', 'Airtel', 'en')).toEqual({ proof });
});
