vi.mock('../server/models/planModel', () => ({ planModel: { getAll: async () => [] } }));
vi.mock('../server/models/publicConnectionCatalog', () => ({ readPublicConnectionCatalog: async () => ({ brands: [], packs: [], channels: [], equipment: [], settings: {} }) }));
import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { pageHandler, injectPageMetadata } from '../server/pages';
import { discoveryRouter, sitemapPaths } from '../server/routes/discovery';
import { faqGuides } from '../src/lib/faqContent';
import { pageMetadata } from '../src/lib/pageMetadata';
import { pageStructuredData } from '../src/lib/structuredData';

let server: Server;
let origin: string;
beforeAll(async () => {
  vi.stubEnv('APP_URL', 'https://example.test');
  const app = express(); app.use(discoveryRouter);
  app.use(pageHandler(() => '<html><head></head><body><div id="root"></div></body></html>'));
  await new Promise<void>(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => { await new Promise<void>(resolve => server.close(() => resolve())); vi.unstubAllEnvs(); });

describe('searchable fast FAQ guides', () => {
  it.each(faqGuides)('$slug serves its answers and matching schema without app downloads', async guide => {
    const response = await fetch(origin + '/faq/' + guide.slug);
    const html = await response.text(); expect(response.status).toBe(200);
    expect(html).toContain('<h1>' + guide.title + '</h1>');
    expect(html).toContain('href="/assets/faq.css"');
    expect(html).not.toMatch(/type="module"|modulepreload|fonts.googleapis.com|firebase/);
    const data = JSON.parse(html.match(/<script id="dth-structured-data"[^>]*>([\s\S]*?)<\/script>/)![1]);
    const faq = data['@graph'].find((node: any) => node['@type'] === 'FAQPage');
    expect(faq.mainEntity).toHaveLength(guide.questions.length);
    for (const item of guide.questions) {
      expect(html).toContain(item.question.replaceAll('&', '&amp;'));
      expect(faq.mainEntity.find((question: any) => question.name === item.question).acceptedAnswer.text).toBe(item.answer);
    }
    expect(response.headers.get('vary')).toContain('Cookie');
    expect(Buffer.byteLength(html)).toBeLessThan(20000);
  });
  it('has an index linking every guide and returns 404 for unknown guides', async () => {
    const html = await (await fetch(origin + '/faq')).text();
    for (const guide of faqGuides) expect(html).toContain('href="/faq/' + guide.slug + '"');
    expect((await fetch(origin + '/faq/not-a-guide')).status).toBe(404);
  });
  it('sitemaps only successful indexable routes in both feature modes', async () => {
    for (const enabled of [false, true]) for (const path of sitemapPaths(enabled)) {
      expect(pageMetadata(path, 'en', enabled)).toMatchObject({ status: 200, noindex: false });
    }
    const xml = await (await fetch(origin + '/sitemap.xml')).text();
    for (const guide of faqGuides) expect(xml).toContain('<loc>https://example.test/faq/' + guide.slug + '</loc>');
  });
  it('uses distinct public titles and descriptions even when recharge is disabled', () => {
    for (const lang of ['en', 'ta'] as const) for (const enabled of [true, false]) {
      const metadata = sitemapPaths(enabled).map(path => pageMetadata(path, lang, enabled));
      expect(new Set(metadata.map(item => item.title)).size).toBe(metadata.length);
      expect(new Set(metadata.map(item => item.description)).size).toBe(metadata.length);
    }
  });
  it('replaces generated schema cleanly and excludes private and error pages', () => {
    const template = '<html><head></head><body></body></html>';
    const once = injectPageMetadata(template, '/faq', 'en', 'https://example.test');
    const twice = injectPageMetadata(once, '/faq', 'en', 'https://example.test');
    expect(twice.match(/application\/ld\+json/g)).toHaveLength(1);
    for (const path of ['/account', '/connections', '/missing', '/500']) expect(pageStructuredData(pageMetadata(path, 'en', true), 'https://example.test')).toBeNull();
  });
  it.each([['/support', '/help'], ['/technician', '/technician/jobs'], ['/worker', '/admin/pending']])('redirects %s to its canonical destination', async (path, target) => {
    const response = await fetch(origin + path, { redirect: 'manual' });
    expect(response.status).toBe(301); expect(response.headers.get('location')).toBe(target);
  });
});
