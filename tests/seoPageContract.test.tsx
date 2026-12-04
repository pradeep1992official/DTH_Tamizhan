import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { pageMetadata } from '../src/lib/pageMetadata';
import { packInformationMetadata, publishedPackInformation } from '../src/lib/packInformation';
import { serviceLocations } from '../src/lib/locationContent';
import { faqGuides } from '../src/lib/faqContent';
import { POLICY_ROUTES } from '../src/lib/trustContent';
import { packInformationFixture } from './fixtures/packInformation';
import { PublicHomePage } from '../src/components/PublicHomePage';
import { LocationPage } from '../src/components/LocationPage';
import { PackInformationPage } from '../src/components/PackInformationPage';
import { FaqPage } from '../src/components/FaqPage';
import { PolicyPage } from '../src/components/PolicyPage';
import { NewConnectionPages } from '../src/components/NewConnection/NewConnectionPages';
import { BookingPage } from '../src/components/NewConnection/BookingPage';

const paths = ['/', '/new-connection', '/new-connection/compare', '/new-connection/book', '/new-connection/packs/pack-one',
  '/packs', '/locations', '/faq', '/help', '/support', '/service-request', '/account', '/account/bookings', '/history',
  '/recharge', '/plans', '/connections', '/my-tickets', '/auth/email-link', '/technician', '/technician/signup', '/technician/jobs',
  '/admin', '/worker', '/dealer', ...['technicians', 'new-connections', 'catalog', 'tickets', 'customers', 'rewards', 'api-test', 'ai', 'payments', 'reports', 'admin-access'].map(tab => '/admin/' + tab),
  ...POLICY_ROUTES.map(route => route.path), ...serviceLocations.map(city => '/locations/' + city.slug), ...faqGuides.map(guide => '/faq/' + guide.slug), '/500', '/unknown-page'];

function expectSearchCopy(meta: { title: string; description: string }) {
  expect(meta.title.length, meta.title).toBeLessThanOrEqual(60);
  expect(meta.description.length, meta.description).toBeLessThanOrEqual(155);
  expect(meta.title).toMatch(/\| (?:Tamil Nadu|தமிழ்நாடு|[^|]+) \| DTH Tamizhan$/);
  expect(meta.title).not.toMatch(/[\r\n]/); expect(meta.description).not.toMatch(/[\r\n]/);
  expect(meta.description.trim().length).toBeGreaterThan(20);
}
function expectOneHeading(html: string) { expect(html.match(/<h1(?:\s|>)/g) || []).toHaveLength(1); }

describe('page search copy and primary headings', () => {
  it.each(['en', 'ta'] as const)('every %s route stays within the requested title and description limits in both feature modes', lang => {
    for (const enabled of [false, true]) for (const path of paths) expectSearchCopy(pageMetadata(path, lang, enabled));
  });
  it('gives pack variants distinct titles and handles unusually long catalog names', () => {
    const data = packInformationFixture(); const items = publishedPackInformation(data);
    for (const item of items) expectSearchCopy(packInformationMetadata(item));
    const full = items.find(item => item.pack.id === 'pack-one')!;
    const box = { ...full, pack: { ...full.pack, packageType: 'only_box' as const } };
    expect(packInformationMetadata(full).title).not.toBe(packInformationMetadata(box).title);
    const long = { ...full, pack: { ...full.pack, name: 'Tamil Family Entertainment '.repeat(7) } };
    expectSearchCopy(packInformationMetadata(long));
  });
  it('retains the complete city name in each location title', () => {
    for (const city of serviceLocations) expect(pageMetadata('/locations/' + city.slug).title).toContain(`| ${city.name} | DTH Tamizhan`);
  });
  it.each(['en', 'ta'] as const)('home, FAQ, legal and location pages render one H1 in %s', lang => {
    expectOneHeading(renderToStaticMarkup(<PublicHomePage lang={lang} recharge={false} />));
    for (const path of ['/faq', ...faqGuides.map(guide => '/faq/' + guide.slug)]) expectOneHeading(renderToStaticMarkup(<FaqPage path={path} currentLang={lang} />));
    for (const route of POLICY_ROUTES) expectOneHeading(renderToStaticMarkup(<MemoryRouter><PolicyPage policy={route.key} currentLang={lang} /></MemoryRouter>));
    for (const location of [undefined, ...serviceLocations]) expectOneHeading(renderToStaticMarkup(<LocationPage location={location} />));
  });
  it('pack index and information pages each render one H1', () => {
    const data = packInformationFixture(); const items = publishedPackInformation(data);
    for (const item of [undefined, ...items]) expectOneHeading(renderToStaticMarkup(<PackInformationPage items={items} data={data} item={item} />));
  });
  it('keeps an H1 while the catalog loads or a booking requires sign-in', () => {
    for (const path of ['/new-connection', '/new-connection/compare', '/new-connection/book']) {
      expectOneHeading(renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><NewConnectionPages currentLang="en" /></MemoryRouter>));
    }
    const data = packInformationFixture(); const items = publishedPackInformation(data);
    expectOneHeading(renderToStaticMarkup(<MemoryRouter initialEntries={['/new-connection/book?order=order-test']}><BookingPage data={data} items={items} lang="en" user={null} onOpenAuth={() => {}} /></MemoryRouter>));
  });
});
