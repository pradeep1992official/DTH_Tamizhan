import React from 'react';
import type { Language } from '../types';
import { POLICY_ROUTES } from '../lib/trustContent';

// Native disclosures keep every destination available without JavaScript or a router.
export function LegalFooterLinks({ currentLang }: { currentLang: Language }) {
  const ta = currentLang === 'ta';
  const groups = [
    { title: ta ? 'பேக்குகள் மற்றும் பகுதிகள்' : 'Packs & service areas', links: [
      ['/packs', ta ? 'இணைப்பு பேக் விவரங்கள்' : 'Connection pack details'],
      ['/operators', ta ? 'DTH நிறுவனங்கள்' : 'DTH operators'],
      ['/plans', ta ? 'ரீசார்ஜ் பேக் ஒப்பீடு' : 'Compare recharge plans'],
      ['/recharge-packs', ta ? 'ரீசார்ஜ் பேக் விவரங்கள்' : 'Recharge pack details'],
      ['/offers/6-month-dth-recharge', ta ? '6 மாத ரீசார்ஜ்' : '6-month recharge'],
      ['/offers/12-month-dth-recharge', ta ? '12 மாத ரீசார்ஜ்' : '12-month recharge'],
      ['/locations', ta ? 'நகர வாரியான நிறுவல்' : 'Installation by city'],
      ['/areas', ta ? 'சேவைப் பகுதிகள்' : 'Published service areas'],
      ['/new-connection/compare', ta ? 'இணைப்புகளை ஒப்பிடுங்கள்' : 'Compare connections'],
    ] },
    { title: ta ? 'கணக்கு மற்றும் உதவி' : 'Account & support', links: [
      ['/account/bookings', ta ? 'எனது பதிவுகள்' : 'My bookings'],
      ['/account', ta ? 'எனது கணக்கு' : 'My account'],
      ['/recharge', ta ? 'DTH ரீசார்ஜ்' : 'DTH recharge'],
      ['/connections', ta ? 'சேமித்த பெட்டிகள்' : 'Saved connections'],
      ['/history', ta ? 'ரீசார்ஜ் வரலாறு' : 'Recharge history'],
      ['/service-request', ta ? 'சேவைக் கோரிக்கை' : 'Service request'],
      ['/my-tickets', ta ? 'எனது கோரிக்கைகள்' : 'My tickets'],
      ['/faq', ta ? 'DTH கேள்விகள்' : 'DTH FAQs'],
      ['/technician/signup', ta ? 'தொழில்நுட்ப நிபுணராக இணையவும்' : 'Join as a technician'],
    ] },
    { title: ta ? 'கொள்கைகள்' : 'Policies', links: POLICY_ROUTES.filter(route => route.key !== 'contact').map(route => [route.path, route[currentLang]]) },
  ];
  return <div className="site-footer-links">
    <link rel="stylesheet" href="/assets/footer.css" />
    <nav className="site-footer-primary" aria-label={ta ? 'முக்கிய இணைப்புகள்' : 'Essential links'}>
      <a href="/new-connection">{ta ? 'புதிய இணைப்பு' : 'New connection'}</a>
      <a href="/help">{ta ? 'உதவி பெறுங்கள்' : 'Get help'}</a>
      <a href="/contact" aria-label={POLICY_ROUTES.find(route => route.key === 'contact')![currentLang]}>{ta ? 'தொடர்பு' : 'Contact'}</a>
    </nav>
    <div className="site-footer-groups">{groups.map(group => <details className="site-footer-group" key={group.title}>
      <summary>{group.title}</summary>
      <nav aria-label={group.title}>{group.links.map(([href, label]) => <a key={href} href={href}>{label}</a>)}</nav>
    </details>)}</div>
  </div>;
}
