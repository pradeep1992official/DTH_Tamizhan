import { expect, it, vi } from 'vitest';
import { adminBookingStatusUpdate } from '../src/lib/adminBookingStatus';
import type { NewConnectionOrder } from '../src/lib/newConnectionOrders';

it('blocks a bare Received save and sends an intentional transition', async () => {
  const order = { status: 'received' } as NewConnectionOrder;
  const post = vi.fn();
  const save = (selected?: string) => {
    const payload = adminBookingStatusUpdate(order, { status: 'contacted', visibleNote: ' ' }, selected);
    if (payload) post(payload);
  };
  save();
  expect(post).not.toHaveBeenCalled();
  save('contacted');
  expect(post).toHaveBeenCalledExactlyOnceWith({ status: 'contacted', visibleNote: '', privateNote: '', reason: '' });
});

it('keeps notes, provider edits, explicit cancellation and scheduling', () => {
  const order = { status: 'booked', providerBookingId: 'B1' } as NewConnectionOrder;
  expect(adminBookingStatusUpdate(order, { providerBookingId: ' B1 ' })).toBeNull();
  expect(adminBookingStatusUpdate(order, { privateNote: 'note' })).toMatchObject({ status: 'booked', privateNote: 'note' });
  expect(adminBookingStatusUpdate(order, { cancellationResponse: 'accepted', reason: 'requested' })).toMatchObject({ status: 'cancelled', cancellationResponse: 'accepted' });
  expect(adminBookingStatusUpdate(order, { date: '2026-12-30', slot: 'Morning' }, 'scheduled')).toMatchObject({ status: 'scheduled', schedule: { date: '2026-12-30', slot: 'Morning' } });
});
