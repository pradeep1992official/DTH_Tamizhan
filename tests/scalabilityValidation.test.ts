// Read-amplification checks with mocked storage; these never load production.
import { beforeEach, expect, it, vi } from 'vitest';
const usage = vi.hoisted(() => ({ collections: vi.fn(async (_name: string) => []), documents: vi.fn(async () => ({ exists: false, data: () => undefined })) }));
vi.mock('../server/persistence', () => ({
  collections: { plans: 'plan_catalog', deletedPlans: 'server_deleted_plans' },
  usesFirestore: () => true,
  readCollection: usage.collections,
  cleanData: (value: unknown) => value,
}));
vi.mock('../server/middleware/auth', () => ({ getSuperAdminEmail: () => 'admin@example.test', getAdminFirestore: () => ({
  doc: () => ({ get: usage.documents }),
  collection: () => ({ doc: () => ({ get: usage.documents }) }),
}) }));
import { planModel } from '../server/models/planModel';
import { readNewConnectionCatalog } from '../server/models/newConnectionCatalog';
import { readServiceBrands } from '../server/models/serviceBrands';
import { ReadCache } from '../server/utils/readCache';

beforeEach(() => { vi.clearAllMocks(); planModel.clearCache(); });

it('coalesces 1,000 simultaneous recharge catalog reads to two collection queries per process', async () => {
  await Promise.all(Array.from({ length: 1000 }, () => planModel.getAll()));
  expect(usage.collections).toHaveBeenCalledTimes(2);
});

it('exposes 5,000 database operations for 1,000 uncached new-connection config reads', async () => {
  await Promise.all(Array.from({ length: 1000 }, () => readNewConnectionCatalog()));
  expect(usage.collections).toHaveBeenCalledTimes(4000);
  expect(usage.documents).toHaveBeenCalledTimes(1000);
});

it('exposes one uncached database read per service brand request', async () => {
  await Promise.all(Array.from({ length: 1000 }, () => readServiceBrands()));
  expect(usage.documents).toHaveBeenCalledTimes(1000);
});

it('shows that ten independent process caches still load ten times', async () => {
  const processes = Array.from({ length: 10 }, () => new ReadCache());
  const load = vi.fn(async () => []);
  await Promise.all(Array.from({ length: 1000 }, (_, i) => processes[i % 10].get('catalog', load)));
  expect(load).toHaveBeenCalledTimes(10);
});
