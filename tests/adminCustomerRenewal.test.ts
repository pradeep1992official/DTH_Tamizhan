import express from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomerRecord } from '../src/types';

const f = vi.hoisted(() => ({
  signedIn: true, admin: true, configured: true, store: true, visible: true, lock: true,
  query: vi.fn(), orders: vi.fn(), lookup: vi.fn(), write: vi.fn(), release: vi.fn(),
}));
vi.mock('../server/middleware/auth', () => ({
  verifyAuthToken: async () => f.signedIn ? { uid: 'admin-fixture' } : null,
  isCallerAdminAuthorized: async () => ({ authorized: f.admin }),
  getAdminFirestore: () => ({ collection: () => ({ doc: () => ({ set: f.write }) }) }),
}));
vi.mock('../server/persistence', () => ({
  usesFirestore: () => f.store, collections: { runtime: 'server_runtime', payments: 'server_payments' },
  documentKey: (key: string) => key,
  acquireStorageLease: async () => f.lock ? { release: f.release } : null,
}));
vi.mock('../server/queries', () => ({ queryRecords: f.query }));
vi.mock('../server/models/paymentPages', () => ({ ordersForPayments: f.orders }));
vi.mock('../server/models/deletedCustomers', () => ({
  customerIdParts: (id: string) => id.match(/^(airtel_dth|d2h)_(\d{8,11})(_test)?$/),
  visibleCustomers: async (rows: unknown[]) => f.visible ? rows : [],
}));
vi.mock('../server/models/dthLookup', () => ({
  dthLookupConfigured: () => f.configured, dthLookupProviders: () => [], lookupDth: f.lookup,
}));
vi.mock('../server/models/customerDthLookup', () => ({
  customerDthLookup: vi.fn(), LookupLimitError: class extends Error {}, rememberVerifiedCustomerLookup: vi.fn(),
}));
vi.mock('../server/middleware/ticketProtection', () => ({ ticketProtection: (_req: unknown, _res: unknown, next: () => void) => next() }));
vi.mock('../server/rechargeFeature', () => ({ rechargeGuard: (_req: unknown, _res: unknown, next: () => void) => next() }));

import { applyAdminRenewal, confirmedRenewalDate, refreshAdminCustomerRenewal } from '../server/models/adminCustomerRenewal';
import { dthLookupRouter } from '../server/routes/dthLookup';

