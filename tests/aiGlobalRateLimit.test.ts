import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
vi.mock('../server/rechargeFeature', () => ({ rechargeGuard: (_req: unknown, _res: unknown, next: () => void) => next() }));
vi.mock('../server/controllers/aiController', () => ({ recommendPlans: (_req: unknown, res: any) => res.sendStatus(204) }));
vi.mock('../server/controllers/rechargeAssistant', () => ({ prepareAssistantRecharge: (_req: unknown, res: any) => res.sendStatus(204) }));
vi.mock('../server/middleware/auth', () => ({ verifyAuthToken: async () => null }));
vi.mock('../server/utils/assistantTools', () => ({ executeAssistantTool: vi.fn() }));
vi.mock('../server/utils/aiToolSecurity', () => ({
  aiRequestScope: (_req: unknown, _res: unknown, next: () => void) => next(),
  AiToolAccessDenied: class extends Error { status = 403; },
}));
import { apiLimiter } from '../server/middleware/rateLimiter';
import { aiRouter } from '../server/routes/ai';
let server: Server, base: string;
beforeAll(async () => {
  apiLimiter.resetKey('127.0.0.1');
  const app = express(); app.use(express.json()); app.use('/api', apiLimiter); app.use(aiRouter);
  server = await new Promise<Server>(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });
it('counts each AI request once against the shared global IP window', async () => {
  const paths = ['/api/ai/recommend-plans', '/api/ai/recharge', '/api/ai/refund-draft-check'];
  for (let index = 0; index < 120; index++) {
    const response = await fetch(base + paths[index % 3], { method: 'POST' });
    expect(response.status).toBe(index % 3 === 2 ? 401 : 204);
  }
  expect((await fetch(base + paths[0], { method: 'POST' })).status).toBe(429);
});
