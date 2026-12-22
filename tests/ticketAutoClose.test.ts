import { beforeEach, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({ query: vi.fn(), ticket: {} as any, reply: undefined as string | undefined, lock: 't1', updates: [] as any[], sets: [] as any[] }));
vi.mock('../server/queries', () => ({ queryRecords: f.query }));
vi.mock('../server/persistence', () => ({ documentKey: (value: string) => value }));
vi.mock('../src/lib/tickets', () => ({ ticketSchema: { parse: (value: unknown) => value } }));
function reference(path: string): any {
  return { path, doc: (id: string) => reference(`${path}/${id}`), collection: (name: string) => reference(`${path}/${name}`), orderBy() { return this; }, limit() { return this; } };
}
vi.mock('../server/middleware/auth', () => ({ getAdminFirestore: () => ({
  collection: reference,
  runTransaction: async (run: any) => run({
    get: async (ref: any) => ref.path.endsWith('/messages') ? { docs: f.reply ? [{ data: () => ({ createdAt: f.reply }) }] : [] } :
      { exists: true, data: () => ref.path === 'tickets/t1' ? f.ticket : ref.path.startsWith('server_ticket_locks') ? { ticketId: f.lock } : undefined },
    update: (ref: any, value: any) => { f.updates.push({ path: ref.path, ...value }); if (ref.path === 'tickets/t1') Object.assign(f.ticket, value); },
    set: (ref: any, value: any) => f.sets.push({ path: ref.path, ...value }),
  }),
}) }));
import { closeInactiveTickets } from '../server/models/ticketAutoClose';
const now = Date.parse('2026-12-22T12:00:00Z');
const cutoff = new Date(now - 30 * 86_400_000).toISOString();
beforeEach(() => {
  vi.clearAllMocks(); f.reply = undefined; f.lock = 't1'; f.updates = []; f.sets = [];
  f.ticket = { id: 't1', uid: 'u1', brand: 'brand', subscriberId: '123', status: 'open', updatedAt: cutoff, statusHistory: [] };
  f.query.mockResolvedValue([{ id: 't1' }]);
});
it('closes at the 30-day boundary, records the reason and releases only its own lock', async () => {
  expect(await closeInactiveTickets(now)).toBe(1);
  expect(f.ticket.statusHistory[0]).toMatchObject({ status: 'closed', event: 'auto_closed_30_days_inactive', by: 'scheduler' });
  expect(f.sets).toEqual(expect.arrayContaining([expect.objectContaining({ active: false, ticketId: 't1' }), expect.objectContaining({ event: 'closed' })]));
  expect(await closeInactiveTickets(now)).toBe(0);
});
it('rechecks concurrent updates inside the transaction', async () => {
  f.ticket.updatedAt = new Date(now - 1000).toISOString();
  expect(await closeInactiveTickets(now)).toBe(0); expect(f.updates).toHaveLength(0);
});
it('honors legacy replies and repairs the activity timestamp', async () => {
  f.reply = new Date(now - 1000).toISOString();
  expect(await closeInactiveTickets(now)).toBe(0);
  expect(f.ticket.status).toBe('open'); expect(f.ticket.updatedAt).toBe(f.reply);
});
it('leaves financial recovery and terminal statuses unchanged', async () => {
  for (const status of ['paid', 'pending_payment', 'expired', 'auto_refunded', 'closed']) {
    f.ticket.status = status; expect(await closeInactiveTickets(now)).toBe(0);
  }
  expect(f.updates).toHaveLength(0);
});
it('does not release a lock owned by a newer ticket', async () => {
  f.lock = 'new-ticket'; await closeInactiveTickets(now);
  expect(f.sets.some(value => value.active === false)).toBe(false);
});