const id = 'airtel_dth_3012012012';
const fixture = (): CustomerRecord => ({
  id, customerUid: 'fixture-account', customerName: 'Fixture', registeredMobile: '', operator: 'airtel_dth', operatorName: 'Airtel DTH',
  smartCardNumber: '3012012012', activePackName: 'Test pack', nextRechargeDate: '2027-01-01', nextRechargeDateSource: 'estimated',
  lastRechargeDate: '2026-12-01T00:00:00Z',
});

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(f, { signedIn: true, admin: true, configured: true, store: true, visible: true, lock: true });
  f.query.mockResolvedValue([]);
  f.orders.mockResolvedValue([{ orderId: 'fixture-order', user_id: 'fixture-account', operator: 'airtel_dth', smartCardNumber: '3012012012', operatorName: 'Airtel DTH', amount: 299, customerName: 'Fixture', packName: 'Test pack', packValidity: '30 days', paymentStatus: 'paid', rechargeStatus: 'completed', createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', testMode: false }]);
  f.lookup.mockResolvedValue({ success: true, mode: 'live', outcome: 'found', details: { next_recharge_date: '26/01/2027', name: 'Not saved', registered_mobile: 'Not saved' } });
  f.write.mockResolvedValue(undefined); f.release.mockResolvedValue(undefined);
});

describe('manual recharge-date refresh', () => {
  it('normalizes valid ISO and Indian dates without rolling impossible dates forward', () => {
    expect(confirmedRenewalDate('2027-1-26')).toBe('2027-01-26');
    expect(confirmedRenewalDate('26/01/2027')).toBe('2027-01-26');
    expect(confirmedRenewalDate('2028-02-29')).toBe('2028-02-29');
    for (const invalid of ['2027-02-29', '31/04/2027', '2027-00-01', 'N/A', '']) expect(confirmedRenewalDate(invalid)).toBeUndefined();
  });
  it('uses a checked date only for the correct live customer and before a new recharge', () => {
    const record = { customerId: id, customerUid: 'fixture-account', date: '2027-01-26', checkedAt: '2026-12-27T12:00:00Z' };
    const customer = fixture(); applyAdminRenewal(customer, record);
    expect(customer).toMatchObject({ nextRechargeDate: record.date, nextRechargeDateSource: 'operator', nextRechargeDateCheckedAt: record.checkedAt });
    for (const invalid of [{ ...fixture(), testMode: true }, { ...fixture(), customerUid: 'other-account' }, { ...fixture(), lastRechargeDate: '2026-12-28T00:00:00Z' }]) {
      applyAdminRenewal(invalid, record);
      expect(invalid.nextRechargeDateSource).toBe('estimated');
    }
  });
  it('fetches one lookup for the resolved subscriber, saving only the date metadata', async () => {
    expect(await refreshAdminCustomerRenewal(id)).toMatchObject({ nextRechargeDate: '2027-01-26', nextRechargeDateSource: 'operator' });
    expect(f.lookup).toHaveBeenCalledExactlyOnceWith({ mode: 'live', operator: 'airtel_dth', subscriberId: '3012012012', consent: true });
    const record = f.write.mock.calls[0][0]; expect(Object.keys(record).sort()).toEqual(['checkedAt', 'customerId', 'customerUid', 'date']);
    expect(f.release).toHaveBeenCalledOnce();
  });
  it('keeps the existing date on missing, invalid, pending and failed provider results', async () => {
    for (const result of [
      { success: true, mode: 'live', outcome: 'found', details: {} },
      { success: true, mode: 'live', outcome: 'found', details: { next_recharge_date: '31/02/2027' } },
      { success: false, mode: 'live', outcome: 'pending', charged: true },
      { success: false, mode: 'live', outcome: 'failed', charged: null },
    ]) {
      f.lookup.mockResolvedValueOnce(result);
      await expect(refreshAdminCustomerRenewal(id)).rejects.toMatchObject({ status: 422 });
    }
    expect(f.write).not.toHaveBeenCalled();
  });
  it('rejects test, deleted, unavailable and already-in-flight requests before a paid lookup', async () => {
    await expect(refreshAdminCustomerRenewal(id + '_test')).rejects.toMatchObject({ status: 400 });
    f.visible = false;
    await expect(refreshAdminCustomerRenewal(id)).rejects.toMatchObject({ status: 404 });
    f.visible = true; f.configured = false;
    await expect(refreshAdminCustomerRenewal(id)).rejects.toMatchObject({ status: 503 });
    f.configured = true; f.lock = false;
    await expect(refreshAdminCustomerRenewal(id)).rejects.toMatchObject({ status: 409 });
    expect(f.lookup).not.toHaveBeenCalled();
  });
  it('requires admin auth and explicit consent at the POST endpoint', async () => {
    const app = express(); app.use(express.json()); app.use(dthLookupRouter);
    const server = app.listen(0, '127.0.0.1'); await new Promise<void>(resolve => server.once('listening', resolve));
    const post = (body: unknown) => fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/api/admin/dth-lookup/refresh-renewal`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    try {
      f.signedIn = false; expect((await post({ customerId: id, consent: true })).status).toBe(401);
      f.signedIn = true; f.admin = false; expect((await post({ customerId: id, consent: true })).status).toBe(403);
      f.admin = true; expect((await post({ customerId: id, consent: false })).status).toBe(400);
      expect(f.lookup).not.toHaveBeenCalled();
      const response = await post({ customerId: id, consent: true }); expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ success: true, nextRechargeDate: '2027-01-26' });
    } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
  });
});
