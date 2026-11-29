import { Router } from 'express';
import { verifyAuthToken } from '../middleware/auth';
import { getWallet } from '../models/wallet';

export const walletRouter = Router();
walletRouter.get('/api/wallet', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const caller = await verifyAuthToken(req);
  if (!caller) { res.status(401).json({ success: false, error: 'Please sign in to view your wallet.' }); return; }
  const cursor = req.query.cursor;
  if (cursor !== undefined && (typeof cursor !== 'string' || cursor.length > 512)) { res.status(400).json({ success: false, error: 'Invalid history page.' }); return; }
  try { res.json({ success: true, ...await getWallet(caller.uid, cursor as string | undefined) }); }
  catch (error) { const invalid = error instanceof Error && (error.message === 'INVALID_CURSOR' || error instanceof SyntaxError); res.status(invalid ? 400 : 503).json({ success: false, error: invalid ? 'Invalid history page.' : 'Wallet is temporarily unavailable. Please retry.' }); }
});
