import React from 'react';
import { PublicInformationLayout } from './PublicInformationLayout';
import { ShortFaq } from './ShortFaq';
import { matchesOperator, operatorPages, operatorPagePath, type OperatorPage, type RechargePackInformation } from '../lib/searchLandingContent';
import type { VisiblePack } from '../lib/newConnectionBrowse';
import { packInformationPath } from '../lib/packInformation';

export function OperatorInformationPage({ operator, items, rechargePacks, recharge }: { operator?: OperatorPage; items: VisiblePack[]; rechargePacks: RechargePackInformation[]; recharge: boolean }) {
  const connections = operator ? items.filter(item => matchesOperator(operator, item.brand.name + item.brand.slug)) : [];
  const packs = operator ? rechargePacks.filter(pack => pack.operator.id === operator.id) : [];
  const name = operator?.name || 'DTH';
  return <PublicInformationLayout recharge={recharge} title={operator ? `${name} connections, packs and service help` : 'DTH operators and pack information'} intro={operator ? `Review ${name} pack information published by DTH Tamizhan, compare available options and find help with a connection or service request.` : 'Choose an operator to review published new-connection and recharge pack details, installation guidance and support options.'}>
    {!operator ? <ul className="faq-index">{operatorPages.map(item => <li key={item.id}><a href={operatorPagePath(item)}>{item.name} packs and connections</a></li>)}</ul> : <>
      <section><h2>{name} new-connection packs</h2>{connections.length ? <ul className="faq-index">{connections.map(item => <li key={item.pack.id}><a href={packInformationPath(item)}>{item.pack.name}</a><p>{item.pack.type}; {item.counts.channelCount} listed channels. Review prices, validity and equipment before booking.</p></li>)}</ul> : <p>No {name} new-connection packs are currently published in our catalog. <a href="/contact">Contact the team</a> to ask about available options.</p>}</section>
      <section><h2>{name} recharge pack details</h2>{!recharge ? <p>Online recharge is currently unavailable on DTH Tamizhan. You can still contact our team for connection or booking help.</p> : packs.length ? <ul className="faq-index">{packs.map(pack => <li key={pack.path}><a href={pack.path}>{pack.name} ({pack.type})</a><p>Published durations: {pack.options.map(option => option.months).join(', ')} months. View the listed prices and channel information.</p></li>)}</ul> : <p>No {name} recharge packs are currently published. Confirm the correct pack with the team before making a payment.</p>}
        {recharge && <p><a href="/offers/6-month-dth-recharge">Six-month recharge plans and offers</a> / <a href="/offers/12-month-dth-recharge">Twelve-month recharge plans and offers</a></p>}
      </section>
      <section><h2>Installation and support</h2><p><a href="/locations">Check city installation guidance</a>, provide your full address and pincode, and wait for the team to confirm coverage and the visit.</p><p><a href="/service-request">Get help with a signal problem, booking or payment</a>.</p></section>
    </>}
    <ShortFaq entries={[
      { question: `How do I choose a ${name} pack?`, answer: 'Check the published price, validity, required channels and equipment. New-connection and recharge prices are different, so choose the appropriate pack type.' },
      { question: 'Does every listed operator have a pack available?', answer: 'Availability depends on the published catalog. If an operator has no published packs, contact the team to confirm options rather than paying against an old advertised price.' },
      { question: 'How do I ask for installation or service help?', answer: 'Provide your address and pincode for installation, or use Service request for a problem. The team confirms exact coverage, appointment availability and any applicable charges.' },
    ]} />
  </PublicInformationLayout>;
}
