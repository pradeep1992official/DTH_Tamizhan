import { afterEach, expect, it, vi } from 'vitest';
import { startBackgroundWorker } from '../server/backgroundWorker';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('polls once a minute without overlapping slow runs and stops cleanly', async () => {
  vi.useFakeTimers();
  let finish!: () => void;
  const work = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  const stop = startBackgroundWorker('test', work);
  await vi.advanceTimersByTimeAsync(59_999); expect(work).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1); expect(work).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(180_000); expect(work).toHaveBeenCalledTimes(1);
  stop(); finish(); await vi.advanceTimersByTimeAsync(120_000);
  expect(work).toHaveBeenCalledTimes(1);
});

it('backs off on quota failures and returns to normal polling after success', async () => {
  vi.useFakeTimers(); vi.spyOn(console, 'warn').mockImplementation(() => {});
  const work = vi.fn().mockRejectedValueOnce({ code: 8 }).mockResolvedValue(undefined);
  const stop = startBackgroundWorker('test', work);
  await vi.advanceTimersByTimeAsync(60_000); expect(work).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(15 * 60_000 - 1); expect(work).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1); expect(work).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(60_000); expect(work).toHaveBeenCalledTimes(3);
  stop();
});

it('caps repeated quota backoff at one hour', async () => {
  vi.useFakeTimers(); vi.spyOn(console, 'warn').mockImplementation(() => {});
  const work = vi.fn().mockRejectedValue({ code: 'RESOURCE_EXHAUSTED' });
  const stop = startBackgroundWorker('test', work);
  for (const delay of [60_000, 15 * 60_000, 30 * 60_000, 60 * 60_000, 60 * 60_000]) {
    await vi.advanceTimersByTimeAsync(delay);
  }
  expect(work).toHaveBeenCalledTimes(5);
  stop();
});
