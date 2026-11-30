import { afterEach, expect, it, vi } from 'vitest';
vi.mock('firebase-admin/app', () => ({ getApp: () => ({ options: { credential: { getAccessToken: async () => ({ access_token: 'test-token' }) } } }), applicationDefault: vi.fn() }));
import { readTechnicianAsset } from '../server/technicianAssetDownload';
afterEach(() => vi.unstubAllGlobals());
it('reads authenticated private bytes without the Storage SDK stream pipeline', async () => {
  const request = vi.fn().mockResolvedValue(new Response(new Uint8Array([1, 2, 3]))); vi.stubGlobal('fetch', request);
  expect(await readTechnicianAsset('technician-private/user/a b')).toEqual(Buffer.from([1, 2, 3]));
  expect(request).toHaveBeenCalledWith(expect.stringContaining('technician-private%2Fuser%2Fa%20b?alt=media'), expect.objectContaining({ headers: { Authorization: 'Bearer test-token' }, redirect: 'error', cache: 'no-store' }));
});
it('rejects failed and oversized responses', async () => {
  const request = vi.fn().mockResolvedValueOnce(new Response('denied', { status: 403 })).mockResolvedValueOnce(new Response(new Uint8Array(5 * 1024 * 1024 + 1))); vi.stubGlobal('fetch', request);
  await expect(readTechnicianAsset('private')).rejects.toThrow('could not be loaded');
  await expect(readTechnicianAsset('private')).rejects.toThrow('size limit');
});
