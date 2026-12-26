import { expect, it } from 'vitest';
import { adminCsv, inAdminDateRange, recordedPaymentTotals } from '../src/lib/adminTable';

it('filters payment dates by the India calendar including midnight boundaries', () => {
  expect(inAdminDateRange('2026-12-01T18:29:59.999Z', '2026-12-02', '')).toBe(false);
  expect(inAdminDateRange('2026-12-01T18:30:00.000Z', '2026-12-02', '2026-12-02')).toBe(true);
  expect(inAdminDateRange('2026-12-02T18:30:00.000Z', '', '2026-12-02')).toBe(false);
});

it('keeps gross, recorded refunds and net separate and quotes exported values', () => {
  expect(recordedPaymentTotals([
    { amount: 100, status: 'paid', providerStatus: 'captured', amountRefunded: 35 },
    { amount: 50, status: 'refunded' },
    { amount: 75, status: 'initiated' },
    { amount: 25, status: 'paid', currency: 'USD' },
  ])).toEqual({ gross: 150, refunds: 85, net: 65, count: 2 });
  expect(adminCsv([['=1+2', 'A,"B"', -10]])).toBe('"\'=1+2","A,""B""","-10"');
});
