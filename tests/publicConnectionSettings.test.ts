import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../server/middleware/auth', () => ({ getAdminFirestore: () => ({ doc: () => ({ get: f.get }) }) }));
import { clearPublicConnectionSettings, readPublicConnectionSettings } from '../server/models/publicConnectionSettings';
beforeEach(() => { clearPublicConnectionSettings(); f.get.mockReset(); });
afterEach(() => vi.useRealTimers());

it('expires public settings after 30 seconds and isolates callers from cached data', async () => {
  vi.useFakeTimers();
  f.get.mockResolvedValue({ data: () => ({ terms: 'Original' }) });
  const first = await readPublicConnectionSettings(); first.terms = 'Changed by caller';
  expect((await readPublicConnectionSettings()).terms).toBe('Original');
  expect(f.get).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(30_001);
  f.get.mockResolvedValue({ data: () => ({ terms: 'Updated' }) });
  expect((await readPublicConnectionSettings()).terms).toBe('Updated');
  expect(f.get).toHaveBeenCalledTimes(2);
});

it('does not cache failed or invalid configuration reads', async () => {
  vi.useFakeTimers();
  f.get.mockRejectedValueOnce(new Error('Quota exhausted'));
  await expect(readPublicConnectionSettings()).rejects.toThrow('Quota exhausted');
  await expect(readPublicConnectionSettings()).rejects.toThrow('Quota exhausted');
  expect(f.get).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(5001);
  f.get.mockResolvedValueOnce({ data: () => ({ advanceMode: 'partial', partialAmount: 0 }) });
  await expect(readPublicConnectionSettings()).rejects.toThrow();
  vi.advanceTimersByTime(5001);
  f.get.mockResolvedValueOnce({ data: () => ({ terms: 'Restored' }) });
  expect((await readPublicConnectionSettings()).terms).toBe('Restored');
  expect(f.get).toHaveBeenCalledTimes(3);
});
