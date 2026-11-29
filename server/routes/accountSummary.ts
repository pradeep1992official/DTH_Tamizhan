import { Router } from 'express';
import { countAll, field } from '@google-cloud/firestore/pipelines';
import { getAdminFirestore, verifyAuthToken } from '../middleware/auth';

export const accountSummaryRouter = Router();
accountSummaryRouter.get('/api/account/summary', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const caller = await verifyAuthToken(req);
  if (!caller) { res.status(401).json({ success: false }); return; }
  try {
    const count = async (collection: string) => {
      const snapshot = await getAdminFirestore().pipeline().collection(collection)
        .where(field('uid').equal(caller.uid)).aggregate(countAll().as('total')).execute();
      return Number(snapshot.results[0]?.data().total ?? 0);
    };
    const [bookings, tickets] = await Promise.all([count('newConnectionOrders'), count('tickets')]);
    res.json({ success: true, bookings, tickets });
  } catch { res.status(503).json({ success: false, error: 'Account totals are temporarily unavailable.' }); }
});
