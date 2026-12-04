import React from 'react';
import { PublicInformationLayout } from './PublicInformationLayout';
import { ShortFaq } from './ShortFaq';
import type { PublishedServiceArea } from '../lib/searchLandingContent';
import { serviceLocations, locationPath } from '../lib/locationContent';
import { BUSINESS_DETAILS } from '../lib/trustContent';

export function ServiceAreaPage({ areas, area, recharge = false }: { recharge?: boolean; areas: PublishedServiceArea[]; area?: PublishedServiceArea }) {
  const cities = area ? serviceLocations.filter(city => city.district === area.name) : [];
  const enquiry = `Hello, please confirm DTH installation at my address${area ? ` in ${area.name} district` : ''}. My pincode is: `;
  return <PublicInformationLayout recharge={recharge} title={area ? `DTH installation in ${area.name} district` : 'Published DTH installation service areas'} intro={area ? `${area.name} is listed in the current district service-area settings. Share your full address and pincode so our team can confirm installation at your location.` : 'These districts come from the current installation service-area settings. Exact address coverage and visit availability still require confirmation.'}>
    {area ? <>
      <section><h2>Confirm your installation address</h2><p>Provide the full address, six-digit pincode, landmark and a reachable mobile number. A district listing does not guarantee that every building is serviceable.</p><p><a href={`https://wa.me/${BUSINESS_DETAILS.phone.replace(/\D/g, '')}?text=${encodeURIComponent(enquiry)}`}>Ask about installation in {area.name}</a></p></section>
      <section><h2>Choose your pack and equipment</h2><p><a href="/packs">Compare published connection packs</a> by operator, price, validity, channels and equipment. Ask whether existing equipment is compatible before choosing a box-only offer.</p><p><a href="/new-connection">Review available new connections</a> and check the payment summary before booking.</p></section>
      {!!cities.length && <section><h2>City guides in this district</h2><ul>{cities.map(city => <li key={city.slug}><a href={locationPath(city)}>{city.name} installation guidance</a></li>)}</ul></section>}
    </> : areas.length ? <ul className="faq-index">{areas.map(item => <li key={item.path}><a href={item.path}>{item.name} district</a></li>)}</ul> : <p>A district list is not currently published. <a href="/contact">Contact our team</a> to check your address, or <a href="/locations">read the city installation guides</a>.</p>}
    <ShortFaq entries={[
      { question: 'Does a listed district guarantee installation at every address?', answer: 'No. Provide the exact address and pincode. The team must confirm local availability, equipment suitability and the installation visit.' },
      { question: 'What if my town is not listed separately?', answer: 'Use the relevant district page and send your town, full address and pincode to the team. A missing town page does not itself confirm or rule out coverage.' },
      { question: 'Where do I ask for help with an existing connection?', answer: 'Open Service request, sign in and describe the operator and problem. Confirm any proposed work or visit charges before agreeing.' },
    ]} />
  </PublicInformationLayout>;
}
