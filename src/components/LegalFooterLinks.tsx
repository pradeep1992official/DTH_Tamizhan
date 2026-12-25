import React from 'react';
import type { Language } from '../types';
import { POLICY_ROUTES } from '../lib/trustContent';

// Native disclosures keep every destination available without JavaScript or a router.
export function LegalFooterLinks({ currentLang }: { currentLang: Language }) {
  const ta = currentLang === 'ta';
  const groups = [
    { title: ta ? 'கணக்கு மற்றும் உதவி' : 'Account & support', links: [
      ['/account/bookings', ta ? 'எனது முன்பதிவுகள்' : 'My Bookings'],
      ['/account', ta ? 'எனது கணக்கு' : 'My account'],
      ['/recharge', ta ? 'DTH ரீசார்ஜ்' : 'DTH recharge'],
      ['/connections', ta ? 'எனது இணைப்புகள்' : 'My Connections'],
      ['/history', ta ? 'ரீசார்ஜ் விவரங்கள்' : 'Recharge History'],
      ['/my-tickets', ta ? 'எனது ஆதரவுக் கோரிக்கைகள்' : 'My Support Requests'],
      ['/faq', ta ? 'DTH கேள்விகள்' : 'DTH FAQs'],
    ] },
    { title: ta ? 'கூட்டாளர்கள்' : 'Partners', links: [
      ['/technician/signup', ta ? 'தொழில்நுட்ப நிபுணர் விண்ணப்பம்' : 'Technician application'],
    ] },
    { title: ta ? 'கொள்கைகள்' : 'Policies', links: POLICY_ROUTES.map(route => [route.path, route[currentLang]]) },
  ];
  return <div className="site-footer-links">
    <link rel="stylesheet" href="/assets/footer.css" />
    <nav className="site-footer-primary" aria-label={ta ? 'முக்கிய இணைப்புகள்' : 'Essential links'}>
      <a href="/new-connection">{ta ? 'புதிய இணைப்பு' : 'New Connection'}</a>
      <a href="/help">{ta ? 'உதவி பெற' : 'Get Help'}</a>
    </nav>
    <div className="site-footer-groups">{groups.map(group => <details className="site-footer-group" key={group.title}>
      <summary>{group.title}</summary>
      <nav aria-label={group.title}>{group.links.map(([href, label]) => <a key={href} href={href}>{label}</a>)}</nav>
    </details>)}</div>
  </div>;
}
