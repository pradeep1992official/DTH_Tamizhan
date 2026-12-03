import { beforeEach, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
const f = vi.hoisted(() => ({ records: new Map<string, any>(), eligible: vi.fn() }));
vi.mock('../server/models/technicianJobs', () => ({ technicianEligibility: f.eligible }));
function ref(path: string): any { return { path, id: path.split('/').at(-1), get: async () => ({ data: () => f.records.get(path) }) }; }
vi.mock('../server/middleware/auth', () => ({ getAdminFirestore: () => ({ collection: (name: string) => ({ doc: (id: string) => ref(`${name}/${id}`) }), runTransaction: async (callback: any) => {
  const writes: (() => void)[] = []; const result = await callback({ get: (r: any) => r.get(), set: (r: any, data: any) => writes.push(() => f.records.set(r.path, data)), delete: (r: any) => writes.push(() => f.records.delete(r.path)) }); writes.forEach(write => write()); return result;
} }) }));
import { saveTechnicianPush } from '../server/models/technicianPush';
const token = 'fcm_fixture_valid_token_123456789'; const hash = createHash('sha256').update(token).digest('hex');
beforeEach(() => { f.records.clear(); f.eligible.mockReset(); f.eligible.mockResolvedValue({ pins: ['600001'] }); });
it('binds a device to the authenticated approved technician, never a supplied UID', async () => {
  await saveTechnicianPush('tech', { token });
  expect(f.eligible).toHaveBeenCalledWith('tech', expect.anything());
  expect(f.records.get(`server_push_token_owners/${hash}`)).toMatchObject({ uid: 'tech' });
  expect(f.records.get('server_technician_push/tech').devices[hash].token).toBe(token);
  await expect(saveTechnicianPush('tech', { token, uid: 'other' })).rejects.toThrow();
});
it('rejects unapproved accounts and malformed or oversized tokens', async () => {
  f.eligible.mockRejectedValue(new Error('Not approved')); await expect(saveTechnicianPush('tech', { token })).rejects.toThrow(); expect(f.records.size).toBe(0);
  for (const bad of ['short', 'x'.repeat(4097), 'a'.repeat(30) + '/']) await expect(saveTechnicianPush('tech', { token: bad })).rejects.toThrow();
});
it('removes a disabled technician device without removing another account token binding', async () => {
  await saveTechnicianPush('tech', { token }); await saveTechnicianPush('other', { token });
  f.eligible.mockRejectedValue(new Error('Disabled'));
  await saveTechnicianPush('tech', { token }, true);
  expect(f.records.get('server_technician_push/tech').devices).toEqual({});
  expect(f.records.get(`server_push_token_owners/${hash}`).uid).toBe('other');
});
it('bounds the number of stored devices and refreshes existing devices', async () => {
  for (let n = 0; n < 12; n++) await saveTechnicianPush('tech', { token: token + n });
  expect(Object.keys(f.records.get('server_technician_push/tech').devices)).toHaveLength(10);
  await saveTechnicianPush('tech', { token: token + 11 }); expect(Object.keys(f.records.get('server_technician_push/tech').devices)).toHaveLength(10);
});
