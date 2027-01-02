import { processTicketMaintenance } from './server/models/ticketMaintenance';
import { startBackgroundWorker } from './server/backgroundWorker';
import { discoveryRouter } from './server/routes/discovery';
import { youpiWebhookRouter } from './server/youpi';
import { newConnectionOrdersRouter } from './server/routes/newConnectionOrders';
import { productionCsp, cspReport } from './server/securityHeaders';
import { rechargeWebhookRouter, rechargeScheduleRouter } from './server/routes/rechargeRecovery';
import { startRechargeRecoveryWorker } from './server/models/rechargeRecovery';
import { usesFirestore } from './server/persistence';
import { checkStartupPersistence } from './server/startupPersistence';
import { brokenLinksRouter } from './server/routes/brokenLinks';
import { dthLookupRouter } from './server/routes/dthLookup';
import { pageHandler, globalErrorHandler } from './server/pages';
import { paymentsRouter } from './server/routes/payments';
import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { createServer } from 'node:http';
import { startReceiptEmailWorker, emailDeliveryConfig } from './server/emailDelivery';
import { emailRouter } from './server/routes/email';
import { customerHistoryRouter } from './server/routes/customerHistory';
import { authConfigRouter } from './server/routes/authConfig';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import helmet from 'helmet';
import { getApps, initializeApp } from 'firebase-admin/app';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import { initStoreFromDisk } from './server/models/store';
import { apiLimiter } from './server/middleware/rateLimiter';
import { ordersRouter } from './server/routes/orders';
import { plansRouter } from './server/routes/plans';
import { adminRouter } from './server/routes/admin';
import { ticketsRouter } from './server/routes/tickets';
import { walletRouter } from './server/routes/wallet';
import { accountSummaryRouter } from './server/routes/accountSummary';
import { rewardsRouter } from './server/routes/rewards';
import { techniciansRouter } from './server/routes/technicians';
import { serviceBrandsRouter } from './server/routes/serviceBrands';
import { servicePaymentsRouter, serviceWebhookRouter } from './server/routes/servicePayments';
import { ticketScheduleRouter } from './server/routes/ticketSchedule';
import { serviceReceiptsRouter } from './server/routes/serviceReceipts';
import { adminTicketsRouter } from './server/routes/adminTickets';
import { aiRouter } from './server/routes/ai';
import { shopRouter } from './server/routes/shop';
import { coreRouter } from './server/routes/core';
import { siteTrafficRouter } from './server/routes/siteTraffic';

dotenv.config();

// Initialize Firebase Admin SDK for server-side token verification
if (!getApps().length) {
  try {
    initializeApp({
      projectId: firebaseConfig.projectId,
    });
  } catch (initErr) {
    console.warn('[firebase-admin] init error:', initErr);
  }
}

