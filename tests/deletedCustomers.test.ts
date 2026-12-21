import { beforeEach, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({ records: new Map<string, any>(), writes: [] as string[] }));
vi.mock('../server/persistence', () => ({ usesFirestore: () => true, documentKey: (id: string) => id }));
vi.mock('../server/models/store', () => ({ DATA_DIR: 'unused' }));
vi.mock('../server/middleware/auth', () => ({ getAdminFirestore: () => ({
  collection: (collection: string) => ({ doc: (id: string) => ({ id, set: async (value: any) => { f.writes.push(collection); f.records.set(id, value); } }) }),
  getAll: async (...refs: { id: string }[]) => refs.map(ref => ({ exists: f.records.has(ref.id), data: () => f.records.get(ref.id) })),
}) }));
import { removeCustomerFromDirectory, visibleCustomers } from '../server/models/deletedCustomers';
beforeEach(() => { f.records.clear(); f.writes = []; });
it('keeps deletion durable across directory reads without touching payments or login accounts', async () => {
  const live = { id: 'airtel_dth_3015222222' }; const test = { id: `${live.id}_test` };
  await removeCustomerFromDirectory(test.id, 'admin@example.com');
  expect(await visibleCustomers([live, test])).toEqual([live]);
  expect(await visibleCustomers([live, test])).toEqual([live]);
  expect(f.writes).toEqual(['server_deleted_customers']);
  expect(f.records.get(test.id)).toMatchObject({ id: test.id, deletedBy: 'admin@example.com' });
});
it('leaves unrelated customers visible and handles an empty page', async () => {
  expect(await visibleCustomers([{ id: 'sun_direct_12345678901' }])).toEqual([{ id: 'sun_direct_12345678901' }]);
  expect(await visibleCustomers([])).toEqual([]);
});
