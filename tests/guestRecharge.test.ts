import express from 'express';
import { afterEach, expect, it, vi } from 'vitest';
const fixtures = vi.hoisted(() => ({ verify: vi.fn(async () => null as any) }));
vi.mock('../server/middleware/auth', () => ({ verifyAuthToken: fixtures.verify }));
import { rechargeCustomer } from '../server/middleware/rechargeCustomer';

afterEach(() => { fixtures.verify.mockReset(); fixtures.verify.mockResolvedValue(null); vi.unstubAllEnvs(); });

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
    expect(cookie).toMatch(/^__session=dth_[a-f0-9]{64}/); expect(cookie).toContain('HttpOnly'); expect(cookie).toContain('SameSite=Lax');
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

it('accepts the public HTTPS storefront through a rewritten backend Host', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('APP_URL', 'https://backend.run.app');
  await withServer(async url => {
    const request = (origin: string, site = 'same-origin') => fetch(url, { method: 'POST', headers: {
      Origin: origin, 'Sec-Fetch-Site': site, 'X-Forwarded-Host': 'dthtamizhan.in',
    } });
    expect((await request('https://dthtamizhan.in')).status).toBe(200);
    expect((await request('https://backend.run.app')).status).toBe(200);
    expect((await request('https://dthtamizhan.in.evil.example')).status).toBe(403);
    expect((await request('http://dthtamizhan.in')).status).toBe(403);
    expect((await request('https://dthtamizhan.in', 'cross-site')).status).toBe(403);
    expect((await request('null')).status).toBe(403);
    expect((await request('https://untrusted.example')).status).toBe(403);
  });
});

it('migrates a legacy guest cookie to the Firebase Hosting session without changing identity', async () => {
  await withServer(async url => {
    const token = 'a'.repeat(64);
    const legacy = await fetch(url, { method: 'POST', headers: { Cookie: 'dth_recharge_guest=' + token } });
    const cookie = legacy.headers.get('set-cookie')!;
    expect(cookie).toContain('__session=dth_' + token);
    const first = await legacy.json();
    const next = await fetch(url, { method: 'POST', headers: { Cookie: cookie.split(';')[0] } });
    expect(await next.json()).toEqual(first);
  });
});
