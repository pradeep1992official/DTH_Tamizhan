import React from 'react';
import type { Language } from '../types';
import { POLICY_ROUTES } from '../lib/trustContent';

// Native links also work on server-rendered error pages without the app router.
export function LegalFooterLinks({ currentLang }: { currentLang: Language }) {
  return <nav aria-label={currentLang === 'ta' ? 'கொள்கைகள் மற்றும் தொடர்பு' : 'Policies and contact'} style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 20px', fontSize: '14px' }}>
    <a href="/faq">{currentLang === 'ta' ? 'DTH கேள்விகள்' : 'DTH FAQs'}</a>
    <a href="/packs">{currentLang === 'ta' ? 'DTH பேக் விவரங்கள்' : 'DTH pack information'}</a>
    <a href="/operators">{currentLang === 'ta' ? 'DTH நிறுவனங்கள்' : 'DTH operators'}</a>
    <a href="/areas">{currentLang === 'ta' ? 'சேவைப் பகுதிகள்' : 'Published service areas'}</a>
    <a href="/offers/6-month-dth-recharge">6-month recharge</a>
    <a href="/offers/12-month-dth-recharge">12-month recharge</a>
    <a href="/locations">{currentLang === 'ta' ? 'நகரங்கள்' : 'Installation by city'}</a>
    {POLICY_ROUTES.map(route => <a key={route.key} href={route.path} style={{ color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '4px' }}>{route[currentLang]}</a>)}
  </nav>;
}
