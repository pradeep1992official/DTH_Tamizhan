import { Router } from 'express';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OperatorInformationPage } from '../../src/components/OperatorInformationPage';
import { RechargeOfferPage, RechargePackInformationPage } from '../../src/components/RechargeInformationPage';
import { ServiceAreaPage } from '../../src/components/ServiceAreaPage';
import { findOperatorPage, offerMonths, publishedRechargePacks, rechargeOfferPaths, rechargePackMetadata, searchLandingMetadata, publishedServiceAreas, serviceAreaMetadata } from '../../src/lib/searchLandingContent';
import { publishedPackInformation } from '../../src/lib/packInformation';
import { readPublicConnectionCatalog } from '../models/publicConnectionCatalog';
import { readPublicRewardsSettings } from '../models/rewards';
import { planModel } from '../models/planModel';
import { injectPageMetadata, originForRequest } from '../pages';
import { rechargeEnabled } from '../rechargeFeature';

export const searchLandingRouter = Router();
searchLandingRouter.get(['/areas', '/areas/:slug', '/operators', '/operators/:slug', '/recharge-packs', '/recharge-packs/:operator/:family', ...rechargeOfferPaths], async (req, res, next) => {
  let path: string;
  try { path = decodeURI(req.path).replace(/\/+$/, ''); } catch { res.status(400).send('Invalid path.'); return; }
  const operator = findOperatorPage(path); const months = offerMonths(path); const recharge = rechargeEnabled();
  if (path.startsWith('/operators/') && !operator) { next(); return; }
  if (path.startsWith('/recharge-packs/') && !recharge) { next(); return; }
  try {
    const areaRoute = path === '/areas' || path.startsWith('/areas/');
    const catalog = areaRoute || operator ? await readPublicConnectionCatalog() : null;
    const areas = catalog ? publishedServiceAreas(catalog.settings) : [];
    const area = areas.find(item => item.path === path);
    if (path.startsWith('/areas/') && !area) { next(); return; }
    const packs = recharge && path !== '/operators' && !areaRoute ? publishedRechargePacks(await planModel.getAll()) : [];
    const pack = packs.find(item => item.path === path);
    if (path.startsWith('/recharge-packs/') && !pack) { next(); return; }
    const meta = area ? serviceAreaMetadata(area) : pack ? rechargePackMetadata(pack) : searchLandingMetadata(path, recharge);
    const content = areaRoute ? createElement(ServiceAreaPage, { areas, area, recharge }) : path.startsWith('/operators') ? createElement(OperatorInformationPage, { operator, recharge, rechargePacks: packs, items: catalog ? publishedPackInformation(catalog) : [] }) : months ? createElement(RechargeOfferPage, { months, recharge, packs, settings: recharge ? await readPublicRewardsSettings() : null }) : createElement(RechargePackInformationPage, { packs, pack, recharge });
    const body = renderToStaticMarkup(content);
    const template = '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/assets/faq.css"></head><body>' + body + '</body></html>';
    const html = injectPageMetadata(template, meta.path, 'en', originForRequest(req), meta);
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    if (meta.noindex) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.type('html').send(html);
  } catch {
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('Retry-After', '60'); res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.status(503).type('html').send('<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DTH Details Unavailable | Tamil Nadu | DTH Tamizhan</title><meta name="description" content="Pack or offer details are temporarily unavailable. Try again shortly or contact our team before making a payment."></head><body><main><h1>Details are temporarily unavailable</h1><p>Please try again shortly or <a href="/contact">contact the team</a>.</p></main></body></html>');
  }
});
