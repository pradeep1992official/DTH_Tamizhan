import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({ reclassify: vi.fn(), upgrade: vi.fn(), create: vi.fn(), customer: vi.fn(), query: vi.fn() }));
vi.mock('../server/middleware/auth', () => ({ verifyAuthToken: async (req: any) => req.headers.authorization ? { uid: req.headers.authorization.slice(7) } : null,
  isCallerAdminAuthorized: async (req: any) => ({ authorized: req.headers.authorization === 'Bearer admin' }), getAdminFirestore: vi.fn() }));
vi.mock('../server/models/help', () => ({ createHelpTicket: f.create, reclassifyHelpTicket: f.reclassify, upgradeHelpTicket: f.upgrade }));
vi.mock('../server/models/servicePayments', () => ({ attachServiceCheckout: vi.fn() }));
vi.mock('../server/models/serviceRefunds', () => ({ refundServiceRequest: vi.fn() }));
vi.mock('../server/models/adminAnalytics', () => ({ analyticsBounds: vi.fn() }));
vi.mock('../server/models/paymentPages', () => ({ parsePage: () => ({ limit: 25 }) }));
vi.mock('../server/routes/tickets', () => ({ replySchema: { parse: (value: unknown) => value } }));
vi.mock('../server/queries', () => ({ queryRecords: f.query }));
vi.mock('firebase-admin/auth', () => ({ getAuth: () => ({ getUser: f.customer, getUserByEmail: f.customer }) }));
import { adminTicketsRouter } from '../server/routes/adminTickets';
let server: Server; let url: string;
beforeAll(async () => { const app = express(); app.use(express.json()); app.use(adminTicketsRouter); server = await new Promise<Server>(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); }); const address = server.address(); if (!address || typeof address === 'string') throw new Error(); url = `http://127.0.0.1:${address.port}/api/admin/tickets`; });
afterAll(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });
beforeEach(() => { vi.clearAllMocks(); f.query.mockResolvedValue([]); f.reclassify.mockResolvedValue({ id: 'one', helpRoute: 'dth_service' }); f.upgrade.mockResolvedValue({ id: 'one', status: 'pending_payment', payment: { paidAt: null } }); });
const call = (path: string, token: string | undefined, body?: unknown) => fetch(url + path, { method: body === undefined ? 'GET' : 'POST', headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
it('refreshes saved job statuses for admins without exposing customer details or allowing updates', async () => {
  const { getAdminFirestore } = await import('../server/middleware/auth');
  const get = vi.fn().mockResolvedValue({ data: () => ({ status: 'accepted', acceptedBy: 'technician', acceptedAt: '2026-12-01T00:00:00.000Z', name: 'Technician One', phone: '9000000001', customer: { phone: 'PRIVATE' } }) });
  vi.mocked(getAdminFirestore).mockReturnValue({ collection: () => ({ doc: () => ({ get }) }) } as any);
  for (const token of [undefined, 'customer']) expect([401, 403]).toContain((await call('/service-records/statuses', token, { ids: ['job'] })).status);
  expect(get).not.toHaveBeenCalled();
  const response = await call('/service-records/statuses', 'admin', { ids: ['job'] });
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.records[0]).toMatchObject({ id: 'job', status: 'accepted', acceptedBy: 'technician', acceptedTechnician: { uid: 'technician', name: 'Technician One', phone: '9000000001' } });
  expect(JSON.stringify(body)).not.toContain('PRIVATE');
  expect((await call('/service-records/statuses', 'admin', { ids: ['job'], status: 'requested' })).status).toBe(400);
});
it('denies guests and customers before reclassification or upgrade', async () => {
  for (const token of [undefined, 'customer']) for (const path of ['/one/reclassify', '/one/upgrade']) expect([401, 403]).toContain((await call(path, token, {})).status);
  expect(f.reclassify).not.toHaveBeenCalled(); expect(f.upgrade).not.toHaveBeenCalled();
});
it('binds admin changes to the verified admin and never marks an upgrade paid', async () => {
  expect((await call('/one/reclassify', 'admin', { route: 'dth_service', reason: 'Company problem after review' })).status).toBe(200);
  expect(f.reclassify).toHaveBeenCalledWith('one', 'admin', 'dth_service', 'Company problem after review');
  const response = await call('/one/upgrade', 'admin', { brand: 'tata_play', subscriberId: '1234567890' });
  expect((await response.json()).ticket.payment.paidAt).toBeNull();
  expect(f.upgrade).toHaveBeenCalledWith('', 'one', { acceptedTerms: true, brand: 'tata_play', subscriberId: '1234567890' }, 'admin', true);
});
it('includes unpaid DTH tickets in the free queue and rejects raw query fields', async () => {
  expect((await call('?type=support', 'admin')).status).toBe(200);
  expect(f.query).toHaveBeenCalledWith('tickets', [{ field: 'type', op: 'in', value: ['support', 'dth_service'] }], { limit: 26 });
  expect((await call('?type=support&collection=users', 'admin')).status).toBe(400);
});

it('allows only admins to list or raise service records and binds the actor server-side', async () => {
  const body = { customer: 'customer@example.com', name: 'Customer', request: { requestKey: '11111111-1111-4111-8111-111111111111', phone: '9876543210', brand: 'tata_play', subscriberId: '1234567890', fullAddress: '12 East Street, Chennai', pinCode: '600001', problem: 'no_signal', language: 'en' } };
  for (const token of [undefined, 'customer']) {
    expect([401, 403]).toContain((await call('/service-records', token)).status);
    expect([401, 403]).toContain((await call('/service-records', token, body)).status);
  }
  f.customer.mockResolvedValue({ uid: 'customer-uid' }); f.create.mockResolvedValue({ id: 'one', ticketNo: 'SUP-0001' });
  expect((await call('/service-records', 'admin', body)).status).toBe(201);
  expect(f.create).toHaveBeenCalledWith('customer-uid', expect.objectContaining({ pinCode: '600001' }), 'Customer', { uid: 'admin', role: 'admin', waiveFee: true });
  expect((await call('/service-records', 'admin', { ...body, status: 'approved' })).status).toBe(400);
  expect((await call('/service-records', 'admin')).status).toBe(200);
  expect(f.query).toHaveBeenCalledWith('server_service_requests', [], { limit: 26 });
});
it('raises an idempotent walk-in request without requiring or creating an Auth account', async () => {
  const body = { customerType: 'walk_in', name: 'New Customer', request: { requestKey: '22222222-2222-4222-8222-222222222222', phone: '9876543210', brand: 'tata_play', subscriberId: '1234567890', fullAddress: '12 East Street, Chennai', pinCode: '600001', problem: 'no_signal', language: 'en' } };
  f.customer.mockRejectedValue({ code: 'auth/user-not-found' }); f.create.mockResolvedValue({ id: 'walk-in', ticketNo: 'SUP-0002' });
  for (const token of [undefined, 'customer']) expect([401, 403]).toContain((await call('/service-records', token, body)).status);
  expect((await call('/service-records', 'admin', body)).status).toBe(201);
  expect((await call('/service-records', 'admin', body)).status).toBe(201);
  expect(f.customer).not.toHaveBeenCalled();
  const uid = f.create.mock.calls[0][0]; expect(uid).toMatch(/^walkin_[a-f0-9]{64}$/); expect(f.create.mock.calls[1][0]).toBe(uid);
  expect(f.create).toHaveBeenCalledWith(uid, expect.objectContaining({ phone: '9876543210' }), 'New Customer', { uid: 'admin', role: 'admin', waiveFee: true, customerType: 'walk_in' });
  expect((await call('/service-records', 'admin', { ...body, waiveFee: false })).status).toBe(400);
  expect((await call('/service-records', 'admin', { ...body, customer: 'existing@example.com' })).status).toBe(400);
  expect((await call('/service-records', 'admin', { ...body, request: { ...body.request, phone: 'invalid' } })).status).toBe(400);
});
it('keeps registered-account lookup failures explicit rather than silently creating walk-in jobs', async () => {
  f.customer.mockRejectedValue({ code: 'auth/user-not-found' });
  const body = { customerType: 'registered', customer: 'unknown@example.com', name: 'Customer', request: { requestKey: '33333333-3333-4333-8333-333333333333', phone: '9876543210', brand: 'tata_play', subscriberId: '1234567890', fullAddress: '12 East Street, Chennai', pinCode: '600001', problem: 'no_signal', language: 'en' } };
  const response = await call('/service-records', 'admin', body); expect(response.status).toBe(404); expect((await response.json()).error).toContain('New / walk-in customer'); expect(f.create).not.toHaveBeenCalled();
  f.customer.mockResolvedValue({ uid: 'disabled', disabled: true }); expect((await call('/service-records', 'admin', body)).status).toBe(400); expect(f.create).not.toHaveBeenCalled();
});
