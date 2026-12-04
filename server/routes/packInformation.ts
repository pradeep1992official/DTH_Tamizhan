import { rechargeEnabled } from '../rechargeFeature';
import { Router } from 'express';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PackInformationPage } from '../../src/components/PackInformationPage';
import { packInformationMetadata, packInformationPath, packInformationSchema, publishedPackInformation } from '../../src/lib/packInformation';
import { readPublicConnectionCatalog } from '../models/publicConnectionCatalog';
import { injectPageMetadata, originForRequest } from '../pages';

export const packInformationRouter = Router();
packInformationRouter.get(['/packs', '/packs/*'], async (req, res, next) => {
  try {
    let pathname: string;
    try { pathname = decodeURI(req.path).replace(/\/+$/, ''); } catch { res.status(400).send('Invalid path.'); return; }
    // A failed catalog read is temporary, rather than a missing pack or an empty catalog.
    let data: Awaited<ReturnType<typeof readPublicConnectionCatalog>>;
    try { data = await readPublicConnectionCatalog(); } catch {
      res.setHeader('Cache-Control', 'no-store'); res.setHeader('Retry-After', '60');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.status(503).type('html').send('<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>DTH Pack Unavailable | Tamil Nadu | DTH Tamizhan</title><meta name="description" content="Pack information is temporarily unavailable. Try again shortly or contact our team for help choosing a DTH connection."></head><body><main><h1>Pack information is temporarily unavailable</h1><p>Please try again shortly or <a href="/contact">contact our team</a>.</p><a href="/">Home</a></main></body></html>'); return;
    }
    const items = publishedPackInformation(data);
    const item = items.find(entry => packInformationPath(entry) === pathname);
    if (!item && pathname !== '/packs') {
      const renamed = items.find(entry => pathname.split('/').length === 4 && pathname.split('--').at(-1) === entry.pack.id);
      if (renamed) { res.redirect(301, encodeURI(packInformationPath(renamed))); return; }
    }
    if (pathname !== '/packs' && !item) { next(); return; }
    const meta = packInformationMetadata(item);
    const origin = originForRequest(req);
    const body = renderToStaticMarkup(createElement(PackInformationPage, { items, data, item, recharge: rechargeEnabled() }));
    const template = '<!doctype html><html><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><link rel="stylesheet" href="/assets/faq.css" /></head><body>' + body + '</body></html>';
    const html = injectPageMetadata(template, meta.path, 'en', origin, meta, packInformationSchema(items, origin, item));
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    res.type('html').send(html);
  } catch (error) { next(error); }
});
