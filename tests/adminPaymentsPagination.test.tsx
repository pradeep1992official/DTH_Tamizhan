import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { PaymentsTab } from '../src/components/Admin/tabs/PaymentsTab';

const defaults = {
  payments: [],
  paymentsLoading: false,
  onRefresh: vi.fn(),
  onLoadMore: vi.fn(),
  currentTheme: { isLightMode: true } as any,
  currentLang: 'en' as const,
};

it('offers loading the next server page when payment records continue', () => {
  const html = renderToStaticMarkup(<PaymentsTab {...defaults} hasMore />);
  expect(html).toContain('Load more payments');
});

it('hides pagination when there is no next payment page', () => {
  const html = renderToStaticMarkup(<PaymentsTab {...defaults} hasMore={false} />);
  expect(html).not.toContain('Load more payments');
});

it('disables pagination while a page is loading', () => {
  const html = renderToStaticMarkup(<PaymentsTab {...defaults} paymentsLoading hasMore />);
  expect(html).toContain('Loading payments…');
  expect(html).toContain('disabled=""');
});
