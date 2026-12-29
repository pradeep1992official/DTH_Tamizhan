import { rechargeEnabled } from './rechargeFeature';
import { isRechargePage, rechargeReturnTarget } from '../src/lib/rechargeFeature';
import { isFaqPath } from '../src/lib/faqContent';
import { FaqPage } from '../src/components/FaqPage';
import { PublicHomePage } from '../src/components/PublicHomePage';
import { LocationPage } from '../src/components/LocationPage';
import { PublicNewConnectionPage } from '../src/components/PublicNewConnectionPage';
import { readPublicConnectionCatalog } from './models/publicConnectionCatalog';
import { findServiceLocation, isLocationPath } from '../src/lib/locationContent';
import { pageStructuredData } from '../src/lib/structuredData';
import type { ErrorRequestHandler, Request, RequestHandler } from 'express';
import { pageMetadata, SOCIAL_PREVIEW_IMAGE } from '../src/lib/pageMetadata';
import type { PageMetadata } from '../src/lib/pageMetadata';
import type { Language } from '../src/types';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { SignalLostPage } from '../src/components/SignalLostPage';
import { ServerSignalPage } from '../src/components/ServerSignalPage';
import { isResourceExhausted, logServerError } from './errorDiagnostics';
import { pwaIdentity } from '../src/lib/pwaIdentity';

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));
export function requestLanguage(req: Request): Language {
  const cookie = req.headers.cookie?.match(/(?:^|;\s*)dth_lang=(en|ta)(?:;|$)/)?.[1];
  return cookie === 'ta' || (!cookie && req.headers['accept-language']?.startsWith('ta')) ? 'ta' : 'en';
}
export function statusPageBody(status: 404 | 500, lang: Language = 'en', path?: string): string {
  if (status === 404) return renderToStaticMarkup(createElement(SignalLostPage, { currentLang: lang, path, recharge: rechargeEnabled() }));
  return renderToStaticMarkup(createElement(ServerSignalPage, { currentLang: lang, retryPath: path, recharge: rechargeEnabled() }));
}

