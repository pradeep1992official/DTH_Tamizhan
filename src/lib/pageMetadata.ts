import { pageStructuredData } from './structuredData';
import { packInformationMetadata } from './packInformation';
import { findServiceLocation, isLocationPath, locationMetadata } from './locationContent';
import { faqLabels, findFaqGuide } from './faqContent';
import { clientRechargeEnabled, isRechargePage } from './rechargeFeature';
import { rechargeLaunchCopy } from './rechargeLaunchCopy';
import type { Language } from '../types';
import { POLICY_ROUTES } from './trustContent';
import { newConnectionCopy } from './newConnectionCopy';
import { serviceTitle, searchDescription } from './seoText';
import { isSearchLandingPath, searchLandingMetadata } from './searchLandingContent';

// Version the share image URL so preview caches request the updated brand logo.
export const SOCIAL_PREVIEW_IMAGE = '/dth-tamizhan-logo.png?v=share-20261230';

export interface PageMetadata { title: string; description: string; status: 200 | 404 | 500; noindex: boolean; path: string }
const pages: Record<string, { en: [string, string]; ta: [string, string] }> = {
  '/technician/jobs': { en: ['Technician dashboard', 'Service requests for approved technicians.'], ta: ['தொழில்நுட்ப நிபுணர் முகப்பு', 'அங்கீகரிக்கப்பட்ட தொழில்நுட்ப நிபுணர்களுக்கான சேவைக் கோரிக்கைகள்.'] },
  '/technician/signup': { en: ['Technician portal', 'Manage your technician profile or check your application status.'], ta: ['தொழில்நுட்ப நிபுணர் தளம்', 'உங்கள் சுயவிவரத்தை நிர்வகிக்கவும் அல்லது விண்ணப்ப நிலையைப் பார்க்கவும்.'] },
  '/technician': { en: ['Technician dashboard', 'Service requests for approved technicians.'], ta: ['தொழில்நுட்ப நிபுணர் முகப்பு', 'அங்கீகரிக்கப்பட்ட தொழில்நுட்ப நிபுணர்களுக்கான சேவைக் கோரிக்கைகள்.'] },
  '/account/bookings': { en: ['My Bookings', 'Track your new DTH connection bookings.'], ta: ['எனது முன்பதிவுகள்', 'உங்கள் புதிய DTH இணைப்புகளைக் கண்காணிக்கவும்.'] },
  '/help': { en: ['Get Help', 'Help with recharges, payments and DTH problems.'], ta: ['உதவி பெற', 'ரீசார்ஜ், கட்டணம் மற்றும் DTH பிரச்சனைகளுக்கு உதவி.'] },
  '/support': { en: ['Support', 'Create a free support ticket.'], ta: ['Support', 'Create a free support ticket.'] },
  '/service-request': { en: ['Get Help', 'Help with payments, connections and DTH problems.'], ta: ['உதவி பெற', 'கட்டணம், இணைப்பு மற்றும் DTH பிரச்சனைகளுக்கு உதவி.'] },
  '/my-tickets': { en: ['My Support Requests', 'Track your support requests.'], ta: ['எனது ஆதரவுக் கோரிக்கைகள்', 'உங்கள் ஆதரவுக் கோரிக்கைகளின் நிலையைப் பார்க்கவும்.'] },
  '/auth/email-link': { en: ['Finish Email Sign-in', 'Confirm your email address to securely finish signing in to DTH Tamizhan.'], ta: ['மின்னஞ்சல் உள்நுழைவு', 'DTH Tamizhan உள்நுழைவை முடிக்க உங்கள் மின்னஞ்சலை உறுதிப்படுத்தவும்.'] },
  '/history': { en: ['Recharge History', 'Sign in to view recharge history, payment status and receipts across your DTH connections.'], ta: ['ரீசார்ஜ் விவரங்கள்', 'உங்கள் DTH இணைப்புகளின் ரீசார்ஜ் விவரங்கள், கட்டண நிலை மற்றும் ரசீதுகளைப் பார்க்க உள்நுழையவும்.'] },
  '/recharge': { en: ['DTH Recharge', 'Review DTH operator packs, subscriber details and custom top-up options before checkout.'], ta: ['டிடிஎச் ரீசார்ஜ்', 'கட்டணத்திற்கு முன் டிடிஎச் பேக்குகள், சந்தாதாரர் விவரங்கள் மற்றும் விருப்பத் தொகை வாய்ப்புகளைப் பாருங்கள்.'] },
  '/plans': { en: ['Recharge Packs', 'Search and compare DTH packs by operator, duration, price and declared channel counts.'], ta: ['ரீசார்ஜ் பேக்குகள்', 'ஆபரேட்டர், காலம், விலை மற்றும் சேனல் எண்ணிக்கையின் அடிப்படையில் பேக்குகளைத் தேடி ஒப்பிடுங்கள்.'] },
  '/account': { en: ['My Account', 'Sign in to manage your DTH Tamizhan account and access My Connections.'], ta: ['எனது கணக்கு', 'உங்கள் கணக்கை நிர்வகிக்கவும் எனது இணைப்புகளை அணுகவும் உள்நுழையுங்கள்.'] },
  '/connections': { en: ['My Connections', 'Manage your DTH subscriber details and choose a connection for a recharge.'], ta: ['எனது இணைப்புகள்', 'உங்கள் DTH சந்தாதாரர் விவரங்களை நிர்வகித்து ரீசார்ஜுக்கான இணைப்பைத் தேர்ந்தெடுக்கவும்.'] },
};
const policyDescriptions = {
  contact: ['Find support details and learn how to raise a recharge, payment or privacy concern.', 'ரீசார்ஜ், கட்டணம் மற்றும் தனியுரிமை கேள்விகளுக்கான உதவி விவரங்களைப் பார்க்கவும்.'],
  refund: ['Read the draft rules for cancellations, failed or duplicate payments, pending transactions and refunds.', 'ரத்து, தோல்வியுற்ற அல்லது இரட்டைக் கட்டணங்கள், நிலுவை பரிவர்த்தனைகள் மற்றும் பணத்திருப்பல் பற்றிய வரைவைப் படிக்கவும்.'],
  privacy: ['Read the draft privacy notice covering account data, My Connections, browser storage and privacy requests.', 'கணக்குத் தரவு, எனது இணைப்புகள், உலாவிச் சேமிப்பு மற்றும் தனியுரிமைக் கோரிக்கைகள் பற்றிய வரைவைப் படிக்கவும்.'],
  terms: ['Read the draft terms for DTH recharge requests, payment status, service issues and consumer remedies.', 'டிடிஎச் கோரிக்கைகள், கட்டண நிலை மற்றும் சேவைச் சிக்கல்களுக்கான பயன்பாட்டு விதிமுறை வரைவைப் படிக்கவும்.'],
};
const adminTabs = new Set(['shop', 'overview', 'technicians', 'rewards', 'new-connections', 'catalog', 'api-test', 'tickets', 'ai', 'customer', 'customers', 'pending', 'worker', 'dealer', 'recharge', 'recharges', 'orders', 'pack', 'packs', 'plan', 'plans', 'payment', 'payments', 'report', 'reports', 'audit', 'operator', 'operators', 'approval', 'approvals', 'admin-access']);
export function normalizedPath(path: string): string { return path.split(/[?#]/)[0].replace(/\/+$/, '') || '/'; }
function rawPageMetadata(path: string, lang: Language, recharge: boolean): PageMetadata {
  const requestedPath = normalizedPath(path);
  if (!recharge) {
    const copy = rechargeLaunchCopy[lang];
    const launch = { path: requestedPath, status: 200 as const, noindex: false };
    if (isRechargePage(requestedPath)) return { ...launch, noindex: true, title: copy.launchUnavailable + ' | DTH Tamizhan', description: copy.launchTagline };
    if (requestedPath === '/') return { ...launch, title: copy.launchHeroTitle + ' | DTH Tamizhan', description: copy.launchHeroText };
    if (requestedPath === '/help') return { ...launch, title: (lang === 'ta' ? 'புதிய DTH இணைப்பு உதவி' : 'New DTH connection help') + ' | DTH Tamizhan', description: copy.launchSupport };
    if (requestedPath === '/account') return { ...launch, noindex: true, title: copy.launchAccountTitle + ' | DTH Tamizhan', description: copy.launchAccountIntro };
    if (requestedPath === '/history') return { ...launch, noindex: true, title: copy.launchPast + ' | DTH Tamizhan', description: copy.launchHistoryNotice };
    const policy = POLICY_ROUTES.find(r => r.path === requestedPath);
    if (policy) return { ...launch, title: policy[lang] + ' | DTH Tamizhan', description: policyDescriptions[policy.key][lang === 'ta' ? 1 : 0] };
  }

  path = requestedPath;
  const base = { path: requestedPath, status: 200 as const, noindex: false };
  if (['/shop','/shop/cart','/shop/orders','/shop/policies','/shop/policies/shipping','/shop/policies/returns','/shop/policies/refunds'].includes(path)) return { ...base, noindex: path !== '/shop', title: (lang === 'ta' ? 'DTH கடை' : 'DTH Shop') + ' | DTH Tamizhan', description: lang === 'ta' ? 'DTH பாகங்கள் மற்றும் உபகரணங்கள்.' : 'Browse DTH accessories and equipment.' };
  if (path === '/packs') return packInformationMetadata();
  if (isLocationPath(path)) return locationMetadata(findServiceLocation(path));
  const guide = findFaqGuide(path);
  if (path === '/faq' || guide) return { ...base, title: `${guide?.title || faqLabels(lang).title} | DTH Tamizhan`, description: guide?.description || faqLabels(lang).description };
  if (path === '/') return { ...base, title: 'DTH Tamizhan | Home', description: lang === 'ta' ? 'ரீசார்ஜ், புதிய DTH இணைப்பு மற்றும் உதவி.' : 'Recharge your DTH connection, explore new connections and get support.' };
  if (['/new-connection', '/new-connection/compare', '/new-connection/book'].includes(path) || /^\/new-connection\/packs\/[\p{L}\p{N}_-]{1,128}$/u.test(path)) {
    const t = newConnectionCopy[lang];
    return { ...base, noindex: path !== '/new-connection', title: `${path.endsWith('/compare') ? t.ncCompareTitle : path.endsWith('/book') ? t.ncBookTitle : t.ncTitle} | DTH Tamizhan`, description: path.endsWith('/compare') ? (lang === 'ta' ? 'புதிய DTH பேக்குகளின் பெட்டி, சேனல்கள், காலம் மற்றும் கட்டணங்களை ஒப்பிடுங்கள்.' : 'Compare new DTH packs by box type, channels, subscription validity and booking amount.') : path.endsWith('/book') ? (lang === 'ta' ? 'நிறுவல் முகவரி மற்றும் கட்டண விவரங்களைச் சரிபார்த்து புதிய இணைப்பைப் பதிவு செய்யுங்கள்.' : 'Enter your installation details and review payment amounts before confirming your new DTH connection booking.') : t.ncIntro };
  }
  if (path === '/500') return { ...base, status: 500, noindex: true, title: `${lang === 'ta' ? 'சேவைப் பிழை' : 'Service error'} (500) | DTH Tamizhan`, description: lang === 'ta' ? 'பக்கம் ஏற்றப்படவில்லை. முகப்புப் பக்கத்திற்குத் திரும்பவும்.' : 'The page could not be loaded. Return to the home page.' };
  if (path === '/worker' || path === '/dealer' || path === '/admin' || (path.startsWith('/admin/') && adminTabs.has(path.slice(7)))) {
    return { ...base, noindex: true, title: `${lang === 'ta' ? 'நிர்வாகம்' : 'Administration'}${path.startsWith('/admin/') ? ` - ${path.slice(7)}` : ''} | DTH Tamizhan`, description: lang === 'ta' ? 'அங்கீகரிக்கப்பட்ட நிர்வாகிகளுக்கான செயல்பாட்டுப் பக்கம்.' : 'Restricted operations for authorized administrators.' };
  }
  const policy = POLICY_ROUTES.find(route => route.path === path);
  if (policy) return { ...base, title: `${policy[lang]} | DTH Tamizhan`, description: policyDescriptions[policy.key][lang === 'ta' ? 1 : 0] };
  if (pages[path]) {
    const [title, description] = pages[path][lang];
    return { ...base, noindex: path.startsWith('/technician') || path === '/service-request' || path === '/account/bookings' || path === '/my-tickets' || path === '/connections' || path === '/account' || path === '/history' || path === '/auth/email-link', title: `${title} | DTH Tamizhan`, description };
  }
  return { ...base, status: 404, noindex: true, title: `${lang === 'ta' ? 'பக்கம் கிடைக்கவில்லை' : 'Page not found'} (404) | DTH Tamizhan`, description: lang === 'ta' ? 'இந்த முகவரி கிடைக்கவில்லை. முகப்புப் பக்கத்திற்குத் திரும்பவும்.' : 'This address does not exist. Return to the home page to continue.' };
}

const searchCopy: Record<string, { en: [string, string]; ta: [string, string] }> = {
  '/new-connection': { en: ['New DTH Connection', 'Compare DTH connection packs, boxes, channels and validity in Tamil Nadu. Review prices and request installation for your address.'], ta: ['புதிய DTH இணைப்பு', 'புதிய DTH இணைப்புக்கான பேக், பெட்டி, சேனல்கள் மற்றும் விலைகளை ஒப்பிட்டு உங்கள் முகவரியில் நிறுவலைக் கோருங்கள்.'] },
  '/new-connection/compare': { en: ['Compare DTH Connections', 'Compare selected DTH packs by price, channels, equipment and validity. Find a suitable connection before booking.'], ta: ['DTH பேக் ஒப்பீடு', 'தேர்ந்தெடுத்த DTH பேக்குகளின் விலை, சேனல்கள், பெட்டி மற்றும் காலத்தை ஒப்பிட்டு உங்களுக்கு ஏற்றதைத் தேர்வு செய்யுங்கள்.'] },
  '/new-connection/book': { en: ['Book a DTH Connection', 'Enter your installation address and review the pack, payment due now and installation balance before confirming your booking.'], ta: ['DTH இணைப்பு முன்பதிவு', 'நிறுவல் முகவரி, பேக், இப்போது செலுத்த வேண்டிய தொகை மற்றும் மீதித் தொகையைச் சரிபார்த்து இணைப்பைப் பதிவு செய்யுங்கள்.'] },
  '/contact': { en: ['Contact Us', 'Find DTH Tamizhan contact details and support hours. Get help with bookings, installation, payments or a complaint.'], ta: ['எங்களைத் தொடர்புகொள்ளுங்கள்', 'பதிவு, நிறுவல், கட்டணம் அல்லது புகாருக்கு உதவி பெற DTH Tamizhan தொடர்பு விவரங்கள் மற்றும் உதவி நேரத்தைப் பாருங்கள்.'] },
  '/refund-policy': { en: ['Refund & Cancellation Policy', 'Check cancellation and refund terms, payment checks and how to request help before cancelling your DTH booking.'], ta: ['ரத்து மற்றும் பணத்திருப்பல்', 'DTH பதிவை ரத்து செய்வதற்கு முன் பணத்திருப்பல் விதிகள், கட்டணச் சரிபார்ப்பு மற்றும் உதவி பெறும் முறையைப் பாருங்கள்.'] },
  '/privacy-policy': { en: ['Privacy Policy', 'Learn how account, booking and payment information is handled, and find out how to make a privacy request.'], ta: ['தனியுரிமைக் கொள்கை', 'கணக்கு, பதிவு மற்றும் கட்டண விவரங்கள் எவ்வாறு கையாளப்படுகின்றன என்பதையும் தனியுரிமைக் கோரிக்கை முறையையும் பாருங்கள்.'] },
  '/terms': { en: ['DTH Service Terms', 'Review DTH booking, payment and service terms so you know what to check before using DTH Tamizhan.'], ta: ['DTH சேவை விதிகள்', 'DTH Tamizhan பயன்படுத்துவதற்கு முன் பதிவு, கட்டணம் மற்றும் சேவை தொடர்பான விதிகளைச் சரிபார்க்கவும்.'] },
  '/faq': { en: ['DTH Help & FAQs', 'Find clear answers about DTH connection packs, installation, signal problems, booking payments and refunds.'], ta: ['DTH கேள்விகள் மற்றும் உதவி', 'புதிய இணைப்பு, நிறுவல், பேக் தேர்வு, சிக்னல் மற்றும் கட்டணக் கேள்விகளுக்கான ஆங்கில வழிகாட்டிகளைப் பாருங்கள்.'] },
};
const faqSearchTitles: Record<string, string> = {
  '/faq/new-dth-connection': 'New DTH Connection Guide', '/faq/dth-installation': 'DTH Installation Guide',
  '/faq/choose-dth-pack': 'Choose a DTH Pack', '/faq/dth-no-signal': 'DTH No Signal Help',
  '/faq/booking-payments-refunds': 'DTH Payments & Refunds',
};

export function pageMetadata(path: string, lang: Language = 'en', recharge = clientRechargeEnabled()): PageMetadata {
  const meta = rawPageMetadata(path, lang, recharge);
  if (isSearchLandingPath(meta.path)) return searchLandingMetadata(meta.path, recharge);
  if (meta.path === '/packs' || isLocationPath(meta.path)) return meta;
  const copy = searchCopy[meta.path]?.[lang];
  let service = copy?.[0] ?? faqSearchTitles[meta.path] ?? meta.title.replace(/\s*\|\s*DTH Tamizhan$/, '');
  let description = copy?.[1] ?? meta.description;
  if (meta.path === '/') {
    service = lang === 'ta' ? 'DTH இணைப்பு மற்றும் உதவி' : recharge ? 'DTH Recharge & Connections' : 'New DTH Connections';
    description = lang === 'ta' ? 'தமிழ்நாட்டில் DTH இணைப்புக்கான பேக்குகள், விலை மற்றும் சேனல்களை ஒப்பிட்டு நிறுவலைக் கோருங்கள். பதிவுக்கு முன் விவரங்களைப் பாருங்கள்.' : recharge ? 'Recharge your DTH or compare new connection packs in Tamil Nadu. Review prices, request installation and get booking support.' : 'Compare DTH connection packs in Tamil Nadu and request installation. View prices, validity and channels before booking.';
  }
  if (/^\/new-connection\/packs\//.test(meta.path)) service = lang === 'ta' ? 'DTH பேக் சேனல்கள்' : 'DTH Pack Channel List';
  // English FAQ articles keep English search titles even when site controls are Tamil.
  const place = lang === 'ta' && !faqSearchTitles[meta.path] ? 'தமிழ்நாடு' : 'Tamil Nadu';
  return { ...meta, title: serviceTitle(service, place), description: searchDescription(description) };
}

export function updatePageMetadata(doc: Document, path: string, lang: Language, origin: string, recharge = clientRechargeEnabled(), resolvedMetadata?: PageMetadata): void {
  const meta = resolvedMetadata ?? pageMetadata(path, lang, recharge);
  doc.title = meta.title;
  doc.documentElement.lang = lang;
  const set = (attribute: 'name' | 'property', key: string, value: string) => {
    let element = doc.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
    if (!element) { element = doc.createElement('meta'); element.setAttribute(attribute, key); doc.head.append(element); }
    element.content = value;
  };
  set('name', 'description', meta.description);
  set('name', 'twitter:card', 'summary_large_image');
  set('name', 'twitter:title', meta.title);
  set('name', 'twitter:description', meta.description);
  set('name', 'twitter:image', new URL(SOCIAL_PREVIEW_IMAGE, origin).href);
  set('name', 'robots', meta.noindex ? 'noindex, nofollow' : 'index, follow');
  set('property', 'og:title', meta.title); set('property', 'og:description', meta.description);
  set('property', 'og:type', 'website'); set('property', 'og:url', new URL(meta.path, origin).href);
  set('property', 'og:image', new URL(SOCIAL_PREVIEW_IMAGE, origin).href);
  set('property', 'og:locale', lang === 'ta' ? 'ta_IN' : 'en_IN');
  let canonical = doc.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (meta.status === 200) {
    if (!canonical) { canonical = doc.createElement('link'); canonical.rel = 'canonical'; doc.head.append(canonical); }
    canonical.href = new URL(meta.path, origin).href;
  } else canonical?.remove();
  // Keep server JSON-LD accurate after navigation within the app.
  if (typeof doc.getElementById === 'function') {
    doc.getElementById('dth-structured-data')?.remove();
    const data = pageStructuredData(meta, origin);
    if (data) {
      const script = doc.createElement('script'); script.id = 'dth-structured-data'; script.type = 'application/ld+json';
      script.textContent = JSON.stringify(data).replaceAll('<', '\\u003c'); doc.head.append(script);
    }
  }
}
