import { countAll, field } from '@google-cloud/firestore/pipelines';
import { getAdminFirestore } from '../middleware/auth';

export async function adminBookingReport(from: string, to: string) {
  const base = getAdminFirestore().pipeline().collection('newConnectionOrders');
  const count = async (test: boolean, installed: boolean) => {
    const dateField = field(installed ? 'installedAt' : 'createdAt');
    let query = base.where(field('testMode').equal(test));
    if (installed) query = query.where(dateField.greaterThan(''));
    if (from) query = query.where(dateField.greaterThanOrEqual(new Date(from + 'T00:00:00+05:30').toISOString()));
    if (to) query = query.where(dateField.lessThan(new Date(Date.parse(to + 'T00:00:00+05:30') + 86_400_000).toISOString()));
    const result = await query.aggregate(countAll().as('total')).execute();
    return Number(result.results[0]?.data().total || 0);
  };
  const [liveBookings, liveInstalled, testBookings, testInstalled] = await Promise.all([
    count(false, false), count(false, true), count(true, false), count(true, true),
  ]);
  return { liveBookings, liveInstalled, testBookings, testInstalled };
}
