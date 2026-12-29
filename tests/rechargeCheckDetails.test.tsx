import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { RechargeCheckDetails } from '../src/components/RechargeCheckDetails';
const details = { name: 'Example customer', last_recharge_date: '25/12/2026', next_recharge_date: '25/01/2027',
  balance: '0', plan: '', status: 'N/A', registered_mobile: '9000000000' };
it.each(['en','ta'] as const)('shows available account information in %s without leaking private extra fields', currentLang => {
  const html = renderToStaticMarkup(<RechargeCheckDetails currentLang={currentLang} signedIn details={details}/>);
  expect(html).toContain(currentLang === 'en' ? 'Customer name' : 'வாடிக்கையாளர் பெயர்');
  expect(html).toContain('Example customer');
  expect(html).toContain('25/12/2026'); expect(html).toContain('25/01/2027');
  expect(html).toContain('>0</dd>'); expect(html).not.toContain('N/A');
  expect(html).not.toContain('9000000000');
});
it('offers an optional sign-in without rendering any account details for guests', () => {
  const html = renderToStaticMarkup(<RechargeCheckDetails currentLang="en" signedIn={false} details={details} onOpenAuth={vi.fn()}/>);
  expect(html).toContain('Sign in to see account details'); expect(html).not.toContain('Example customer');
});
it('does not invent values when the provider returns no additional details', () => {
  const html = renderToStaticMarkup(<RechargeCheckDetails currentLang="en" signedIn details={{}}/>);
  expect(html).toContain('No additional account details available'); expect(html).not.toContain('<dl>');
});
