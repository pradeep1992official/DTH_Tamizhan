import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({ orders: vi.fn() }));
vi.mock('../server/models/paidRechargeOrders', () => ({ getRechargeOrders: f.orders }));
import { clearReportReads, readReportOrders } from '../server/models/reportReads';
beforeEach(() => { clearReportReads(); f.orders.mockReset(); });
afterEach(() => vi.useRealTimers());
it('shares reconciled report data for 30 seconds without changing statuses or provenance', async () => {
  vi.useFakeTimers();
  const rows = [{ orderId: 'legacy', rechargeStatus: 'failed', paymentStatus: 'paid', testMode: false }];
  f.orders.mockResolvedValue(rows);
  const results = await Promise.all(Array.from({ length: 1000 }, () => readReportOrders()));
  expect(f.orders).toHaveBeenCalledOnce(); expect(results[0]).toEqual(rows);
  vi.advanceTimersByTime(30_001); await readReportOrders(); expect(f.orders).toHaveBeenCalledTimes(2);
});
