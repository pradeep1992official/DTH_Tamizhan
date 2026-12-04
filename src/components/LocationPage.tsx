import { ServiceJourneyLinks } from './ServiceJourneyLinks';
import { LegalFooterLinks } from './LegalFooterLinks';
import React from 'react';
import { BUSINESS_DETAILS } from '../lib/trustContent';
import { locationPath, serviceLocations, type ServiceLocation } from '../lib/locationContent';
import { ShortFaq } from './ShortFaq';
import { locationPageFaqs } from '../lib/pageFaqs';

export function LocationPage({ location, recharge = false }: { location?: ServiceLocation; recharge?: boolean }) {
  const phone = BUSINESS_DETAILS.phone.replace(/\D/g, '');
  const enquiry = location ? `Hello, I need a DTH connection in ${location.name}, ${location.district} district. My installation pincode is: ` : 'Hello, please help me confirm DTH installation coverage for my address. My city and pincode are: ';
  return <div className="faq-shell">
    <header><a href="/">DTH Tamizhan</a><nav aria-label="Main"><a href="/packs">Pack information</a><a href="/help">Get help</a></nav></header>
    <main id="main-content">
      <nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/locations">Tamil Nadu cities</a>{location && <> / {location.name}</>}</nav>
      <article>
        <h1>{location ? `DTH connection and installation in ${location.name}` : 'DTH installation enquiries across Tamil Nadu'}</h1>
        <p>{location ? `Planning a new connection in ${location.name}, ${location.district} district? Compare the published packs, then confirm coverage for your full installation address.` : 'Choose your city for installation guidance and a city-specific enquiry. Our team confirms address coverage and visit availability before installation.'}</p>
        {location ? <>
          <section><h2>Check your {location.name} address</h2>
            <p>Give us your six-digit pincode, locality, street address and a nearby landmark in {location.name}. Include {location.district} as your district when it matches your installation address; nearby localities can fall under a different district.</p>
            <p>City coverage does not guarantee installation at every address. <a href="/areas">Check the published service districts</a> and confirm the exact location, equipment requirements and installation slot with our team before paying.</p>
            <a href={`https://wa.me/${phone}?text=${encodeURIComponent(enquiry)}`}>Ask about installation in {location.name}</a>
          </section>
          <section><h2>Compare connection packs before booking</h2>
            <p><a href="/packs">Review pack prices, validity and channels</a>. Choose a full-set offer if you need the equipment it lists, or ask whether a box-only pack suits your existing dish.</p>
            <p>The booking summary shows the amount due now and any balance due at installation. Prices are tied to the selected pack, rather than a separate advertised {location.name} price.</p>
          </section>
          <section><h2>Prepare for the installation visit</h2>
            <ul><li>Share your full {location.name} address and a reachable mobile number.</li><li>Tell us whether your home already has a dish and wiring.</li><li>Arrange permission and safe access to the intended dish location, especially in a shared building.</li><li>Wait for the team to confirm your visit; submitting a request does not reserve a guaranteed installation time.</li></ul>
            <p><a href="/faq/dth-installation">Read installation timing and equipment FAQs</a> or <a href="/new-connection">start comparing available connections</a>.</p>
          </section>
          <section><h2>Support for your booking</h2><p>Keep your booking reference and {location.name} installation address ready when contacting us. <a href="/account/bookings">My Bookings</a> shows your booking updates after sign-in.</p>
            <p>Call <a href={`tel:+${phone}`}>{BUSINESS_DETAILS.phone}</a> during {BUSINESS_DETAILS.supportHours}.</p>
            {location.slug === 'thirukoilur' ? <p>Our documented business address is {BUSINESS_DETAILS.address}. Contact us before making a visit.</p> : <p>Support is coordinated by {BUSINESS_DETAILS.legalName}, trading as DTH Tamizhan, from {BUSINESS_DETAILS.address}. This page does not list a separate {location.name} branch.</p>}
          </section>
        </> : <ul className="faq-index">{serviceLocations.map(city => <li key={city.slug}><a href={locationPath(city)}>{city.name}</a><p>{city.district} district — address coverage, pack selection and installation enquiries.</p></li>)}</ul>}
        <ServiceJourneyLinks recharge={recharge} />
        <ShortFaq entries={locationPageFaqs(location)} />
      </article>
    </main>
    <footer><LegalFooterLinks currentLang="en" /></footer>
  </div>;
}