// Initialize server disk persistence
if (!usesFirestore()) initStoreFromDisk();

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  await checkStartupPersistence();
  console.log(`[storage] ${usesFirestore() ? 'Firestore shared persistence' : 'Local development files'}`);
  const app = express();
  const httpServer = createServer(app);
  let vite: Awaited<ReturnType<typeof createViteServer>> | undefined;

  // Assumes one trusted proxy hop. Validate both Hosting and direct Cloud Run
  // ingress with controlled requests before changing this trust boundary.
  app.set('trust proxy', 1);

  // 1. Security Headers via Helmet
  app.use(
    helmet({
      contentSecurityPolicy: process.env.NODE_ENV === 'production' ? productionCsp() : false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    })
  );

  // 2. Request Parsing Middleware (Mounted BEFORE route handlers)
  app.use(youpiWebhookRouter);
  app.use(serviceWebhookRouter);
  app.use(rechargeWebhookRouter);
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // 3. Global Rate Limiter for /api routes
  app.use('/api', apiLimiter);
  app.post('/api/csp-report', express.json({ type: 'application/csp-report', limit: '16kb' }), cspReport);

  // 4. Mount MVC API routes
  app.use(coreRouter);
  app.use(siteTrafficRouter);
  app.use(shopRouter);
  app.use(ordersRouter);
  app.use(paymentsRouter);
  app.use(rechargeScheduleRouter);
  app.use(plansRouter);
  app.use(adminRouter);
  app.use(newConnectionOrdersRouter);
  app.use(ticketsRouter);
  app.use(walletRouter);
  app.use(accountSummaryRouter);
  app.use(rewardsRouter);
  app.use(techniciansRouter);
  app.use(serviceBrandsRouter);
  app.use(servicePaymentsRouter);
  app.use(ticketScheduleRouter);
  app.use(serviceReceiptsRouter);
  app.use(adminTicketsRouter);
  app.use(aiRouter);
  app.use(emailRouter);
  app.use(customerHistoryRouter);
  app.use(authConfigRouter);
  app.use(brokenLinksRouter);
  app.use(dthLookupRouter);

  app.use('/api', (_req, res) => { res.status(404).json({ success: false, error: 'API route not found.' }); });

  app.use(discoveryRouter);

  // 5. Vite middleware for development or Static Asset serving in Production
  if (process.env.NODE_ENV !== 'production') {
    vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        ws: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'custom',
    });
    app.use(vite.middlewares);
    app.use(pageHandler(async req => vite!.transformIndexHtml(req.originalUrl, fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8'))));
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use((req, res, next) => {
      let assetPath: string;
      try { assetPath = decodeURIComponent(req.path); } catch { res.status(400).send('Invalid path.'); return; }
      if (/\.(?:cjs|map)(?:$|[.:\s])/i.test(assetPath)) { res.status(404).send('Not found.'); return; }
      next();
    });
    app.use(express.static(distPath, {
      index: false,
      setHeaders(res, filePath) {
        if (filePath === path.join(distPath, 'sw.js')) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Service-Worker-Allowed', '/');
        }
      },
    }));
    app.use(pageHandler(() => fs.readFileSync(path.join(distPath, 'index.html'), 'utf8')));
  }
  app.use(globalErrorHandler);

  try {
    await new Promise<void>((resolve, reject) => {
      const onError = (error: NodeJS.ErrnoException) => reject(error.code === 'EADDRINUSE'
        ? new Error(`Port ${PORT} is already in use. Stop the other DTH Tamizhan server before starting another instance.`) : error);
      httpServer.once('error', onError);
      httpServer.listen(PORT, '0.0.0.0', () => { httpServer.off('error', onError); resolve(); });
    });
  } catch (error) { await vite?.close(); throw error; }
  console.log(`[DTH Tamizhan] Unified Server listening on localhost:${PORT}`);
  const stopEmailWorker = startReceiptEmailWorker();
  // A configured scheduler owns maintenance. Opt in only for a fallback server.
  const maintenanceEnabled = process.env.BACKGROUND_MAINTENANCE_ENABLED === 'true' ||
    (process.env.NODE_ENV === 'production' && !process.env.TICKET_SCHEDULER_SECRET && process.env.BACKGROUND_MAINTENANCE_ENABLED !== 'false');
  const stopMaintenance = maintenanceEnabled
    ? startBackgroundWorker('ticket-maintenance', processTicketMaintenance) : () => {};
  const stopRechargeWorker = startRechargeRecoveryWorker();
  const emailConfig = emailDeliveryConfig();
  console.log(`[email] Brevo ${emailConfig.enabled && emailConfig.configured ? 'enabled' : 'disabled or not configured'}.`);

  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    stopEmailWorker();
    stopMaintenance();
    stopRechargeWorker();
    const timeout = setTimeout(() => process.exit(1), 5000);
    timeout.unref();
    await vite?.close();
    httpServer.closeAllConnections();
    httpServer.close(() => { clearTimeout(timeout); process.exit(0); });
  };
  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());
}

startServer().catch((err) => {
  console.error('[Server Startup Error]', err);
  process.exit(1);
});
