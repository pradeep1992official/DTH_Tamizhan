import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('../src/lib/paymentAuth', () => ({ paymentAuthHeaders: async () => ({}) }));
let browser: EventTarget;
let stops: (() => void)[];
const fetcher = vi.fn();
beforeEach(() => {
  vi.resetModules(); vi.useFakeTimers(); fetcher.mockReset(); stops = [];
  browser = Object.assign(new EventTarget(), { setInterval, clearInterval, localStorage: { setItem: vi.fn() } });
  vi.stubGlobal('window', browser);
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  vi.stubGlobal('fetch', fetcher);
  fetcher.mockResolvedValue({ ok: true, json: async () => ({ success: true, settings: { enabled: true } }) });
});
afterEach(() => { stops.forEach(stop => stop()); vi.useRealTimers(); vi.unstubAllGlobals(); });
const settle = () => vi.advanceTimersByTimeAsync(0);
const response = (enabled: boolean) => ({ ok: true, json: async () => ({ success: true, settings: { enabled } }) });

it('shares one refresh lifecycle across mounted displays and refreshes on expiry and focus', async () => {
  const { subscribeRewardsSettings } = await import('../src/lib/useRewards');
  const first = vi.fn(), second = vi.fn();
  stops.push(subscribeRewardsSettings(first), subscribeRewardsSettings(second));
  await settle(); expect(fetcher).toHaveBeenCalledOnce(); expect(first).toHaveBeenCalled(); expect(second).toHaveBeenCalled();
  fetcher.mockResolvedValue(response(false));
  await vi.advanceTimersByTimeAsync(30_000);
  expect(fetcher).toHaveBeenCalledTimes(2); expect(first).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }));
  browser.dispatchEvent(new Event('focus')); await settle(); expect(fetcher).toHaveBeenCalledTimes(3);
  stops.forEach(stop => stop()); stops = [];
  expect(vi.getTimerCount()).toBe(0);
});

it('retries an initial failure and refreshes after same-tab and cross-tab settings edits', async () => {
  const { subscribeRewardsSettings, notifyRewardsSettingsChanged } = await import('../src/lib/useRewards');
  fetcher.mockRejectedValueOnce(new Error('Unavailable'));
  const apply = vi.fn(), failed = vi.fn(); stops.push(subscribeRewardsSettings(apply, failed));
  await settle(); expect(failed).toHaveBeenCalledOnce(); expect(apply).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(30_000); expect(apply).toHaveBeenCalled();
  fetcher.mockResolvedValue(response(false)); notifyRewardsSettingsChanged(); await settle();
  expect(apply).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }));
  browser.dispatchEvent(Object.assign(new Event('storage'), { key: 'dth:catalog-change:rewards_settings_updated' }));
  await settle(); expect(fetcher).toHaveBeenCalledTimes(4);
});

it('discards an old settings response after an admin-change refresh', async () => {
  const { subscribeRewardsSettings, notifyRewardsSettingsChanged } = await import('../src/lib/useRewards');
  let finish!: (value: unknown) => void;
  fetcher.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const apply = vi.fn(); stops.push(subscribeRewardsSettings(apply));
  fetcher.mockResolvedValue(response(false)); notifyRewardsSettingsChanged(); await settle();
  finish(response(true)); await settle();
  expect(apply).toHaveBeenCalledOnce(); expect(apply).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }));
});
