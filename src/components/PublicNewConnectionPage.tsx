import React from 'react';
import { StaticRouter } from 'react-router-dom';
import type { Language } from '../types';
import type { CatalogData } from '../lib/newConnectionCatalog';
import { publishedPackInformation } from '../lib/packInformation';
import { CatalogPage } from './NewConnection/CatalogPage';
import { LegalFooterLinks } from './LegalFooterLinks';

export function PublicNewConnectionPage({ data, lang, brand }: { data: CatalogData; lang: Language; brand?: string }) {
  return <StaticRouter location="/new-connection"><div className="app-shell min-h-screen flex flex-col">
    <header className="app-header"><div className="app-header-inner"><a href="/" className="brand-title">DTH Tamizhan</a><nav aria-label="Main" className="flex flex-wrap gap-4"><a href="/operators">Operators</a><a href="/packs">Pack details</a><a href="/service-request">Service request</a></nav></div></header>
    <main id="main-content" className="app-main"><div className="new-connection-page"><CatalogPage data={data} items={publishedPackInformation(data)} lang={lang} initialBrandId={brand} selected={[]} limit={false} onToggle={() => {}} onRemove={() => {}} onValidity={() => {}} onClear={() => {}} /></div></main>
    <footer className="app-footer"><div className="app-footer-inner"><LegalFooterLinks currentLang={lang} /></div></footer>
  </div></StaticRouter>;
}
