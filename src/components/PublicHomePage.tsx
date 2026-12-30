import React from 'react';
import { StaticRouter } from 'react-router-dom';
import type { Language } from '../types';
import { LaunchHomeContent } from './NewConnection/LaunchHomeContent';
import { LegalFooterLinks } from './LegalFooterLinks';

// Public, anonymous content only. Account state is loaded by the browser app.
export function PublicHomePage({ lang, recharge }: { lang: Language; recharge: boolean }) {
  return <StaticRouter location="/">
    <div className="app-shell min-h-screen flex flex-col">
      <a className="skip-link" href="#main-content">{lang === 'ta' ? 'உள்ளடக்கத்திற்குச் செல்லவும்' : 'Skip to content'}</a>
      <header className="app-header"><div className="app-header-inner">
        <a href="/" className="flex items-center gap-3"><span className="brand-logo-mark"><img className="brand-logo-image" src="/dth-tamizhan-logo-64.webp?v=brand-20261230" srcSet="/dth-tamizhan-logo-64.webp?v=brand-20261230 64w, /dth-tamizhan-logo-128.webp?v=brand-20261230 128w" sizes="48px" width="128" height="128" alt="" /></span><span className="brand-title">DTH Tamizhan</span></a>
        <nav aria-label="Main" className="flex flex-wrap gap-4"><a href="/packs">DTH packs</a><a href="/locations">Cities</a><a href="/help">{lang === 'ta' ? 'உதவி' : 'Get help'}</a></nav>
      </div></header>
      <main id="main-content" className="app-main"><LaunchHomeContent currentLang={lang} catalog={null} user={null} isSignedIn={false} recharge={recharge} serverRendered /></main>
      <footer className="app-footer"><div className="app-footer-inner"><LegalFooterLinks currentLang={lang} /></div></footer>
    </div>
  </StaticRouter>;
}
