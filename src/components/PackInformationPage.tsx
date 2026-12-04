import { ServiceJourneyLinks } from './ServiceJourneyLinks';
import { LegalFooterLinks } from './LegalFooterLinks';
import React from 'react';
import { packInformationPath } from '../lib/packInformation';
import { packBoxType, packPackageType, packageTypeLabel, pricesStale, type CatalogData } from '../lib/newConnectionCatalog';
import { validityLabel } from '../lib/newConnectionDisplay';
import type { VisiblePack } from '../lib/newConnectionBrowse';
import { ShortFaq } from './ShortFaq';
import { packPageFaqs } from '../lib/pageFaqs';

const money = (price: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(price);
export function PackInformationPage({ items, data, item, recharge = false }: { recharge?: boolean; items: VisiblePack[]; data: CatalogData; item?: VisiblePack }) {
  const brands = [...new Map(items.map(entry => [entry.brand.id, entry.brand])).values()];
  const related = item ? items.filter(entry => entry.brand.id === item.brand.id && entry.pack.id !== item.pack.id).slice(0, 6) : [];
  return <div className="faq-shell">
    <header><a href="/">DTH Tamizhan</a><nav aria-label="Main"><a href="/new-connection">Browse new connections</a><a href="/help">Get help</a></nav></header>
    <main id="main-content" lang="en">
      <nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/packs">DTH packs</a>{item && <> / {item.pack.name}</>}</nav>
      <article>
        <h1>{item ? `${item.brand.name} ${item.pack.name}` : 'DTH pack information'}</h1>
        <p className="faq-intro">{item ? 'Check the listed prices, validity and channels before choosing this new-connection pack.' : 'Explore published connection packs by operator, then review the price, validity and channel list for each offer.'}</p>
        {item ? <>
          <section><h2>About this pack</h2>
            <p>{item.brand.name} {item.pack.name} is listed as a {item.pack.type} new-connection pack{item.pack.language ? ` for ${item.pack.language} viewers` : ''}{item.pack.region ? ` in ${item.pack.region}` : ''}.</p>
            <p>Box type: {packBoxType(item.pack)}. {packPackageType(item.pack) ? `Package: ${packageTypeLabel(packPackageType(item.pack))}.` : 'Confirm equipment inclusions in the booking summary.'}</p>
            {item.pack.highlights.length > 0 && <ul>{item.pack.highlights.map(highlight => <li key={highlight}>{highlight}</li>)}</ul>}
            {item.brand.serviceNote && <p>{item.brand.serviceNote}</p>}
          </section>
          <section><h2>Prices and subscription validity</h2>
            <ul>{item.pack.pricingOptions.map(option => <li key={option.validityDays}><strong>{money(option.price)}</strong> for {validityLabel(option.validityDays, 'en', option.validityMonths)}</li>)}</ul>
            <p>These are catalog booking prices for a new connection, not a promise of the same renewal or recharge tariff. Review the amount due now and any balance due at installation before confirming.</p>
            {item.pack.priceLastVerifiedAt && Number.isFinite(Date.parse(item.pack.priceLastVerifiedAt)) && <p>Price last verified: <time dateTime={item.pack.priceLastVerifiedAt}>{new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(new Date(item.pack.priceLastVerifiedAt))}</time>.</p>}
            {pricesStale(item.pack.priceLastVerifiedAt) && <p>Prices have not been verified in the last 30 days. Confirm the amount with our team before paying.</p>}
            {data.settings.priceDisclaimer && <p>{data.settings.priceDisclaimer}</p>}
          </section>
          <section><h2>Listed channels</h2>
            <p>{item.counts.channelCount} {item.counts.channelCount === 1 ? 'channel is' : 'channels are'} listed in the published catalog, including {item.counts.hdChannelCount} HD {item.counts.hdChannelCount === 1 ? 'channel' : 'channels'}. Channel availability can change; confirm must-have channels before booking.</p>
            {item.channels.length ? <ul>{[...item.channels].sort((a, b) => a.genre.localeCompare(b.genre) || a.name.localeCompare(b.name)).map(channel => <li key={channel.id}>{channel.name}{channel.isHD ? ' (HD)' : ''}{channel.language ? ` — ${channel.language}` : ''}{channel.genre ? `, ${channel.genre}` : ''}</li>)}</ul> : <p>A channel list has not been published for this pack. Contact support for the details.</p>}
          </section>
          <section><h2>Booking and installation</h2>
            <p>Installation depends on address coverage and a confirmed visit. Check the selected offer and installation details in the booking summary.</p>
            <p><a href={`/new-connection/book?pack=${encodeURIComponent(item.pack.id)}&validity=${item.pack.pricingOptions[0].validityDays}`}>Review this pack and book</a></p>
            <p><a href="/faq/dth-installation">Installation questions</a> / <a href="/refund-policy">Cancellation and refund terms</a></p>
          </section>
        </> : <>
          <p>Pack information is in English. Prices and channel lists come from the published catalog. These pages cover new connections; recharge tariffs may differ.</p>
          {brands.map(brand => <section key={brand.id}><h2>{brand.name} packs</h2>{brand.description && <p>{brand.description}</p>}<ul className="faq-index">{items.filter(entry => entry.brand.id === brand.id).map(entry => <li key={entry.pack.id}><a href={packInformationPath(entry)}>{entry.pack.name}</a><p>{entry.pack.type} pack{entry.pack.language ? `, ${entry.pack.language}` : ''}; {entry.counts.channelCount} listed channels. View prices and available validity options.</p></li>)}</ul></section>)}
          {!items.length && <p>No connection packs are currently published. <a href="/contact">Contact our team</a> for available options.</p>}
        </>}
        <ServiceJourneyLinks recharge={recharge} />
        <ShortFaq entries={packPageFaqs(item)} />
      </article>
      {!!related.length && <aside><h2>More {item!.brand.name} packs</h2><ul>{related.map(entry => <li key={entry.pack.id}><a href={packInformationPath(entry)}>{entry.pack.name}</a></li>)}</ul></aside>}
    </main>
    <footer><LegalFooterLinks currentLang="en" /></footer>
  </div>;
}
