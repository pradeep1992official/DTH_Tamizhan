import express from 'express';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ authorize: vi.fn(), record: vi.fn(), report: vi.fn() }));
vi.mock('../server/middleware/auth', () => ({ isCallerAdminAuthorized: mock.authorize }));
vi.mock('../server/models/store', () => ({ APPROVED_ADMIN_EMAILS: new Set() }));
vi.mock('../server/models/siteTraffic', async importOriginal => ({
  ...await importOriginal<typeof import('../server/models/siteTraffic')>(),
  recordTraffic: mock.record, siteTrafficReport: mock.report,
}));
import { siteTrafficRouter } from '../server/routes/siteTraffic';
let server: ReturnType<typeof express.application.listen>;
let base: string;
beforeEach(async () => {
  vi.clearAllMocks();
  mock.authorize.mockResolvedValue({ authorized: false });
  const app = express(); app.use(express.json()); app.use(siteTrafficRouter);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  base = 'http://127.0.0.1:' + (server.address() as {port:number}).port;
});
afterEach(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });
const input = { visitor:'5c15d459-4c78-4e52-8b22-5efe8d382e7f', event:'3c15d459-4c78-4e52-8b22-5efe8d382e7f', page:'Home',source:'Search',device:'Mobile' };
const track = (body = input, headers = {}) => fetch(base+'/api/site-traffic', {method:'POST',headers:{'Content-Type':'application/json','User-Agent':'Mozilla/5.0',...headers}, body:JSON.stringify(body)});
it('records valid categorized input, ignores cross-site requests and bots', async () => {
  expect((await track()).status).toBe(204);
  expect(mock.record).toHaveBeenCalledOnce();
  expect((await track(input, {'sec-fetch-site':'cross-site'})).status).toBe(204);
  expect((await track(input, {'User-Agent':'Googlebot'})).status).toBe(204);
  expect((await track({...input,page:'/admin'})).status).toBe(400);
  expect(mock.record).toHaveBeenCalledOnce();
});
it('denies unauthenticated reports rather than exposing traffic', async () => {
  expect((await fetch(base+'/api/admin/site-traffic')).status).toBe(403);
  expect(mock.report).not.toHaveBeenCalled();
});
it('returns aggregate metrics for an authorized admin, and unavailable rather than false zero on error', async () => {
  mock.authorize.mockResolvedValue({ authorized:true });
  mock.report.mockResolvedValue({ today:{ visitors:2, pageViews:3 } });
  const response = await fetch(base+'/api/admin/site-traffic');
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.json()).toMatchObject({success:true, today:{ visitors:2, pageViews:3 }});
  mock.report.mockRejectedValue(new Error('logging unavailable'));
  expect((await fetch(base+'/api/admin/site-traffic')).status).toBe(503);
});
