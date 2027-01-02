import { describe, it, expect } from 'vitest';
import { trafficPage, trafficSource } from '../src/lib/siteTraffic';
import { trafficEventSchema, trafficRanges, summarizeTraffic } from '../server/models/siteTraffic';

describe('site traffic', () => {
  it('counts only public page categories', () => {
    expect(trafficPage('/recharge')).toBe('Recharge');
    expect(trafficPage('/new-connection/packs/111')).toBe('New connections');
    for (const path of ['/admin','/admin/overview','/technician/jobs','/account','/history','/auth/email-link','/worker','/dealer']) expect(trafficPage(path)).toBeNull();
  });
  it('categorizes links without sending URLs or query parameters', () => {
    expect(trafficSource('https://www.google.co.in/search?q=abc','https://dthtamizhan.in')).toBe('Search');
    expect(trafficSource('', 'https://dthtamizhan.in', '?utm_source=whatsapp')).toBe('Social');
    expect(trafficSource('', 'https://dthtamizhan.in', '?ref=secret')).toBe('Referral');
    expect(trafficSource('https://dthtamizhan.in/recharge','https://dthtamizhan.in')).toBe('Internal');
    expect(trafficSource('https://example.net/private','https://dthtamizhan.in')).toBe('Other website');
  });
  it('uses IST midnight and Monday as week start, deduplicates browsers and events across days', () => {
    const now = new Date('2027-01-04T02:00:00Z');
    expect(trafficRanges(now).today).toBe('2027-01-04');
    const base = { page: 'Home' as const, source: 'Search' as const, device: 'Mobile' as const };
    const entries = [
      {...base, event:'1',visitor:'a',at:'2027-01-03T18:29:59Z'},
      {...base, event:'2',visitor:'a',at:'2027-01-03T18:30:00Z'},
      {...base, event:'2',visitor:'a',at:'2027-01-03T18:30:00Z'},
      {...base, event:'3',visitor:'b',at:'2027-01-04T01:00:00Z'},
      {...base, event:'4',visitor:'c',at:'2026-11-01T00:00:00Z'},
    ];
    const report = summarizeTraffic(entries, now);
    expect(report.today).toEqual({visitors:2,pageViews:2});
    expect(report.week).toEqual({visitors:2,pageViews:2});
    expect(report.last30).toEqual({visitors:2,pageViews:3});
    expect(report.daily.at(-2)?.visitors).toBe(1);
    expect(report.daily.at(-1)?.visitors).toBe(2);
  });
  it('rejects unexpected identifiers and fields', () => {
    const event = { visitor:'5c15d459-4c78-4e52-8b22-5efe8d382e7f', event:'3c15d459-4c78-4e52-8b22-5efe8d382e7f', page:'Home',source:'Search',device:'Mobile' };
    expect(trafficEventSchema.safeParse(event).success).toBe(true);
    expect(trafficEventSchema.safeParse({...event, email:'private@example.com'}).success).toBe(false);
    expect(trafficEventSchema.safeParse({...event, page:'/admin'}).success).toBe(false);
  });
});
