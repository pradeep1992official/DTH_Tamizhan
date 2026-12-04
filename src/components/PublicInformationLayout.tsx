import { ServiceJourneyLinks } from './ServiceJourneyLinks';
import { LegalFooterLinks } from './LegalFooterLinks';
import React from 'react';

export function PublicInformationLayout({ title, intro, children, recharge = false }: { recharge?: boolean; title: string; intro: string; children: React.ReactNode }) {
  return <div className="faq-shell"><link rel="stylesheet" href="/assets/faq.css" />
    <header><a href="/">DTH Tamizhan</a><nav aria-label="Main"><a href="/operators">Operators</a><a href="/packs">DTH packs</a><a href="/service-request">Service request</a></nav></header>
    <main id="main-content" lang="en"><nav aria-label="Breadcrumb"><a href="/">Home</a> / <span>{title}</span></nav>
      <article><h1>{title}</h1><p className="faq-intro">{intro}</p>{children}<ServiceJourneyLinks recharge={recharge} /></article>
    </main>
    <footer><LegalFooterLinks currentLang="en" /></footer>
  </div>;
}
