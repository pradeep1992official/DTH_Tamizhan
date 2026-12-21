import express from 'express';
import { afterEach, expect, it, vi } from 'vitest';
const fixtures = vi.hoisted(() => ({ verify: vi.fn(async () => null as any) }));
vi.mock('../server/middleware/auth', () => ({ verifyAuthToken: fixtures.verify }));
import { rechargeCustomer } from '../server/middleware/rechargeCustomer';

afterEach(() => { fixtures.verify.mockReset(); fixtures.verify.mockResolvedValue(null); });

async function withServer(check: (url: string) => Promise<void>) {
  const app = express();
  app.use(rechargeCustomer);
  app.post('/checkout', (_req, res) => res.json(res.locals.customer));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  try { await check(`http://127.0.0.1:${(server.address() as { port: number }).port}/checkout`); }
  finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
}

it('keeps a private guest identity across requests and isolates other browsers', async () => {
  await withServer(async url => {
    const first = await fetch(url, { method: 'POST' });
    expect(first.status).toBe(200);
    const cookie = first.headers.get('set-cookie')!;
    expect(cookie).toContain('HttpOnly'); expect(cookie).toContain('SameSite=Lax');
    const guest = await first.json(); expect(guest.uid).toMatch(/^guest_[a-f0-9]{64}$/);
    expect(cookie).not.toContain(guest.uid);
    const repeat = await fetch(url, { method: 'POST', headers: { Cookie: cookie.split(';')[0] } });
    expect(await repeat.json()).toEqual(guest);
    const other = await fetch(url, { method: 'POST' });
    expect((await other.json()).uid).not.toBe(guest.uid);
  });
});

it('preserves verified account ownership and rejects invalid supplied credentials', async () => {
  await withServer(async url => {
    fixtures.verify.mockResolvedValueOnce({ uid: 'signed-in', email: null, emailVerified: false });
    const signedIn = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer valid' } });
    expect((await signedIn.json()).uid).toBe('signed-in');
    expect(signedIn.headers.get('set-cookie')).toBeNull();
    const invalid = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer invalid' } });
    expect(invalid.status).toBe(401);
  });
});

it('rejects cross-site checkout requests', async () => {
  await withServer(async url => {
    expect((await fetch(url, { method: 'POST', headers: { Origin: 'https://other.example' } })).status).toBe(403);
    expect((await fetch(url, { method: 'POST', headers: { 'Sec-Fetch-Site': 'cross-site' } })).status).toBe(403);
  });
});
