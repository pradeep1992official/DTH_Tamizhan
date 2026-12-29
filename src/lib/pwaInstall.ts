import { pwaRole, type PwaRole } from './pwaIdentity';

export type InstallEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};
export type InstallSnapshot = {
  role: PwaRole | null;
  prompt: InstallEvent | null;
  standalone: boolean;
  installed: boolean;
};
const empty: InstallSnapshot = { role: null, prompt: null, standalone: false, installed: false };
let snapshot = empty;
const listeners = new Set<() => void>();
let initialized = false;
function update(next: Partial<InstallSnapshot>) {
  snapshot = { ...snapshot, ...next };
  listeners.forEach(listener => listener());
}
export const installSnapshot = () => snapshot;
export const serverInstallSnapshot = () => empty;
export function subscribeInstall(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// Capture the non-replayable native prompt at startup, before a lazily loaded
// install button mounts. A full document navigation changes the app identity.
export function initializePwaInstall() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  const role = pwaRole(window.location.pathname);
  const mode = window.matchMedia('(display-mode: standalone)');
  const standalone = () => mode.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  update({ role, standalone: standalone() });
  mode.addEventListener?.('change', () => update({ standalone: standalone() }));
  window.addEventListener('beforeinstallprompt', event => {
    if (pwaRole(window.location.pathname) !== role) return;
    event.preventDefault();
    update({ prompt: event as InstallEvent });
  });
  window.addEventListener('appinstalled', () => {
    update({ prompt: null, installed: true });
  });
}

export async function requestPwaInstall(role: PwaRole) {
  const event = snapshot.prompt;
  if (!event || snapshot.role !== role || pwaRole(window.location.pathname) !== role) return false;
  update({ prompt: null });
  try {
    await event.prompt();
    await event.userChoice;
    return true;
  } catch {
    return false;
  }
}
