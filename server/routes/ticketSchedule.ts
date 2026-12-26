import { processTicketMaintenance } from '../models/ticketMaintenance';
import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { logServerError } from '../errorDiagnostics';
export const ticketScheduleRouter = Router();
ticketScheduleRouter.post('/api/internal/tickets/run', async (req, res) => {
  const secret = process.env.TICKET_SCHEDULER_SECRET;
  const supplied = req.headers.authorization?.replace(/^Bearer /, '') || '';
  if (!secret || Buffer.byteLength(secret) !== Buffer.byteLength(supplied) || !timingSafeEqual(Buffer.from(secret), Buffer.from(supplied))) { res.sendStatus(401); return; }
  try {
    res.json({ success: true, ...await processTicketMaintenance() });
  }
  catch (error) { logServerError('POST /api/internal/tickets/run', error); res.setHeader('Retry-After', '60'); res.status(503).json({ success: false, error: 'Ticket maintenance failed. Retry the scheduled job.' }); }
});
