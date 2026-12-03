import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { notifyCatalogChanged, subscribeCatalogRefresh } from '../src/lib/catalogRefresh';
let browser: EventTarget & { setInterval: typeof setInterval; clearInterval: typeof clearInterval; localStorage: { setItem: ReturnType<typeof vi.fn> } };
let page: EventTarget & { visibilityState: string };
beforeEach(() => {
  vi.useFakeTimers();
  browser = Object.assign(new EventTarget(), { setInterval, clearInterval, localStorage: { setItem: vi.fn() } });
  page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  vi.stubGlobal('window', browser); vi.stubGlobal('document', page);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('ignores older responses, refreshes on edits and cleans up on unsubscribe', async () => {
  const finishes: ((value: string) => void)[] = [];
  const load = vi.fn(() => new Promise<string>(resolve => finishes.push(resolve)));
  const apply = vi.fn(); const stop = subscribeCatalogRefresh('plans', load, apply);
  await vi.advanceTimersByTimeAsync(60_000); expect(load).toHaveBeenCalledOnce();
  notifyCatalogChanged('plans');
  finishes[1]('new'); await Promise.resolve();
  finishes[0]('old'); await Promise.resolve();
  expect(apply.mock.calls).toEqual([['new']]); expect(load).toHaveBeenLastCalledWith(true);
  stop(); browser.dispatchEvent(new Event('focus')); await vi.advanceTimersByTimeAsync(60_000);
  expect(load).toHaveBeenCalledTimes(2); expect(vi.getTimerCount()).toBe(0);
});

it('revalidates on focus, visible intervals and cross-tab storage changes', async () => {
  const load = vi.fn(async () => 'data');
  const stop = subscribeCatalogRefresh('plans', load, vi.fn());
  await vi.advanceTimersByTimeAsync(60_000); expect(load).toHaveBeenCalledTimes(2);
  page.visibilityState = 'hidden'; await vi.advanceTimersByTimeAsync(60_000); expect(load).toHaveBeenCalledTimes(2);
  page.visibilityState = 'visible'; browser.dispatchEvent(new Event('focus'));
  browser.dispatchEvent(Object.assign(new Event('storage'), { key: 'dth:catalog-change:plans' }));
  expect(load).toHaveBeenCalledTimes(4); expect(load).toHaveBeenLastCalledWith(true);
  stop();
});

it('still broadcasts same-tab changes if browser storage is denied', () => {
  browser.localStorage.setItem.mockImplementation(() => { throw new Error('Denied'); });
  const changed = vi.fn(); browser.addEventListener('plans', changed);
  expect(() => notifyCatalogChanged('plans')).not.toThrow(); expect(changed).toHaveBeenCalledOnce();
});
