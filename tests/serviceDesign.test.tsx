import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { HeroIllustrativeGraphic } from '../src/components/BrandAssets';
import { RechargeHelp } from '../src/components/RechargeHelp';
import { CatalogColumnHeadings, PlanCard } from '../src/components/BrowsePlans/PlanCard';
import { getOperatorTheme } from '../src/lib/theme';
import { localizeCustomerError } from '../src/lib/customerMessages';
import type { BrowsePlan } from '../src/types';
import { translations } from '../src/lib/translations';

describe('service design and truthful content', () => {
  it.each(['en', 'ta'] as const)('supports homepage selection with a channel-list file link in %s', currentLang => {
    const plan: BrowsePlan = { id: 'fixture', operator: 'sun_direct', name: 'Fixture', type: 'HD', duration_months: 6, price: 1399, monthly_equivalent_rate: 233.17, channel_counts_unavailable: true, channels: [], genre_tags: [], is_recommended: false, channel_list_url: '/channel-flyers/fixture.pdf' };
    const html = renderToStaticMarkup(<PlanCard plan={plan} currentTheme={getOperatorTheme('sun_direct')} currentLang={currentLang} showCompare={false} isSelected onSelectPlan={vi.fn()} />);
    expect(html).not.toContain('type="checkbox"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain(translations[currentLang].selectedAction);
    expect(html).not.toContain(translations[currentLang].viewChannels);
    expect(html).toContain('href="/channel-flyers/fixture.pdf"');
    expect(html).toContain('data-quality="HD"');
    expect(html).toContain('sun_logo.png');
  });
  it.each(['en', 'ta'] as const)('renders localized catalog headings in %s', currentLang => {
    const html = renderToStaticMarkup(<CatalogColumnHeadings currentLang={currentLang} />);
    for (const label of currentLang === 'en' ? ['Operator', 'Pack', 'Duration', 'Total', 'Action'] : ['ஆபரேட்டர்', 'பேக்', 'காலம்', 'மொத்தம்', 'செயல்']) expect(html).toContain(label);
  });
  it('uses the previous artwork for the selected operator', () => {
    const render = (operator: 'sun_direct' | 'tata_play') => renderToStaticMarkup(<HeroIllustrativeGraphic theme={getOperatorTheme(operator)} />);
    expect(render('sun_direct')).not.toBe(render('tata_play'));
    expect(render('sun_direct')).toContain('sun_direct_hero');
    expect(render('tata_play')).toContain('tata_play_hero');
  });
  it.each(['en', 'ta'] as const)('shows a compact visual guide for each operator in %s', currentLang => {
    const examples = [
      ['sun_direct', 'CDSN / Smart Card No.', '7601012345'],
      ['airtel_dth', 'Customer ID', 'My Account'],
      ['tata_play', 'Subscriber ID', '56677'],
      ['dish_tv', 'VC No.', '9501795017'],
      ['d2h', 'Customer ID', '9781897818'],
    ] as const;
    for (const [operator, label, hint] of examples) {
      const html = renderToStaticMarkup(<RechargeHelp currentLang={currentLang} operator={operator} />);
      expect(html).toContain('<summary>');
      expect(html).toContain('<figcaption>');
      expect(html).toContain('id-guide-picture');
      expect(html).toContain('id-guide-steps');
      expect(html.match(/class="id-guide-step"/g)).toHaveLength(3);
      expect(html).toContain(label);
      expect(html).toContain(hint);
      expect(html).toContain('href="/contact"');
      expect(html).not.toContain('[FILL IN]');
      expect(html).not.toContain('business-support');
      expect(html).not.toContain('id-photo-slot');
      expect(html).toContain(currentLang === 'ta' ? 'மாதிரி படம்' : 'Example only');
    }
  });
  it('does not show unselected operator instructions or send a message automatically', () => {
    const empty = renderToStaticMarkup(<RechargeHelp currentLang="en" />);
    expect(empty).not.toContain('id-guide-picture');
    expect(empty).toContain('Select your DTH company first');
    const tata = renderToStaticMarkup(<RechargeHelp currentLang="en" operator="tata_play" fieldLabel="Subscriber ID" />);
    expect(tata).toContain('SUB');
    expect(tata).not.toContain('My Account');
    expect(tata).not.toContain('sms:');
    expect(tata).not.toContain('7601012345');
  });
  it('tells d2h customers to use Customer ID rather than the viewing card', () => {
    const html = renderToStaticMarkup(<RechargeHelp currentLang="en" operator="d2h" />);
    expect(html).toContain('not the VC number');
    expect(html).toContain('href="tel:9781897818"');
  });
  it('uses brand colour for payment actions for every operator', () => {
    for (const operator of ['sun_direct', 'tata_play', 'airtel_dth', 'dish_tv', 'd2h'] as const) {
      expect(getOperatorTheme(operator).primaryColor).toBe('var(--color-brand)');
    }
  });
  it('shows the monthly equivalent even for a one-month catalog row', () => {
    const plan: BrowsePlan = { id: 'fixture', operator: 'sun_direct', name: 'Fixture', type: 'HD', duration_months: 1, price: 259, monthly_equivalent_rate: 259, channel_counts_unavailable: true, channels: [], genre_tags: [], is_recommended: false };
    const html = renderToStaticMarkup(<PlanCard plan={plan} currentTheme={getOperatorTheme('sun_direct')} currentLang="en" isSelectedForCompare={false} canAddToCompare onToggleCompare={vi.fn()} onSelectPlan={vi.fn()} />);
    expect(html).toContain('₹259 / month');
    expect(html).toContain('catalog-duration-cell');
    expect(html).toMatch(/class="compact-plan-actions">[\s\S]*type="checkbox"[\s\S]*type="button"/);
  });
  it.each(['en', 'ta'] as const)('gives connection-specific guidance for network failures in %s', lang => {
    const message = localizeCustomerError('Failed to fetch', lang);
    expect(message).not.toBe('Failed to fetch');
    expect(message).toMatch(lang === 'en' ? /connection/ : /இணைப்பை/);
  });
});
