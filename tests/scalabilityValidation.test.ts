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
import { readPublicServiceBrands } from '../server/models/serviceBrands';
import { clearPublicConnectionSettings, readPublicConnectionSettings } from '../server/models/publicConnectionSettings';
import { ReadCache } from '../server/utils/readCache';

beforeEach(() => { vi.clearAllMocks(); planModel.clearCache(); clearPublicConnectionSettings(); });

it('coalesces 1,000 simultaneous recharge catalog reads to two collection queries per process', async () => {
  await Promise.all(Array.from({ length: 1000 }, () => planModel.getAll()));
  expect(usage.collections).toHaveBeenCalledTimes(2);
});

it('keeps authoritative full catalog reads fresh', async () => {
  await Promise.all(Array.from({ length: 1000 }, () => readNewConnectionCatalog()));
  expect(usage.collections).toHaveBeenCalledTimes(4000);
  expect(usage.documents).toHaveBeenCalledTimes(1000);
});

it('serves 1,000 public config requests with one document read and no catalog scans', async () => {
  await Promise.all(Array.from({ length: 1000 }, () => readPublicConnectionSettings()));
  expect(usage.documents).toHaveBeenCalledTimes(1); expect(usage.collections).not.toHaveBeenCalled();
});

it('serves 1,000 public brand requests with one document read', async () => {
  await Promise.all(Array.from({ length: 1000 }, () => readPublicServiceBrands()));
  expect(usage.documents).toHaveBeenCalledTimes(1);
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
