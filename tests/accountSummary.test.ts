import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ auth: vi.fn(), execute: vi.fn(), where: vi.fn(), collection: vi.fn() }));
vi.mock('../server/middleware/auth', () => ({ verifyAuthToken: mocks.auth, getAdminFirestore: () => ({ pipeline: () => ({ collection: mocks.collection }) }) }));
import { accountSummaryRouter } from '../server/routes/accountSummary';
const handler = (accountSummaryRouter as any).stack[0].route.stack[0].handle;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.collection.mockReturnValue({ where: mocks.where });
  mocks.where.mockReturnValue({ aggregate: () => ({ execute: mocks.execute }) });
});
const response = () => ({ setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() });
it('requires authentication before accessing account totals', async () => {
  mocks.auth.mockResolvedValue(null); const res = response(); await handler({}, res);
  expect(res.status).toHaveBeenCalledWith(401); expect(mocks.collection).not.toHaveBeenCalled();
});
it('returns full database counts rather than a page length', async () => {
  mocks.auth.mockResolvedValue({ uid: 'owner' });
  mocks.execute.mockResolvedValueOnce({ results: [{ data: () => ({ total: 125 }) }] }).mockResolvedValueOnce({ results: [{ data: () => ({ total: 42 }) }] });
  const res = response(); await handler({}, res);
  expect(mocks.collection.mock.calls).toEqual([['newConnectionOrders'], ['tickets']]);
  expect(mocks.where).toHaveBeenCalledTimes(2);
  expect(res.json).toHaveBeenCalledWith({ success: true, bookings: 125, tickets: 42 });
});
it('does not turn a database failure into misleading zero counts', async () => {
  mocks.auth.mockResolvedValue({ uid: 'owner' }); mocks.execute.mockRejectedValue(new Error('offline'));
  const res = response(); await handler({}, res); expect(res.status).toHaveBeenCalledWith(503);
});
