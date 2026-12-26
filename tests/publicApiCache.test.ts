import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

const f = vi.hoisted(() => ({ plans: vi.fn(), operators: vi.fn() }));
vi.mock('../server/models/planModel', () => ({ planModel: { getAll: f.plans } }));
vi.mock('../server/models/sharedStore', () => ({ readOperators: f.operators }));

import { plansController } from '../server/controllers/plansController';
import { listOperators } from '../server/controllers/coreController';

let server: Server;
let origin: string;
beforeAll(async () => {
  f.plans.mockResolvedValue([]);
  f.operators.mockResolvedValue([]);
  const app = express();
  app.get('/api/catalog', plansController.listCatalog);
  app.get('/api/plans', plansController.list);
  app.get('/api/operators', listOperators);
  await new Promise<void>(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });

it.each(['/api/catalog', '/api/plans', '/api/operators'])('%s is shared-cacheable only as public display data', async path => {
  const response = await fetch(origin + path);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('public, max-age=30, s-maxage=30');
});
