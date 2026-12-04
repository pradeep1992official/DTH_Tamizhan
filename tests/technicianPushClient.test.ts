import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  supported: vi.fn(async () => true),
  onMessage: vi.fn((_messaging: unknown, _handler: (payload: any) => Promise<void>) => () => {}),
  deleteToken: vi.fn(async () => true),
  beforeAuth: vi.fn(),
  auth: { currentUser: { uid: 'technician' } as { uid: string } | null },
}));
vi.mock('firebase/auth', () => ({ beforeAuthStateChanged: mocks.beforeAuth }));
vi.mock('firebase/messaging', () => ({
  isSupported: mocks.supported, onMessage: mocks.onMessage,
  getMessaging: () => ({}), deleteToken: mocks.deleteToken,
}));
vi.mock('../src/lib/firebase', () => ({ app: {}, auth: mocks.auth }));
vi.mock('../src/lib/paymentAuth', () => ({ paymentAuthHeaders: async () => ({}) }));
vi.mock('../src/lib/pwa', () => ({ registerAppWorker: vi.fn() }));
import { listenForJobPush, observePushAccount } from '../src/lib/technicianPush';

let saved: string | null;
beforeEach(() => {
  vi.clearAllMocks(); saved = null;
  mocks.auth.currentUser = { uid: 'technician' };
  vi.stubGlobal('localStorage', { getItem: () => saved, removeItem: () => { saved = null; } });
  vi.stubGlobal('Notification', { permission: 'granted' });
});
it('does not initialize messaging for ordinary visitors', async () => {
  await listenForJobPush(vi.fn());
  expect(mocks.supported).not.toHaveBeenCalled();
  expect(mocks.onMessage).not.toHaveBeenCalled();
});
it('starts foreground alerts for a subscribed device', async () => {
  saved = JSON.stringify({ uid: 'technician', token: 'token' });
  await listenForJobPush(vi.fn());
  expect(mocks.onMessage).toHaveBeenCalledOnce();
});
it('ignores alerts after the account changes', async () => {
  saved = JSON.stringify({ uid: 'technician', token: 'token' });
  const callback = vi.fn(); await listenForJobPush(callback);
  mocks.auth.currentUser = { uid: 'other' };
  const handler = mocks.onMessage.mock.calls[0][1] as unknown as (payload: unknown) => Promise<void>;
  await handler({ data: { kind: 'technician_job', expiresAt: String(Date.now() + 60_000) } });
  expect(callback).not.toHaveBeenCalled();
});
it('keeps account cleanup registered before sign-in changes', async () => {
  saved = JSON.stringify({ uid: 'technician', token: 'token' });
  observePushAccount();
  mocks.auth.currentUser = null;
  await mocks.beforeAuth.mock.calls[0][1](null);
  expect(mocks.deleteToken).toHaveBeenCalledOnce();
  expect(saved).toBeNull();
});
