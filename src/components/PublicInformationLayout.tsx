import { ServiceJourneyLinks } from './ServiceJourneyLinks';
import React from 'react';

export function PublicInformationLayout({ title, intro, children, recharge = false }: { recharge?: boolean; title: string; intro: string; children: React.ReactNode }) {
  return <div className="faq-shell"><link rel="stylesheet" href="/assets/faq.css" />
    <main id="main-content" lang="en">
      <article><h1>{title}</h1><p className="faq-intro">{intro}</p>{children}<ServiceJourneyLinks recharge={recharge} /></article>
    </main>
  </div>;
}
