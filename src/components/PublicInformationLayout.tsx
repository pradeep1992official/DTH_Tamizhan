import React from 'react';

export function PublicInformationLayout({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return <div className="faq-shell"><link rel="stylesheet" href="/assets/faq.css" />
    <header><a href="/">DTH Tamizhan</a><nav aria-label="Main"><a href="/operators">Operators</a><a href="/packs">DTH packs</a><a href="/service-request">Service request</a></nav></header>
    <main id="main-content" lang="en"><nav aria-label="Breadcrumb"><a href="/">Home</a> / <span>{title}</span></nav>
      <article><h1>{title}</h1><p className="faq-intro">{intro}</p>{children}</article>
    </main>
    <footer><a href="/operators">Operators</a><a href="/packs">Connection packs</a><a href="/recharge-packs">Recharge packs</a><a href="/locations">Cities</a><a href="/areas">Service areas</a><a href="/faq">DTH FAQs</a><a href="/contact">Contact</a><a href="/refund-policy">Refund policy</a><a href="/terms">Terms</a></footer>
  </div>;
}
