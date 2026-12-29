import { afterEach, expect, it, vi } from 'vitest';
vi.mock('../src/lib/ticketAppCheck', () => ({ ticketAuthHeaders: async () => ({ 'Content-Type': 'application/json', 'X-Firebase-AppCheck': 'test' }) }));
import { verifyRechargeSubscriber } from '../src/lib/rechargeVerification';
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
