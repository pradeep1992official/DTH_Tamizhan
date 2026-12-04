vi.mock('../server/models/planModel', () => ({ planModel: { getAll: async () => [] } }));
import express from 'express';
import type { Server } from 'node:http';
import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from 'vitest';
import { packInformationFixture } from './fixtures/packInformation';
import { packInformationPath, publishedPackInformation } from '../src/lib/packInformation';
const mock = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('../server/models/publicConnectionCatalog', () => ({ readPublicConnectionCatalog: mock.read }));
import { discoveryRouter } from '../server/routes/discovery';
import { pageHandler, globalErrorHandler } from '../server/pages';

let server: Server; let origin: string;
beforeAll(async () => {
  vi.stubEnv('APP_URL', 'https://example.test');
  const app = express(); app.use(discoveryRouter); app.use(pageHandler(() => '<html><head></head><body><div id="root"></div></body></html>')); app.use(globalErrorHandler);
  await new Promise<void>(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
beforeEach(() => { mock.read.mockReset().mockResolvedValue(packInformationFixture()); });
afterAll(async () => { await new Promise<void>(resolve => server.close(() => resolve())); vi.unstubAllEnvs(); });

describe('published pack information pages', () => {
  it('lists only active non-sample packs from active brands', async () => {
    const response = await fetch(origin + '/packs'); const html = await response.text();
    expect(response.status).toBe(200); expect(html).toContain('Tamil Family HD'); expect(html).toContain('Tamil Box Only');
    expect(html).not.toMatch(/Inactive pack|SAMPLE demonstration|Hidden brand pack/);
    expect(publishedPackInformation(packInformationFixture())).toHaveLength(2);
  });
  it('renders accurate details, canonical metadata, channels and booking links without app scripts', async () => {
    const item = publishedPackInformation(packInformationFixture()).find(item => item.pack.id === 'pack-one')!; const path = packInformationPath(item);
    const response = await fetch(origin + path); const html = await response.text();
    expect(response.status).toBe(200); expect(html).toContain('name="robots" content="index, follow"');
    expect(html).toContain(`rel="canonical" href="https://example.test${path}"`);
    expect(html).toContain('1 channel is listed'); expect(html).not.toContain('Hidden Channel');
    expect(html).toContain('2,000'); expect(html).toContain('for 1 month'); expect(html).toContain('for 3 months');
    expect(html).toContain('/new-connection/book?pack=pack-one&amp;validity=30');
    expect(html).toContain('not been verified in the last 30 days');
    expect(html).not.toMatch(/type="module"|modulepreload|firebase|fonts.googleapis.com/);
    const json = JSON.parse(html.match(/<script id="dth-structured-data"[^>]*>([\s\S]*?)<\/script>/)![1]);
    expect(json['@graph'].filter((node: any) => node['@type'] === 'BreadcrumbList')).toHaveLength(1);
    expect(json['@graph'].find((node: any) => node['@type'] === 'Product').name).toBe('Airtel DTH Tamil Family HD - FULL SET');
  });
  it('adds every published pack to the sitemap and excludes removed packs', async () => {
    const response = await fetch(origin + '/sitemap.xml'); const xml = await response.text();
    expect(response.status).toBe(200); expect(xml).toContain('<loc>https://example.test/packs</loc>');
    for (const item of publishedPackInformation(packInformationFixture())) expect(xml).toContain(`https://example.test${packInformationPath(item)}`);
    expect(xml).not.toMatch(/sample|inactive|hidden-brand-pack/);
  });
  it('returns real noindex 404 responses for unpublished or unknown packs', async () => {
    for (const path of ['/packs/airtel/unknown', '/packs/airtel/inactive-inactive', '/packs/airtel/sample-sample']) {
      const response = await fetch(origin + path); expect(response.status).toBe(404); expect(response.headers.get('x-robots-tag')).toContain('noindex');
    }
  });
  it('redirects renamed pack slugs to the current canonical URL', async () => {
    const response = await fetch(origin + '/packs/airtel/old-name--pack-one', { redirect: 'manual' });
    expect(response.status).toBe(301); expect(response.headers.get('location')).toBe(packInformationPath(publishedPackInformation(packInformationFixture()).find(item => item.pack.id === 'pack-one')!));
  });
  it('escapes untrusted catalog text in both HTML and structured data', async () => {
    const data = packInformationFixture(); data.packs[0].highlights = ['<script>alert("bad")</script>']; mock.read.mockResolvedValue(data);
    const html = await (await fetch(origin + packInformationPath(publishedPackInformation(data).find(item => item.pack.id === 'pack-one')!))).text();
    expect(html).not.toContain('<script>alert('); expect(html).toContain('&lt;script&gt;');
  });
  it('returns temporary 503 responses during catalog outages rather than false 404s or incomplete sitemaps', async () => {
    mock.read.mockRejectedValue(new Error('PRIVATE database error'));
    for (const path of ['/packs', '/sitemap.xml']) {
      const response = await fetch(origin + path); expect(response.status).toBe(503); expect(response.headers.get('retry-after')).toBe('60'); expect(await response.text()).not.toContain('PRIVATE');
    }
  });
});
