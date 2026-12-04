import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { ServiceJourneyLinks } from '../src/components/ServiceJourneyLinks';
import { PolicyServiceGuide } from '../src/components/PolicyServiceGuide';
import { privacyPolicy } from '../src/lib/privacyPolicy';
import { BUSINESS_DETAILS } from '../src/lib/trustContent';

it('respects recharge availability in the remaining service links', () => {
  expect(renderToStaticMarkup(<ServiceJourneyLinks />)).not.toContain('href="/recharge"');
  expect(renderToStaticMarkup(<ServiceJourneyLinks recharge />)).toContain('href="/recharge"');
});
it('links every policy to the relevant account and support destinations in both languages', () => {
  for (const lang of ['en', 'ta'] as const) for (const policy of ['contact', 'terms', 'privacy', 'refund'] as const) {
    const html = renderToStaticMarkup(<PolicyServiceGuide policy={policy} lang={lang} recharge />);
    for (const path of ['/new-connection', '/account/bookings', '/my-tickets', '/help', '/recharge']) expect(html).toContain(`href="${path}"`);
  }
});
it('describes self-hosted fonts and optional push data in English and Tamil', () => {
  for (const lang of ['en', 'ta'] as const) {
    const text = JSON.stringify(privacyPolicy(lang, BUSINESS_DETAILS));
    expect(text).toContain('Google Fonts');
    expect(text).toContain('Firebase Cloud Messaging');
    expect(text).not.toContain('Google also provides website fonts');
    expect(text).not.toContain('இணையதள எழுத்துருக்களை Google வழங்குகிறது');
  }
});
