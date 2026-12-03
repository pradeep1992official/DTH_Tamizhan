import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({ fetch: vi.fn(), getItem: vi.fn(), setItem: vi.fn() }));
const empty = () => ({ brands: [], packs: [], channels: [], equipment: [], settings: {} });
beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks(); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-16T00:00:00Z'));
  vi.stubGlobal('sessionStorage', { getItem: f.getItem, setItem: f.setItem });
  vi.stubGlobal('fetch', f.fetch);
  f.getItem.mockReturnValue(null);
  f.fetch.mockResolvedValue({ ok: true, json: async () => ({ success: true, catalog: empty() }) });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
it('deduplicates concurrent browser requests through the shared server catalog', async () => {
  const { loadPublicCatalog } = await import('../src/lib/newConnectionPublicCatalog');
  const [a, b] = await Promise.all([loadPublicCatalog(), loadPublicCatalog()]);
  expect(a).toBe(b); expect(f.fetch).toHaveBeenCalledOnce();
  expect(f.fetch).toHaveBeenCalledWith('/api/new-connection/catalog');
  await loadPublicCatalog(); expect(f.fetch).toHaveBeenCalledOnce(); expect(f.setItem).toHaveBeenCalledOnce();
});
it('reuses validated session data after reload and expires it after five minutes', async () => {
  await (await import('../src/lib/newConnectionPublicCatalog')).loadPublicCatalog();
  f.getItem.mockReturnValue(f.setItem.mock.calls[0][1]); vi.resetModules();
  await (await import('../src/lib/newConnectionPublicCatalog')).loadPublicCatalog(); expect(f.fetch).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(5 * 60_000 + 1);
  await (await import('../src/lib/newConnectionPublicCatalog')).loadPublicCatalog(); expect(f.fetch).toHaveBeenCalledTimes(2);
});
it('recovers from failures and unavailable browser storage', async () => {
  f.getItem.mockImplementation(() => { throw new Error('Storage blocked'); });
  f.setItem.mockImplementation(() => { throw new Error('Storage blocked'); });
  const { loadPublicCatalog } = await import('../src/lib/newConnectionPublicCatalog');
  f.fetch.mockRejectedValueOnce(new Error('Network down'));
  await expect(loadPublicCatalog()).rejects.toThrow('Network down');
  expect((await loadPublicCatalog()).brands).toEqual([]);
});
it('rejects malformed session data and unsuccessful server responses', async () => {
  f.getItem.mockReturnValue(JSON.stringify({ expires: Date.now() + 60_000, data: { ...empty(), brands: [{ active: true }] } }));
  const { loadPublicCatalog } = await import('../src/lib/newConnectionPublicCatalog');
  f.fetch.mockResolvedValueOnce({ ok: false });
  await expect(loadPublicCatalog()).rejects.toThrow('Catalog is unavailable');
  expect((await loadPublicCatalog()).brands).toEqual([]); expect(f.fetch).toHaveBeenCalledTimes(2);
});

it('does not let a slow old request overwrite a forced refresh in memory or storage', async () => {
  let finish!: (value: unknown) => void;
  f.fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const { loadPublicCatalog } = await import('../src/lib/newConnectionPublicCatalog');
  const old = loadPublicCatalog();
  f.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ success: true, catalog: { ...empty(), settings: { terms: 'New' } } }) });
  expect((await loadPublicCatalog(true)).settings.terms).toBe('New');
  finish({ ok: true, json: async () => ({ success: true, catalog: { ...empty(), settings: { terms: 'Old' } } }) });
  await old;
  expect((await loadPublicCatalog()).settings.terms).toBe('New');
  expect(f.setItem).toHaveBeenCalledOnce();
});
