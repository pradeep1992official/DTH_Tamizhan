import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({ query: vi.fn(), get: vi.fn() }));
vi.mock('../server/queries', () => ({ queryRecords: f.query }));
vi.mock('../server/middleware/auth', () => ({ getAdminFirestore: () => ({ doc: () => ({ get: f.get }) }) }));
import { clearPublicConnectionCatalog, readPublicConnectionCatalog } from '../server/models/publicConnectionCatalog';
import { clearPublicConnectionSettings } from '../server/models/publicConnectionSettings';
beforeEach(() => {
  vi.resetAllMocks(); clearPublicConnectionCatalog(); clearPublicConnectionSettings();
  f.get.mockResolvedValue({ data: () => ({ terms: 'Terms' }) });
  f.query.mockImplementation(async (collection: string) => collection === 'dthBrands'
    ? [{ id: 'brand', name: 'Brand', slug: 'brand', active: true, internalNote: 'must not escape' }] : []);
});
afterEach(() => vi.useRealTimers());

it('serves 1,000 visitors from one active-only catalog load and strips unknown fields', async () => {
  const results = await Promise.all(Array.from({ length: 1000 }, () => readPublicConnectionCatalog()));
  expect(f.query).toHaveBeenCalledTimes(4); expect(f.get).toHaveBeenCalledOnce();
  for (const collection of ['dthBrands', 'dthPacks', 'dthChannels', 'dthEquipmentOffers']) {
    expect(f.query).toHaveBeenCalledWith(collection, [{ field: 'active', op: 'eq', value: true }]);
  }
  expect(results[0].brands[0]).toMatchObject({ id: 'brand', name: 'Brand' });
  expect(results[0].brands[0]).not.toHaveProperty('internalNote');
  results[0].brands[0].name = 'Local mutation';
  expect(results[1].brands[0].name).toBe('Brand');
});

it('expires the shared catalog and permits explicit invalidation after edits', async () => {
  vi.useFakeTimers(); await readPublicConnectionCatalog();
  clearPublicConnectionCatalog(); await readPublicConnectionCatalog();
  expect(f.query).toHaveBeenCalledTimes(8);
  vi.advanceTimersByTime(30_001); await readPublicConnectionCatalog();
  expect(f.query).toHaveBeenCalledTimes(12);
});

it('throttles database failures rather than returning a partial catalog', async () => {
  vi.useFakeTimers(); f.query.mockRejectedValueOnce(new Error('Quota'));
  await expect(readPublicConnectionCatalog()).rejects.toThrow('Quota');
  const count = f.query.mock.calls.length;
  await expect(readPublicConnectionCatalog()).rejects.toThrow('Quota');
  expect(f.query).toHaveBeenCalledTimes(count);
  vi.advanceTimersByTime(5001);
  expect((await readPublicConnectionCatalog()).brands).toHaveLength(1);
});
