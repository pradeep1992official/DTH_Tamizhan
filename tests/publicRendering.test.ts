vi.mock('../server/models/planModel', () => ({ planModel: { getAll: async () => [] } }));
import express from 'express';
import type { Server } from 'node:http';
import fs from 'node:fs';
import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
vi.mock('../server/models/publicConnectionCatalog', () => ({ readPublicConnectionCatalog: async () => ({ brands: [], packs: [], channels: [], equipment: [], settings: {} }) }));
import { pageHandler, globalErrorHandler } from '../server/pages';
import { discoveryRouter } from '../server/routes/discovery';
import { locationPath, serviceLocations } from '../src/lib/locationContent';

let server: Server; let origin: string;
beforeAll(async () => {
  vi.stubEnv('APP_URL', 'https://example.test');
  const app = express(); app.use(discoveryRouter);
  app.use(pageHandler(() => fs.readFileSync('index.html', 'utf8'))); app.use(globalErrorHandler);
  await new Promise<void>(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => { await new Promise<void>(resolve => server.close(() => resolve())); vi.unstubAllEnvs(); });

describe('public content before JavaScript runs', () => {
  it('returns the existing homepage with real headings, service content and crawlable links inside root', async () => {
    const response = await fetch(origin + '/'); const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).not.toContain('<div id="root"></div>');
    expect(html).toContain('id="launch-hero-title"'); expect(html).toContain('What would you like to do today?');
    expect(html).toContain('How it works'); expect(html).toContain('Frequently asked questions');
    for (const path of ['/new-connection', '/packs', '/locations', '/help', '/faq', '/contact']) expect(html).toContain(`href="${path}"`);
    expect(html).toContain('href="/account"'); expect(html).toContain('href="#home-details"');
    expect(html).toContain('src="/src/main.tsx"');
  });
  it('returns the same anonymous content to crawlers and visitors without reading account cookies', async () => {
    const bot = await (await fetch(origin + '/', { headers: { 'user-agent': 'Googlebot' } })).text();
    const visitor = await (await fetch(origin + '/', { headers: { cookie: 'account=private-customer', 'user-agent': 'Mozilla/5.0' } })).text();
    expect(visitor).toBe(bot); expect(visitor).not.toContain('private-customer');
  });
  it('renders Tamil homepage content and language metadata on the server', async () => {
    const response = await fetch(origin + '/', { headers: { 'accept-language': 'ta-IN' } });
    const html = await response.text(); expect(html).toContain('<html lang="ta">'); expect(html).toContain('வணக்கம்!');
    expect(html).toContain('அடிக்கடி கேட்கப்படும் கேள்விகள்');
  });
  it('lists every configured major city using ordinary links', async () => {
    const html = await (await fetch(origin + '/locations')).text();
    expect(serviceLocations).toHaveLength(26);
    for (const city of serviceLocations) expect(html).toContain(`href="${locationPath(city)}"`);
  });
  it.each(serviceLocations)('$name serves location content, canonical metadata and service schema without the app', async city => {
    const response = await fetch(origin + locationPath(city)); const html = await response.text();
    expect(response.status).toBe(200); expect(html).toContain(`<h1>DTH connection and installation in ${city.name}</h1>`);
    expect(html).toContain(`${city.district} district`); expect(html).toContain('six-digit pincode');
    expect(html).toContain(`rel="canonical" href="https://example.test${locationPath(city)}"`);
    expect(html).toContain('href="/assets/faq.css"'); expect(html).not.toMatch(/type="module"|modulepreload|src=".*\.js"/);
    expect(html).not.toContain('LocalBusiness');
    const data = JSON.parse(html.match(/<script id="dth-structured-data"[^>]*>([\s\S]*?)<\/script>/)![1]);
    const page = data['@graph'].find((node: any) => node['@type'] === 'WebPage');
    expect(page.mainEntity.areaServed.name).toBe(city.name);
    expect(data['@graph'].find((node: any) => node['@type'] === 'BreadcrumbList').itemListElement.at(-1).item).toBe('https://example.test' + locationPath(city));
  });
  it('advertises city pages in the sitemap and rejects unknown locations with real 404s', async () => {
    const xml = await (await fetch(origin + '/sitemap.xml')).text();
    for (const city of serviceLocations) expect(xml).toContain(`https://example.test${locationPath(city)}`);
    const response = await fetch(origin + '/locations/not-a-city'); expect(response.status).toBe(404); expect(response.headers.get('x-robots-tag')).toContain('noindex');
  });
  it('supports HEAD requests for rendered public pages', async () => {
    for (const path of ['/', '/locations', '/locations/chennai']) {
      const response = await fetch(origin + path, { method: 'HEAD' }); expect(response.status).toBe(200); expect(await response.text()).toBe('');
    }
  });
  it('keeps Firebase Hosting page requests on the Cloud Run renderer instead of a static SPA fallback', () => {
    const hosting = JSON.parse(fs.readFileSync('firebase.json', 'utf8')).hosting;
    expect(hosting.ignore).toContain('index.html');
    expect(hosting.rewrites.find((entry: any) => entry.source === '**')).toMatchObject({ run: { serviceId: 'dth-tamizhan', region: 'asia-south1' } });
    expect(hosting.rewrites.some((entry: any) => entry.destination === '/index.html')).toBe(false);
  });
});
