import React from 'react';
import type { PageFaq } from '../lib/pageFaqs';

export function ShortFaq({ entries, title = 'Frequently asked questions' }: { entries: PageFaq[]; title?: string }) {
  const schema = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: entries.map(item => ({ '@type': 'Question', name: item.question, acceptedAnswer: { '@type': 'Answer', text: item.answer } })) };
  return <section className="page-short-faq" aria-label={title}><h2>{title}</h2>
    {entries.map(item => <details key={item.question}><summary>{item.question}</summary><p>{item.answer}</p></details>)}
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replaceAll('<', '\\u003c') }} />
  </section>;
}
