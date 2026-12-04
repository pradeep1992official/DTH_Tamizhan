import React from 'react';
import type { Language } from '../types';
import { faqGuides, faqLabels, findFaqGuide } from '../lib/faqContent';

export function FaqPage({ path, currentLang }: { path: string; currentLang: Language }) {
  const guide = findFaqGuide(path);
  const labels = faqLabels(currentLang);
  return <div className="faq-shell">
    <link rel="stylesheet" href="/assets/faq.css" />
    <header><a href="/">DTH Tamizhan</a><nav aria-label="Main"><a href="/new-connection">{labels.browse}</a><a href="/help">{labels.help}</a></nav></header>
    <main id="main-content">
      <nav aria-label="Breadcrumb"><a href="/">{labels.home}</a> / <a href="/faq">{labels.all}</a>{guide && <> / <span lang="en">{guide.title}</span></>}</nav>
      <article lang={guide ? 'en' : currentLang}>
        <h1>{guide?.title || labels.title}</h1><p className="faq-intro">{guide?.description || labels.description}</p>
        {currentLang === 'ta' && <p lang="ta">{labels.language}</p>}
        {guide ? guide.questions.map(({ question, answer }) => <section key={question}><h2>{question}</h2><p>{answer}</p></section>) : <ul className="faq-index">{faqGuides.map(item => <li key={item.slug} lang="en"><a href={'/faq/' + item.slug}>{item.title}</a><p>{item.description}</p></li>)}</ul>}
      </article>
      {guide && <aside><h2>{labels.related}</h2><ul>{faqGuides.filter(item => item.slug !== guide.slug).map(item => <li key={item.slug}><a href={'/faq/' + item.slug} lang="en">{item.title}</a></li>)}</ul></aside>}
    </main>
    <footer><a href="/packs">DTH pack information</a><a href="/new-connection">{labels.browse}</a><a href="/contact">{labels.contact}</a><a href="/refund-policy">Refund policy</a><a href="/privacy-policy">Privacy policy</a><a href="/terms">Terms</a></footer>
  </div>;
}
