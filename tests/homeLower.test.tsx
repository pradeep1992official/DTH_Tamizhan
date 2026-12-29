import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import { LaunchHomeContent } from '../src/components/NewConnection/LaunchHomeContent';

it.each(['en', 'ta'] as const)('keeps the primary services and compact secondary actions in %s', currentLang => {
  const html = renderToStaticMarkup(<MemoryRouter><LaunchHomeContent currentLang={currentLang} catalog={null} recharge referral={{rewardsEnabled: true}} /></MemoryRouter>);
  const lower = html.slice(html.indexOf('class="home-lower"'));
  expect(html.indexOf('class="home-mobile-actions"')).toBeLessThan(html.indexOf('class="home-lower"'));
  expect(lower.indexOf('home-shop-mobile')).toBeLessThan(lower.indexOf('home-referral-card'));
  expect(lower.indexOf('home-referral-card')).toBeLessThan(lower.indexOf('home-mobile-contact'));
  expect(lower.match(/href="\/shop"/g)).toHaveLength(2); // responsive variants; CSS exposes only one
  expect(lower).toContain('href="tel:+919677156157"');
  expect(lower).toContain('href="/faq"');
  expect(lower).toContain('https://wa.me/?text=');
  expect(lower.match(/class="home-referral-card"/g)).toHaveLength(1);
});
