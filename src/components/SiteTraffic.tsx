import { useEffect, useRef, useState } from 'react';
import { useLocation, Link } from 'react-router-dom';
import type { Language } from '../types';
import { privacySignal, setTrafficChoice, trafficChoice, trafficPage, trafficSource, trafficVisitor } from '../lib/siteTraffic';
import { pageMetadata } from '../lib/pageMetadata';

export function SiteTraffic({ excluded, lang }: { excluded: boolean; lang: Language }) {
  const location = useLocation();
  const [choice, setChoice] = useState(trafficChoice);
  const lastPage = useRef<string | null>(null);
  const firstPage = useRef(true);
  const meta = pageMetadata(location.pathname);
  const page = meta.status === 200 ? (trafficPage(location.pathname) || (!meta.noindex ? 'Other public pages' : null)) : null;
  const optedOut = privacySignal(navigator);
  useEffect(() => {
    const update = () => setChoice(trafficChoice());
    window.addEventListener('dth-traffic-choice', update);
    window.addEventListener('storage', update);
    return () => { window.removeEventListener('dth-traffic-choice', update); window.removeEventListener('storage', update); };
  }, []);
  useEffect(() => {
    if (excluded || !page) { lastPage.current = null; return; }
    if (choice !== 'allow' || optedOut || document.visibilityState === 'hidden') return;
    if (lastPage.current === location.pathname) return;
    const visitor = trafficVisitor();
    if (!visitor) return;
    const source = firstPage.current ? trafficSource(document.referrer, window.location.origin, location.search) : 'Internal';
    firstPage.current = false;
    lastPage.current = location.pathname;
    const payload = { visitor, event: crypto.randomUUID(), page, source, device: window.matchMedia('(max-width: 767px)').matches ? 'Mobile' : 'Desktop / tablet' };
    void fetch('/api/site-traffic', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), keepalive: true }).catch(() => {});
  }, [choice, excluded, optedOut, page, location.pathname, location.search]);
  if (excluded || !page || choice !== null || optedOut) return null;
  return <aside className="traffic-consent" aria-label={lang === 'ta' ? 'இணையதள பயன்பாட்டு அளவீடு' : 'Optional site analytics'}>
    <span>{lang === 'ta' ? 'இணையதளத்தை மேம்படுத்த பெயரில்லா பயன்பாட்டு அளவீட்டை அனுமதிக்கிறீர்களா?' : 'Help us improve the site with optional, anonymous usage measurement.'} <Link to="/privacy-policy">{lang === 'ta' ? 'தனியுரிமை' : 'Privacy'}</Link></span>
    <button type="button" onClick={() => { setTrafficChoice('deny'); setChoice('deny'); }}>{lang === 'ta' ? 'வேண்டாம்' : 'No thanks'}</button>
    <button type="button" onClick={() => { setTrafficChoice('allow'); setChoice('allow'); }}>{lang === 'ta' ? 'அனுமதி' : 'Allow'}</button>
  </aside>;
}

export function TrafficPrivacyChoice({ lang }: { lang: Language }) {
  const [choice, setChoice] = useState(trafficChoice);
  const blocked = privacySignal(navigator);
  return <section className="space-y-2">
    <h2 className="text-lg font-semibold">{lang === 'ta' ? 'விருப்பமான பயன்பாட்டு அளவீடு' : 'Optional website analytics'}</h2>
    <p className="text-sm leading-relaxed">{lang === 'ta' ? 'அனுமதித்தால், உலாவியில் 30 நாட்கள் செல்லுபடியாகும் சீரற்ற அடையாளம், பொதுப் பக்க வகை, வருகை மூலம் மற்றும் சாதன வகையை Google Cloud பதிவுகளில் பயன்படுத்துகிறோம். பெயர், வாடிக்கையாளர் எண், கட்டண விவரங்கள் அல்லது முழு URL அனுப்பப்படாது. எந்த நேரத்திலும் நிறுத்தலாம்.' : 'If you allow it, we use a random browser identifier for up to 30 days, a public page category, broad traffic source and device category in Google Cloud logs. No name, subscriber number, payment details or full URL is included in these analytics events. You can stop measurement here at any time.'}</p>
    <button className="admin-quiet" type="button" disabled={blocked} aria-pressed={choice === 'allow' && !blocked} onClick={() => { const next = choice === 'allow' ? 'deny' : 'allow'; setTrafficChoice(next); setChoice(next); }}>{blocked ? (lang === 'ta' ? 'உலாவி தனியுரிமை அமைப்பால் நிறுத்தப்பட்டது' : 'Disabled by browser privacy setting') : choice === 'allow' ? (lang === 'ta' ? 'அளவீட்டை நிறுத்து' : 'Turn analytics off') : (lang === 'ta' ? 'அளவீட்டை அனுமதி' : 'Allow analytics')}</button>
  </section>;
}
