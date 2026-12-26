import { isResourceExhausted } from './errorDiagnostics';

// In-process fallback workers. External schedulers remain necessary on Cloud Run.
export function startBackgroundWorker(name: string, work: () => Promise<unknown>, intervalMs = 60_000) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  let failures = 0;
  const schedule = (delay: number) => {
    if (stopped) return;
    timer = setTimeout(() => void tick(), delay);
    timer.unref();
  };
  const tick = async () => {
    let delay = intervalMs;
    try { await work(); failures = 0; }
    catch (error) {
      const code = (error as { code?: unknown })?.code;
      const quota = isResourceExhausted(error);
      delay = Math.min(60 * 60_000, (quota ? 15 * 60_000 : intervalMs) * 2 ** Math.min(failures++, 6));
      // Log codes only: SDK messages may contain project or customer details.
      console.warn(`[${name}] Maintenance deferred`, { code: typeof code === 'number' || (typeof code === 'string' && /^[A-Za-z0-9_.-]{1,50}$/.test(code)) ? code : 'unknown', retryInSeconds: delay / 1000 });
    }
    schedule(delay);
  };
  schedule(intervalMs);
  return () => { stopped = true; clearTimeout(timer); };
}
