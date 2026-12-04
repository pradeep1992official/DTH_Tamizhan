import { faqGuides } from '../../src/lib/faqContent';
import { locationPath, serviceLocations } from '../../src/lib/locationContent';
import { packInformationPath, publishedPackInformation } from '../../src/lib/packInformation';
import { readPublicConnectionCatalog } from '../models/publicConnectionCatalog';
import { packInformationRouter } from './packInformation';
import { searchLandingRouter } from './searchLandingPages';
import { operatorPages, operatorPagePath, publishedRechargePacks, rechargeOfferPaths, publishedServiceAreas } from '../../src/lib/searchLandingContent';
import { planModel } from '../models/planModel';
import { Router } from 'express';
import { originForRequest } from '../pages';
import fs from 'node:fs';
import path from 'node:path';
import { rechargeEnabled } from '../rechargeFeature';
import { POLICY_ROUTES } from '../../src/lib/trustContent';
export const discoveryRouter = Router();
discoveryRouter.use(packInformationRouter);
discoveryRouter.use(searchLandingRouter);
discoveryRouter.get('/site.webmanifest', (_req, res) => {
  const source = [path.join(process.cwd(), 'public/site.webmanifest'), path.join(process.cwd(), 'dist/site.webmanifest')].find(p => fs.existsSync(p));
  const manifest = source ? JSON.parse(fs.readFileSync(source, 'utf8')) : { name: 'DTH Tamizhan', short_name: 'DTH Tamizhan', scope: '/', display: 'standalone' };
  if (!rechargeEnabled()) { manifest.start_url = '/new-connection'; manifest.description = 'New DTH connections, set-top boxes and installation.'; }
  res.setHeader('Cache-Control', 'no-store'); res.type('application/manifest+json').send(JSON.stringify(manifest));
});
export function sitemapPaths(enabled: boolean) { return ['/', '/new-connection', '/service-request', '/areas', '/operators', ...operatorPages.map(operatorPagePath), '/help', '/faq', '/locations', ...serviceLocations.map(locationPath), ...faqGuides.map(guide => '/faq/' + guide.slug), ...POLICY_ROUTES.map(p => p.path), ...(enabled ? ['/recharge', '/plans', '/recharge-packs', ...rechargeOfferPaths] : [])]; }
const xml = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
discoveryRouter.get('/sitemap.xml', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const enabled = rechargeEnabled();
    const [catalog, rechargePacks] = await Promise.all([readPublicConnectionCatalog(), enabled ? planModel.getAll().then(publishedRechargePacks) : Promise.resolve([])]);
    const packs = publishedPackInformation(catalog);
    const paths = [...sitemapPaths(enabled), '/packs', ...packs.map(packInformationPath), ...publishedServiceAreas(catalog.settings).map(area => area.path), ...rechargePacks.map(pack => pack.path)];
    res.type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + paths.map(p => `<url><loc>${xml(new URL(p, originForRequest(req)).href)}</loc></url>`).join('') + '</urlset>');
  } catch {
    res.setHeader('Retry-After', '60');
    res.status(503).type('text/plain').send('Sitemap temporarily unavailable. Please retry shortly.');
  }
});
discoveryRouter.get('/robots.txt', (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.type('text/plain').send('User-agent: *\nDisallow: /api/\n' + (rechargeEnabled() ? '' : 'Disallow: /recharge\nDisallow: /plans\nDisallow: /connections\n') + `Sitemap: ${originForRequest(req)}/sitemap.xml\n`); });