export function injectPageMetadata(html: string, pathname: string, lang: Language, origin: string, resolvedMetadata?: PageMetadata, extraSchema: object[] = []): string {
  const meta = resolvedMetadata ?? pageMetadata(pathname, lang, rechargeEnabled());
  html = html.replace(/<script\b(?=[^>]*id=["']dth-structured-data["'])[^>]*>[\s\S]*?<\/script>/gi, '');
  html = html.replace(/<script\b(?=[^>]*id=["']dth-features["'])[^>]*>[\s\S]*?<\/script>/gi, '');
  html = html.replace(/<title>[\s\S]*?<\/title>/gi, '').replace(/<link\b(?=[^>]*rel=["']canonical["'])[^>]*>/gi, '');
  const keys = ['description', 'robots', 'og:title', 'og:description', 'og:type', 'og:url', 'og:image', 'og:locale', 'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image'];
  for (const key of keys) html = html.replace(new RegExp(`<meta\\b(?=[^>]*(?:name|property)=["']${key}["'])[^>]*>`, 'gi'), '');
  const url = new URL(meta.path, origin).href;
  const tag = (attribute: string, key: string, value: string) => `<meta ${attribute}="${key}" content="${escapeHtml(value)}" />`;
  const head = `<title>${escapeHtml(meta.title)}</title>\n${tag('name', 'description', meta.description)}\n${tag('name', 'robots', meta.noindex ? 'noindex, nofollow' : 'index, follow')}\n${tag('name', 'twitter:card', 'summary_large_image')}\n${tag('name', 'twitter:title', meta.title)}\n${tag('name', 'twitter:description', meta.description)}\n${tag('name', 'twitter:image', new URL(SOCIAL_PREVIEW_IMAGE, origin).href)}\n${tag('property', 'og:title', meta.title)}\n${tag('property', 'og:description', meta.description)}\n${tag('property', 'og:type', 'website')}\n${tag('property', 'og:url', url)}\n${tag('property', 'og:image', new URL(SOCIAL_PREVIEW_IMAGE, origin).href)}\n${tag('property', 'og:locale', lang === 'ta' ? 'ta_IN' : 'en_IN')}\n${meta.status === 200 ? `<link rel="canonical" href="${escapeHtml(url)}" />` : ''}`;
  if (!/<meta\s+charset=/i.test(html)) html = html.replace('</head>', '<meta charset="UTF-8" /></head>');
  // The browser receives the correct manifest before it evaluates installability.
  // Replace the template defaults rather than adding a second, conflicting manifest.
  const app = pwaIdentity(pathname);
  html = html.replace(/<link\b(?=[^>]*rel=["'](?:icon|shortcut icon|apple-touch-icon|manifest)["'])[^>]*>/gi, '');
  html = html.replace(/<meta\b(?=[^>]*name=["'](?:application-name|apple-mobile-web-app-title)["'])[^>]*>/gi, '');
  const icons = `<link rel="icon" type="image/png" href="${app.favicon}" /><link rel="apple-touch-icon" href="${app.appleIcon}" sizes="180x180" /><link rel="manifest" href="${app.manifest}" />${tag('name', 'application-name', app.name)}${tag('name', 'apple-mobile-web-app-title', app.name)}`;
  const bootstrap = '<script id="dth-features" type="application/json">' + JSON.stringify({ rechargeEnabled: rechargeEnabled() }) + '</script>';
  const data = pageStructuredData(meta, origin);
  if (data && extraSchema.length) {
    data['@graph'] = data['@graph'].filter(node => node['@type'] !== 'BreadcrumbList');
    data['@graph'].push(...extraSchema as typeof data['@graph']);
  }
  const structured = data ? '<script id="dth-structured-data" type="application/ld+json">' + JSON.stringify(data).replaceAll('<', '\\u003c') + '</script>' : '';
  html = html.replace('</head>', bootstrap + structured + '</head>');
  return html.replace(/<html\b[^>]*>/i, `<html lang="${lang}">`).replace('</head>', `${head}\n${icons}\n</head>`);
}
export function originForRequest(req: Request): string {
  try {
    const configured = new URL(process.env.APP_URL || '');
    if (['https:', 'http:'].includes(configured.protocol)) return configured.origin;
  } catch { /* Unconfigured example APP_URL: use the request origin. */ }
  return `${req.protocol}://${req.get('host') || 'localhost'}`;
}
export function pageHandler(readTemplate: (req: Request) => string | Promise<string>): RequestHandler {
  return async (req, res, next) => {
    if (!['GET', 'HEAD'].includes(req.method)) { res.status(404).send('Not found'); return; }
    try {
      const aliases: Record<string, string> = { '/support': '/help', '/service-request': '/help', '/technician': '/technician/jobs', '/worker': '/admin/pending', '/dealer': '/admin/pending' };
      if (aliases[req.path]) { res.redirect(301, aliases[req.path]); return; }
      if (!rechargeEnabled() && (isRechargePage(req.path) || (req.path === '/' && rechargeReturnTarget(req.url.slice(req.url.indexOf('?'))).startsWith('/history')))) {
        res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        res.redirect(301, rechargeReturnTarget(req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '')); return;
      }
      const meta = pageMetadata(req.path, requestLanguage(req), rechargeEnabled());
      if (isFaqPath(meta.path) || isLocationPath(meta.path)) {
        const locationPage = isLocationPath(meta.path);
        const lang = locationPage ? 'en' : requestLanguage(req);
        const body = renderToStaticMarkup(locationPage ? createElement(LocationPage, { location: findServiceLocation(meta.path), recharge: rechargeEnabled() }) : createElement(FaqPage, { path: meta.path, currentLang: lang }));
        const stylesheet = locationPage ? '<link rel="stylesheet" href="/assets/faq.css" />' : '';
        const html = injectPageMetadata('<!doctype html><html><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />' + stylesheet + '</head><body>' + body + '</body></html>', meta.path, lang, originForRequest(req));
        res.setHeader('Cache-Control', 'private, max-age=300');
        res.vary('Cookie'); res.vary('Accept-Language');
        res.status(200).type('html').send(html); return;
      }
      const template = meta.status === 500 ? '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1" /></head><body style="margin:0;background:#080f20"></body></html>' : await readTemplate(req);
      let html = injectPageMetadata(template, req.path, requestLanguage(req), originForRequest(req));
      if (meta.path === '/') {
        const body = renderToStaticMarkup(createElement(PublicHomePage, { lang: requestLanguage(req), recharge: rechargeEnabled() }));
        html = html.replace(/<div id="root">\s*<\/div>/, () => `<div id="root">${body}</div>`);
      }
      if (meta.path === '/new-connection') {
        const data = await readPublicConnectionCatalog();
        const body = renderToStaticMarkup(createElement(PublicNewConnectionPage, { data, lang: requestLanguage(req), brand: typeof req.query.brand === 'string' ? req.query.brand : undefined }));
        html = html.replace(/<div id="root">\s*<\/div>/, () => `<div id="root">${body}</div>`);
      }
      if (meta.status === 404) html = html.replace(/<div id="root">[\s\S]*?<\/div>/, `<div id="root">${statusPageBody(404, requestLanguage(req), req.path)}</div>`);
      if (meta.status === 500) html = html.replace('</body>', `${statusPageBody(500, requestLanguage(req), typeof req.query.retry === 'string' ? req.query.retry : req.path)}</body>`);
      res.setHeader('Cache-Control', 'no-store');
      if (meta.path === '/auth/email-link') res.setHeader('Referrer-Policy', 'no-referrer');
      if (meta.noindex) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.status(meta.status).type('html').send(html);
    } catch (error) { next(error); }
  };
}
export const globalErrorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) { next(error); return; }
  const route = typeof req.route?.path === 'string' ? req.route.path : req.path.startsWith('/api/') ? '/api/*' : 'page';
  logServerError(`${req.method} ${route}`, error);
  res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (req.path.startsWith('/api/')) {
    if (isResourceExhausted(error)) {
      res.setHeader('Retry-After', '60');
      res.status(503).json({ success: false, error: 'Service temporarily unavailable.' });
    } else res.status(500).json({ success: false, error: 'Internal server error.' });
    return;
  }
  const html = injectPageMetadata(`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1" /></head><body style="margin:0;background:#080f20">${statusPageBody(500, requestLanguage(req), req.path)}</body></html>`, '/500', requestLanguage(req), originForRequest(req));
  res.status(500).type('html').send(html);
};
