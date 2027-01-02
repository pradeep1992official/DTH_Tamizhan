// Fixed categories only: never send paths, query strings, referrers, account IDs or emails.
export const trafficPages = ['Home', 'Recharge', 'Plans', 'New connections', 'Shop', 'Help & FAQs', 'Other public pages'] as const;
export const trafficSources = ['Direct / unknown', 'Search', 'Social', 'Referral', 'Other website', 'Internal'] as const;
export type TrafficPage = typeof trafficPages[number];
export type TrafficSource = typeof trafficSources[number];
export const trafficChoiceKey = 'dth_traffic_choice_v1';
export const trafficVisitorKey = 'dth_traffic_visitor_v1';

export function trafficPage(path: string): TrafficPage | null {
  const page = path.replace(/\/+$/, '') || '/';
  if (page === '/') return 'Home';
  if (page === '/recharge') return 'Recharge';
  if (['/plans','/packs'].includes(page)) return 'Plans';
  if (/^\/new-connection(?:\/|$)/.test(page)) return 'New connections';
  if (/^\/shop(?:\/|$)/.test(page)) return 'Shop';
  if (/^\/(?:help|faq|support)(?:\/|$)/.test(page)) return 'Help & FAQs';
  if (['/contact','/privacy-policy','/refund-policy','/terms'].includes(page) || /^\/locations(?:\/|$)/.test(page)) return 'Other public pages';
  return null;
}

export function trafficSource(referrer: string, locationOrigin: string, search = ''): TrafficSource {
  const source = new URLSearchParams(search).get('utm_source')?.toLowerCase();
  if (source && /^(whatsapp|facebook|instagram|youtube|tiktok|twitter|linkedin)$/.test(source)) return 'Social';
  if (source && /^(google|bing|yahoo|duckduckgo)$/.test(source)) return 'Search';
  if (new URLSearchParams(search).has('ref')) return 'Referral';
  if (!referrer) return 'Direct / unknown';
  try {
    const url = new URL(referrer);
    if (url.origin === locationOrigin) return 'Internal';
    const host = url.hostname.toLowerCase();
    if (/(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|search\.yahoo\.com)$/.test(host)) return 'Search';
    if (/(^|\.)(whatsapp\.com|facebook\.com|instagram\.com|youtube\.com|youtu\.be|linkedin\.com|t\.co|x\.com)$/.test(host)) return 'Social';
    return 'Other website';
  } catch { return 'Direct / unknown'; }
}
export function privacySignal(navigator: Pick<Navigator, 'doNotTrack'> & { globalPrivacyControl?: boolean }) {
  return navigator.doNotTrack === '1' || navigator.globalPrivacyControl === true;
}
export function trafficChoice(): 'allow' | 'deny' | null {
  try { const choice = localStorage.getItem(trafficChoiceKey); return choice === 'allow' || choice === 'deny' ? choice : null; } catch { return null; }
}
export function setTrafficChoice(choice: 'allow' | 'deny') {
  try {
    localStorage.setItem(trafficChoiceKey, choice);
    if (choice === 'deny') localStorage.removeItem(trafficVisitorKey);
    window.dispatchEvent(new Event('dth-traffic-choice'));
  } catch { /* Never block website use. */ }
}
export function trafficVisitor(): string | null {
  try {
    const existing = JSON.parse(localStorage.getItem(trafficVisitorKey) || 'null');
    if (existing && typeof existing.id === 'string' && /^[a-f0-9-]{36}$/.test(existing.id) && Date.now() < existing.expires) return existing.id;
    const id = crypto.randomUUID();
    localStorage.setItem(trafficVisitorKey, JSON.stringify({ id, expires: Date.now() + 30 * 86400000 }));
    return id;
  } catch { return null; }
}
