import type { Filter } from '../queries';

export const operatorEscalationFilters: Filter[] = [{ field: 'status', op: 'eq', value: 'operator_pending' }];

export function ticketQueueFilters(value: { type: 'support' | 'service_request'; status?: string; queue?: 'open' | 'overdue' | 'refunding' }, now = Date.now()): Filter[] {
    const filters: Filter[] = [{ field: 'type', op: value.type === 'support' ? 'in' : 'eq', value: value.type === 'support' ? ['support', 'dth_service'] : value.type }];
    if (value.status) filters.push({ field: 'status', op: 'eq', value: value.status });
    else if (value.queue === 'open' && value.type === 'support') filters.push({ field: 'status', op: 'in', value: ['open', 'in_progress'] });
    else if (value.type === 'service_request' && (value.queue === 'overdue' || value.queue === 'refunding')) {
      filters.push({ field: 'status', op: 'eq', value: 'paid' });
      if (value.queue === 'refunding') filters.push({ field: 'payment.status', op: 'eq', value: 'refunding' });
      else filters.push({ field: 'payment.paidAt', op: 'lte', value: new Date(now - 86_400_000).toISOString() });
    }
    return filters;
}
