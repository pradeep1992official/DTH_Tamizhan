// Fixed public catalog notifications contain no account or subscriber data.
const keyFor = (event: string) => `dth:catalog-change:${event}`;
export function notifyCatalogChanged(event: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(event));
  try { window.localStorage.setItem(keyFor(event), `${Date.now()}:${Math.random()}`); } catch { /* Optional cross-tab notification. */ }
}

export function subscribeCatalogRefresh<T>(event: string, load: (force: boolean) => Promise<T>, apply: (value: T) => void,
  onError?: (error: Error) => void, intervalMs = 60_000) {
  let active = true; let generation = 0; let loading = 0;
  const refresh = (force = false) => {
    if (!force && loading > 0) return;
    const current = ++generation;
    loading++;
    void load(force).then(value => { if (active && current === generation) apply(value); })
      .catch(error => { if (active && current === generation) onError?.(error instanceof Error ? error : new Error(String(error))); })
      .finally(() => { loading--; });
  };
  refresh();
  if (typeof window === 'undefined') return () => { active = false; };
  const visible = () => { if (document.visibilityState !== 'hidden') refresh(); };
  const focused = () => { if (document.visibilityState !== 'hidden') refresh(true); };
  const changed = () => refresh(true);
  const storage = (message: StorageEvent) => { if (message.key === keyFor(event)) refresh(true); };
  window.addEventListener(event, changed); window.addEventListener('storage', storage);
  window.addEventListener('focus', focused); document.addEventListener('visibilitychange', focused);
  const timer = window.setInterval(visible, intervalMs);
  return () => {
    active = false; generation++;
    window.clearInterval(timer); window.removeEventListener(event, changed); window.removeEventListener('storage', storage);
    window.removeEventListener('focus', focused); document.removeEventListener('visibilitychange', focused);
  };
}
