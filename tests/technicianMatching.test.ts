import { beforeEach, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({ request: { pinCode: '600001' } as any, rows: [] as any[], applications: new Map<string, any>(), filters: [] as any[] }));
vi.mock('@google-cloud/firestore/pipelines', () => ({ field: (name: string) => ({ equal: (value: any) => ({ name, op: 'eq', value }), arrayContains: (value: any) => ({ name, op: 'contains', value }), greaterThan: (value: any) => ({ name, op: 'gt', value }), ascending: () => name }) }));
vi.mock('../server/middleware/auth', () => ({ getAdminFirestore: () => ({
  collection: (name: string) => ({ doc: (id: string) => ({ get: async () => ({ data: () => name === 'server_service_requests' ? f.request : f.applications.get(id) }) }) }),
  pipeline: () => { const filters: any[] = []; let limit = 0; const q: any = { collection: () => q, where: (filter: any) => { filters.push(filter); f.filters.push(filter); return q; }, sort: () => q, limit: (value: number) => { limit = value; return q; }, execute: async () => ({ results: f.rows.filter(row => filters.every(filter => filter.op === 'eq' ? row[filter.name] === filter.value : filter.op === 'contains' ? row[filter.name]?.includes(filter.value) : row[filter.name] > filter.value)).sort((a, b) => a.uid.localeCompare(b.uid)).slice(0, limit).map(row => ({ data: () => row })) }) }; return q; },
}) }));
import { matchingTechnicians } from '../server/models/technicianMatching';
beforeEach(() => { f.request = { pinCode: '600001' }; f.rows = []; f.applications.clear(); f.filters = []; });
it('matches only active and approved technicians covering the exact requested PIN', async () => {
  for (const [uid, active, status, pins] of [['approved', true, 'approved', ['600001']], ['pending', true, 'pending', ['600001']], ['paused', false, 'approved', ['600001']], ['other-pin', true, 'approved', ['600002']], ['stale-pin', true, 'approved', ['600001']]] as const) {
    f.rows.push({ uid, active, pincodes: pins });
    f.applications.set(uid, { status, pincodes: uid === 'stale-pin' ? ['600002'] : pins, name: uid, phone: '9876543210', city: 'Chennai', experienceYears: 2, idNumber: 'PRIVATE' });
  }
  const result = await matchingTechnicians('job');
  expect(result?.technicians.map(row => row.uid)).toEqual(['approved']);
  expect(f.filters).toContainEqual({ name: 'pincodes', op: 'contains', value: '600001' });
  expect(JSON.stringify(result)).not.toContain('PRIVATE');
});
it('returns no match for an uncovered PIN and rejects an invalid saved PIN', async () => {
  expect((await matchingTechnicians('job'))?.technicians).toEqual([]);
  f.request = null; expect(await matchingTechnicians('missing')).toBeNull();
  f.request = { pinCode: '123' }; await expect(matchingTechnicians('job')).rejects.toThrow();
});
