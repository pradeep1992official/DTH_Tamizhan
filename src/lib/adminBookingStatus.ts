import type { NewConnectionOrder } from './newConnectionOrders';

export function adminBookingStatusUpdate(order: NewConnectionOrder, fields: Record<string, string>, selectedStatus: string = order.status) {
  const response = fields.cancellationResponse;
  const status = response === 'accepted' ? 'cancelled' : response === 'declined' ? order.status : selectedStatus;
  const visibleNote = fields.visibleNote?.trim() || '';
  const privateNote = fields.privateNote?.trim() || '';
  const providerCustomerId = fields.providerCustomerId?.trim();
  const providerBookingId = fields.providerBookingId?.trim();
  const changedCustomerId = providerCustomerId && providerCustomerId !== order.providerCustomerId;
  const changedBookingId = providerBookingId && providerBookingId !== order.providerBookingId;
  if (status === order.status && !response && !visibleNote && !privateNote && !changedCustomerId && !changedBookingId) return null;
  return {
    status, visibleNote, privateNote, reason: fields.reason?.trim() || '',
    ...(changedCustomerId ? { providerCustomerId } : {}),
    ...(changedBookingId ? { providerBookingId } : {}),
    ...(response ? { cancellationResponse: response } : {}),
    ...(status === 'scheduled' && order.status !== 'scheduled' && !response ? { schedule: { date: fields.date, slot: fields.slot } } : {}),
  };
}
