import express from 'express';
import fs from 'node:fs';
import type { Server } from 'node:http';
import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from 'vitest';
import { packInformationFixture } from './fixtures/packInformation';
import { rechargeInformationFixture, informationRewardsFixture } from './fixtures/searchPages';
import { operatorPages, operatorPagePath, publishedRechargePacks, rechargeOfferPaths, searchLandingMetadata } from '../src/lib/searchLandingContent';
import { packInformationPath, publishedPackInformation } from '../src/lib/packInformation';
const mock = vi.hoisted(() => ({ catalog: vi.fn(), plans: vi.fn(), rewards: vi.fn() }));
vi.mock('../server/models/publicConnectionCatalog', () => ({ readPublicConnectionCatalog: mock.catalog }));
vi.mock('../server/models/planModel', () => ({ planModel: { getAll: mock.plans } }));
vi.mock('../server/models/rewards', () => ({ readPublicRewardsSettings: mock.rewards }));
import { discoveryRouter } from '../server/routes/discovery';
import { pageHandler, globalErrorHandler } from '../server/pages';

let server: Server; let origin: string;
beforeAll(async () => {
  vi.stubEnv('APP_URL', 'https://example.test');
  const app = express(); app.use(discoveryRouter); app.use(pageHandler(() => fs.readFileSync('index.html', 'utf8'))); app.use(globalErrorHandler);
  await new Promise<void>(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
beforeEach(() => {
  vi.stubEnv('RECHARGE_ENABLED', 'true');
  mock.catalog.mockReset().mockResolvedValue(packInformationFixture());
  mock.plans.mockReset().mockResolvedValue(rechargeInformationFixture());
  mock.rewards.mockReset().mockResolvedValue(informationRewardsFixture());
});
afterAll(async () => { await new Promise<void>(resolve => server.close(() => resolve())); vi.unstubAllEnvs(); });

function checkPage(html: string) {
  expect(html.match(/<h1(?:\s|>)/g)).toHaveLength(1);
  const title = html.match(/<title>(.*?)<\/title>/)![1].replaceAll('&amp;', '&');
  const description = html.match(/name="description" content="([^"]+)"/)![1].replaceAll('&amp;', '&');
  expect(title.length).toBeLessThanOrEqual(60); expect(description.length).toBeLessThanOrEqual(155);
  const schemas = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(match => JSON.parse(match[1]));
  const faq = schemas.find(schema => schema['@type'] === 'FAQPage'); expect(faq.mainEntity).toHaveLength(3);
  for (const item of faq.mainEntity) expect(html).toContain(item.name.replaceAll('&', '&amp;'));
}

describe('pages matched to service, operator, pack and offer searches', () => {
  it.each(operatorPages)('$name has its own rendered operator page with a short FAQ', async operator => {
    const response = await fetch(origin + operatorPagePath(operator)); const html = await response.text();
    expect(response.status).toBe(200); expect(html).toContain(operator.name); checkPage(html);
    expect(html).not.toMatch(/type="module"|modulepreload/);
    if (operator.id === 'airtel_dth') { expect(html).toContain('Tamil Family HD'); expect(html).not.toContain('Tamil Choice HD'); }
  });
  it('groups recharge durations on one page per published pack family', async () => {
    const packs = publishedRechargePacks(rechargeInformationFixture()); expect(packs).toHaveLength(2);
    const pack = packs.find(pack => pack.operator.id === 'airtel_dth')!; expect(pack.options.map(option => option.months)).toEqual([1, 6, 12]);
    const response = await fetch(origin + pack.path); const html = await response.text(); expect(response.status).toBe(200); checkPage(html);
    expect(html).toContain('1-month recharge'); expect(html).toContain('6-month recharge'); expect(html).toContain('12-month recharge');
    expect(html).toContain('3,500.00'); expect(html).toContain('10 listed channels'); expect(html).not.toContain('SAMPLE');
  });
  it.each([[6, '75.00', '1,725.00'], [12, '125.00', '3,375.00']] as const)('%s-month offer uses the current settings and exact eligible plan amounts', async (months, discount, payable) => {
    const response = await fetch(origin + `/offers/${months}-month-dth-recharge`); const html = await response.text();
    expect(response.status).toBe(200); checkPage(html); expect(html).toContain(discount); expect(html).toContain(payable);
    expect(html).toContain(`plan=airtel-${months === 6 ? 'six' : 'twelve'}`); expect(mock.rewards).toHaveBeenCalled();
  });
  it('caps a discount at the plan price', async () => {
    const row = rechargeInformationFixture().find(row => row.id === 'airtel-six')!;
    mock.plans.mockResolvedValue([{ ...row, amount: 5 }]);
    const html = await (await fetch(origin + rechargeOfferPaths[0])).text(); expect(html).toContain('₹5.00'); expect(html).toContain('₹0.00'); expect(html).not.toContain('-₹');
  });
  it('does not advertise an active discount when rewards are disabled', async () => {
    mock.rewards.mockResolvedValue({ ...informationRewardsFixture(), enabled: false });
    const html = await (await fetch(origin + rechargeOfferPaths[0])).text();
    expect(html).toContain('No active 6-month recharge discount'); expect(html).not.toContain('1,725.00');
  });
  it('keeps paused recharge information noindex without fetching or advertising offers', async () => {
    vi.stubEnv('RECHARGE_ENABLED', 'false');
    const response = await fetch(origin + rechargeOfferPaths[0]); const html = await response.text(); checkPage(html);
    expect(response.headers.get('x-robots-tag')).toContain('noindex'); expect(html).toContain('currently unavailable');
    expect(mock.rewards).not.toHaveBeenCalled(); expect(mock.plans).not.toHaveBeenCalled();
    const sitemap = await (await fetch(origin + '/sitemap.xml')).text(); expect(sitemap).not.toContain('/offers/'); expect(sitemap).not.toContain('/recharge-packs');
  });
  it('redirects legacy service-request URLs to Get Help and server-renders the new-connection flow', async () => {
    const legacy = await fetch(origin + '/service-request', { redirect: 'manual' });
    expect(legacy.status).toBe(301); expect(legacy.headers.get('location')).toBe('/help');
    const response = await fetch(origin + '/new-connection', { redirect: 'manual' }); expect(response.status).toBe(200);
    const html = await response.text(); expect(html).toContain('Do you already have a dish at home?'); expect(html).toContain('2,000');
  });
  it('adds a short FAQ to existing connection-pack and city pages', async () => {
    const pack = publishedPackInformation(packInformationFixture())[0];
    for (const path of [packInformationPath(pack), '/locations/chennai']) checkPage(await (await fetch(origin + path)).text());
  });
  it('sitemaps the consolidated help page, operators, offers and grouped recharge packs', async () => {
    const response = await fetch(origin + '/sitemap.xml'); const xml = await response.text(); expect(response.status).toBe(200);
    for (const path of ['/help', ...operatorPages.map(operatorPagePath), ...rechargeOfferPaths, ...publishedRechargePacks(rechargeInformationFixture()).map(pack => pack.path)]) expect(xml).toContain('https://example.test' + path);
    expect(xml).not.toContain('/service-request');
  });
  it('does not publish ambiguous prices for the same pack and duration', () => {
    const row = rechargeInformationFixture().find(row => row.id === 'airtel-six')!;
    expect(publishedRechargePacks([row, { ...row, id: 'conflicting', amount: 1000 }])).toHaveLength(0);
  });
  it('creates area pages only for published service districts', async () => {
    const data = packInformationFixture(); data.settings.serviceableDistricts = ['Chennai', 'Kallakurichi', 'chennai']; mock.catalog.mockResolvedValue(data);
    for (const path of ['/areas', '/areas/chennai', '/areas/kallakurichi']) {
      const response = await fetch(origin + path); expect(response.status).toBe(200); checkPage(await response.text());
    }
    expect((await fetch(origin + '/areas/coimbatore')).status).toBe(404);
    const xml = await (await fetch(origin + '/sitemap.xml')).text(); expect(xml).toContain('https://example.test/areas/kallakurichi'); expect(xml).not.toContain('/areas/coimbatore');
  });
  it('returns 503 on offer-data failure instead of showing default discounts', async () => {
    mock.rewards.mockRejectedValue(new Error('PRIVATE source error'));
    const response = await fetch(origin + rechargeOfferPaths[0]); expect(response.status).toBe(503); expect(response.headers.get('retry-after')).toBe('60'); expect(await response.text()).not.toContain('PRIVATE');
  });
  it('keeps unknown operators and recharge packs as real 404s', async () => {
    for (const path of ['/operators/not-a-provider', '/recharge-packs/airtel-dth/missing-pack']) expect((await fetch(origin + path)).status).toBe(404);
  });
  it('retains short service/place/brand metadata for new static routes in both feature modes', () => {
    for (const enabled of [true, false]) for (const path of ['/operators', '/recharge-packs', ...operatorPages.map(operatorPagePath), ...rechargeOfferPaths]) {
      const meta = searchLandingMetadata(path, enabled); expect(meta.title.length).toBeLessThanOrEqual(60); expect(meta.description.length).toBeLessThanOrEqual(155);
    }
  });
});
