import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({
  checkpoint: {} as any, acquire: vi.fn(), renew: vi.fn(), release: vi.fn(), dispatch: vi.fn(),
  connections: vi.fn(), expire: vi.fn(), query: vi.fn(), receipt: vi.fn(), refunds: vi.fn(), emails: vi.fn(),
}));
vi.mock('../server/persistence', () => ({ acquireStorageLease: f.acquire }));
vi.mock('../server/middleware/auth', () => ({ getAdminFirestore: () => ({ collection: () => ({ doc: () => ({
  get: async () => ({ data: () => ({ ...f.checkpoint }) }),
  set: async (value: any) => { Object.assign(f.checkpoint, value); },
}) }) }) }));
vi.mock('../server/queries', () => ({ queryRecords: f.query }));
vi.mock('../server/models/serviceDispatch', () => ({ processServiceDispatch: f.dispatch }));
vi.mock('../server/models/newConnectionNotifications', () => ({ processConnectionNotifications: f.connections }));
vi.mock('../server/models/serviceSchedule', () => ({ expireUnpaidServiceRequests: f.expire }));
vi.mock('../server/models/serviceReceipts', () => ({ ensureServiceReceipt: f.receipt }));
vi.mock('../server/models/serviceRefunds', () => ({ processOverdueServiceRefunds: f.refunds }));
vi.mock('../server/models/ticketNotifications', () => ({ processTicketNotifications: f.emails }));
vi.mock('../server/models/ticketAutoClose', () => ({ closeInactiveTickets: vi.fn().mockResolvedValue(0) }));
import { processTicketMaintenance } from '../server/models/ticketMaintenance';

beforeEach(() => {
  vi.resetAllMocks(); f.checkpoint = {};
  f.renew.mockResolvedValue(undefined); f.release.mockResolvedValue(undefined);
  f.acquire.mockResolvedValue({ renew: f.renew, release: f.release });
  f.dispatch.mockResolvedValue({ timedOut: 0, notified: 0, emailed: 0 });
  f.query.mockResolvedValue([]);
});
afterEach(() => vi.useRealTimers());

it('runs dispatch every minute but ticket recovery only every five minutes', async () => {
  await processTicketMaintenance(1_000_000);
  expect(await processTicketMaintenance(1_030_000)).toEqual({ skipped: true });
  await processTicketMaintenance(1_060_000);
  expect(f.dispatch).toHaveBeenCalledTimes(2); expect(f.connections).toHaveBeenCalledTimes(2);
  expect(f.expire).toHaveBeenCalledTimes(1); expect(f.refunds).toHaveBeenCalledTimes(1);
  await processTicketMaintenance(1_300_000);
  expect(f.expire).toHaveBeenCalledTimes(2); expect(f.emails).toHaveBeenCalledTimes(2);
  expect(f.release).toHaveBeenCalledTimes(4);
});

it('performs no queue queries when another instance owns the lease', async () => {
  f.acquire.mockResolvedValue(null);
  expect(await processTicketMaintenance()).toEqual({ busy: true });
  expect(f.dispatch).not.toHaveBeenCalled(); expect(f.query).not.toHaveBeenCalled();
});

it('releases ownership on errors and leaves recovery eligible for retry', async () => {
  f.refunds.mockRejectedValueOnce(new Error('storage unavailable'));
  await expect(processTicketMaintenance(1_000_000)).rejects.toThrow('storage unavailable');
  expect(f.release).toHaveBeenCalledOnce(); expect(f.checkpoint.nextRecoveryAt).toBeUndefined();
  await processTicketMaintenance(1_060_000);
  expect(f.refunds).toHaveBeenCalledTimes(2); expect(f.checkpoint.nextRecoveryAt).toBe(1_360_000);
});

it('renews ownership while a slow provider stage is waiting', async () => {
  vi.useFakeTimers();
  let finish!: () => void;
  f.dispatch.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  const work = processTicketMaintenance(1_000_000);
  await vi.advanceTimersByTimeAsync(90_000);
  expect(f.renew).toHaveBeenCalledTimes(3);
  finish(); await work;
  expect(f.release).toHaveBeenCalledOnce(); expect(vi.getTimerCount()).toBe(0);
});

it('stops processing and releases the lease if ownership renewal fails', async () => {
  f.renew.mockRejectedValueOnce(new Error('Shared worker lease expired.'));
  await expect(processTicketMaintenance(1_000_000)).rejects.toThrow('lease expired');
  expect(f.connections).not.toHaveBeenCalled(); expect(f.query).not.toHaveBeenCalled();
  expect(f.checkpoint.nextRunAt).toBeUndefined(); expect(f.release).toHaveBeenCalledOnce();
});
