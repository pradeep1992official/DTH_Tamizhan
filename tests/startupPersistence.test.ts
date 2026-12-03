import { afterEach, expect, it, vi } from 'vitest';
import { checkStartupPersistence } from '../server/startupPersistence';
afterEach(() => vi.restoreAllMocks());
it('permits normal startup after the storage check succeeds', async () => {
  const check = vi.fn().mockResolvedValue(undefined);
  await checkStartupPersistence(check); expect(check).toHaveBeenCalledOnce();
});
it('keeps HTTP available during a daily read quota outage', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  await checkStartupPersistence(async () => { throw { code: 8 }; });
  expect(warn).toHaveBeenCalledOnce();
});
it.each([7, 16, undefined])('still fails startup on credentials or other storage errors (%s)', async code => {
  const error = Object.assign(new Error('Storage unavailable'), { code });
  await expect(checkStartupPersistence(async () => { throw error; })).rejects.toBe(error);
});
