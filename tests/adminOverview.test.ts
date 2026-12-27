import { expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ count: vi.fn(), bookings: vi.fn(), payments: vi.fn(), customers: vi.fn(), archived: vi.fn() }));
vi.mock('../server/queries', () => ({ countRecords: mocks.count, queryRecords: mocks.archived }));
vi.mock('../server/models/newConnectionManagement', () => ({ countConnectionQueue: mocks.bookings }));
vi.mock('../server/models/paymentPages', () => ({ parsePage: (value: unknown) => value, paymentPage: mocks.payments }));
vi.mock('../server/models/customerDirectoryPage', () => ({ customerDirectoryPage: mocks.customers }));
import { adminOverviewCounts } from '../server/models/adminOverview';
import { canArchiveTestTicket, isArchivedTestTicket, isOperationalRefundTicket, type Ticket } from '../src/lib/tickets';
import { ticketQueueFilters, operatorEscalationFilters } from '../server/models/adminQueueFilters';

it('counts every page, uses the destination queue predicates and distinguishes missing mode and failed counts', async () => {
  const now = new Date('2026-12-26T00:00:00.000Z');
  mocks.archived.mockResolvedValue([]);
  mocks.bookings.mockResolvedValue({ live: 3, test: 0, unknown: 0 });
  mocks.count.mockImplementation(async (collection, filters) => {
    if (collection === 'server_service_requests') throw Error('unavailable');
    const mode = filters.find((filter: { field: string }) => filter.field === 'payment.testMode');
    return mode ? Number(mode.value) : 2;
  });
  mocks.payments.mockResolvedValueOnce({ orders: [{ paymentStatus: 'paid', rechargeStatus: 'processing' }], nextCursor: 'orders-page-2' })
    .mockResolvedValueOnce({ orders: [{ paymentStatus: 'paid', rechargeStatus: 'pending', testMode: true }, { paymentStatus: 'failed', rechargeStatus: 'pending' }], nextCursor: null });
  mocks.customers.mockResolvedValueOnce({ customers: [], nextCursor: 'customers-page-2' })
    .mockResolvedValueOnce({ customers: [{ nextRechargeDate: '2027-01-02' }], nextCursor: null });
  expect(await adminOverviewCounts(now)).toMatchObject({
    pending: { live: 1, test: 1 }, contact: { live: 3 }, refunding: { live: 0, test: 1, unknown: 1 }, renewals: 1, technician: null,
  });
  expect(mocks.payments).toHaveBeenCalledWith({ limit: 100, cursor: 'orders-page-2' }, undefined, false);
  expect(mocks.bookings.mock.calls.map(([query]) => query)).toEqual([{ status: 'received' }, { stage: 'scheduling' }, { awaiting: 'true' }, { status: 'refund_initiated' }]);
  expect(mocks.count).toHaveBeenCalledWith('tickets', ticketQueueFilters({ type: 'support', queue: 'open' }, now.getTime()));
  expect(mocks.count).toHaveBeenCalledWith('tickets', expect.arrayContaining([{ field: 'payment.paidAt', op: 'lte', value: '2026-12-25T00:00:00.000Z' }]));
  expect(mocks.count).toHaveBeenCalledWith('server_service_requests', operatorEscalationFilters);
});


import { formatOverviewCount } from '../src/components/Admin/AdminOverview';
it('hides test counts from the overview but retains unresolved legacy records', () => {
  expect(formatOverviewCount({ live: 0, test: 0 })).toBe('0 live');
  expect(formatOverviewCount({ live: 2, test: 6 })).toBe('2 live');
  expect(formatOverviewCount({ live: 0, test: 1, unknown: 1 })).toBe('0 live · 1 mode not recorded');
  expect(formatOverviewCount(3)).toBe('3');
  expect(formatOverviewCount(null)).toBe('Unavailable');
  expect(formatOverviewCount({ live: 0, test: 2 }, true)).toBe('Loading...');
});


it('excludes only explicitly archived legacy test refunds and never verified live ones', async () => {
  const legacy = { adminTestArchived: true, payment: {} } as Ticket;
  const live = { adminTestArchived: true, payment: { testMode: false } } as Ticket;
  const knownTest = { payment: { testMode: true } } as Ticket;
  expect(isArchivedTestTicket(legacy)).toBe(true);
  expect(isOperationalRefundTicket(legacy)).toBe(false);
  expect(isOperationalRefundTicket(live)).toBe(true);
  expect(isOperationalRefundTicket(knownTest)).toBe(false);
  expect(isOperationalRefundTicket({ payment: {} } as Ticket)).toBe(true);
  mocks.count.mockResolvedValue(0);
  mocks.count.mockImplementation(async (collection, filters) => {
    const mode = filters.find((filter: { field: string }) => filter.field === 'payment.testMode');
    return mode ? 0 : 1;
  });
  mocks.bookings.mockResolvedValue({ live: 0, test: 0 });
  mocks.payments.mockResolvedValue({ orders: [], nextCursor: null });
  mocks.customers.mockResolvedValue({ customers: [], nextCursor: null });
  mocks.archived.mockResolvedValue([legacy, live]);
  expect(await adminOverviewCounts(new Date('2026-12-26T00:00:00.000Z'))).toMatchObject({
    overdue: { live: 0, test: 0, unknown: 0 }, refunding: { live: 0, test: 0, unknown: 0 },
  });
});

it('permits archive only for admin-confirmed test or legacy refund-in-progress records', () => {
  const record = { type: 'service_request', status: 'paid', payment: { status: 'refunding' } } as Ticket;
  expect(canArchiveTestTicket(record)).toBe(true);
  expect(canArchiveTestTicket({ ...record, payment: { ...record.payment, testMode: false } })).toBe(false);
  expect(canArchiveTestTicket({ ...record, payment: { ...record.payment, status: 'paid' } })).toBe(false);
  expect(canArchiveTestTicket({ ...record, type: 'support' })).toBe(false);
});
