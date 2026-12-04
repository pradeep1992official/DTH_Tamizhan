import React from 'react';
import { PublicInformationLayout } from './PublicInformationLayout';
import { ShortFaq } from './ShortFaq';
import type { RechargePackInformation } from '../lib/searchLandingContent';
import { rechargeDiscountPaise, type RewardsSettings } from '../lib/rewards';

const money = (price: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(price);
const checkout = (pack: RechargePackInformation, id: string) => '/recharge?' + new URLSearchParams({ operator: pack.operator.id, plan: id });

export function RechargePackInformationPage({ packs, pack, recharge }: { packs: RechargePackInformation[]; pack?: RechargePackInformation; recharge: boolean }) {
  return <PublicInformationLayout recharge={recharge} title={pack ? `${pack.operator.name} ${pack.name} recharge pack` : 'DTH recharge pack information'} intro="Review published recharge prices, subscription durations and channel information before selecting a plan. These tariffs are separate from new-connection package prices.">
    {!recharge ? <p>Online recharge is currently unavailable. <a href="/contact">Contact our team</a> for help or <a href="/packs">compare new-connection packs</a>.</p> : pack ? <>
      <section><h2>Prices and available durations</h2><p>Operator: {pack.operator.name}. Pack type: {pack.type}. Confirm the selected subscriber account and channel requirements before paying.</p>
        {pack.options.map(option => <div key={option.id}><h3>{option.months}-month recharge: {money(option.price)}</h3><p>{option.channels === undefined ? 'Channel totals have not been published for this option.' : `${option.channels} listed channels${option.hdChannels === undefined ? '' : `, including ${option.hdChannels} HD`}.`}</p>
          {option.highlights.length > 0 && <details><summary>Published channel names for this duration</summary><ul>{option.highlights.map((channel, index) => <li key={index}>{channel}</li>)}</ul></details>}
          <p><a href={checkout(pack, option.id)}>Review this {option.months}-month recharge</a></p>
        </div>)}
        <p>Prices and channels can change. Review the selected plan and final payable amount in Recharge; any eligible discount is calculated there.</p>
      </section>
      <p><a href="/offers/6-month-dth-recharge">Six-month recharge offers</a> / <a href="/offers/12-month-dth-recharge">Twelve-month recharge offers</a></p>
    </> : packs.length ? <ul className="faq-index">{packs.map(item => <li key={item.path}><a href={item.path}>{item.operator.name} {item.name} ({item.type})</a><p>Review prices for {item.options.map(option => option.months).join(', ')} months and the published channel details.</p></li>)}</ul> : <p>No recharge packs are currently published. Contact our team before making a payment.</p>}
    <ShortFaq entries={[
      { question: 'Are these prices for a new DTH connection?', answer: 'No. These are recharge catalog prices for an existing subscriber account. New-connection packs have separate equipment and installation details.' },
      { question: 'Will a six- or twelve-month recharge receive a discount?', answer: 'Any discount depends on the current offer settings and the selected plan duration. Review the offer page and final payable amount before paying; a discount is not assumed.' },
      { question: 'What if the channels or price I need are not listed?', answer: 'Confirm the correct operator, account and plan with support before paying. Missing channel totals are not estimates of the actual number of channels.' },
    ]} />
  </PublicInformationLayout>;
}

export function RechargeOfferPage({ months, packs, settings, recharge }: { months: 6 | 12; packs: RechargePackInformation[]; settings: RewardsSettings | null; recharge: boolean }) {
  const eligible = packs.flatMap(pack => pack.options.filter(option => option.months === months).map(option => ({ pack, option })));
  const configured = settings ? months === 6 ? settings.rechargeSixMonthPaise : settings.rechargeTwelveMonthPaise : 0;
  const active = recharge && settings?.enabled === true && configured > 0 && eligible.length > 0;
  return <PublicInformationLayout recharge={recharge} title={`${months}-month DTH recharge plans and offers`} intro={`Compare published ${months}-month recharge options, check current discount availability and review the amount payable before recharging.`}>
    <section><h2>Current offer availability</h2>
      {!recharge ? <p>Online recharge is currently unavailable on DTH Tamizhan. No recharge discount can be claimed here at present.</p> : active ? <p>Get up to <strong>{money(configured / 100)} off</strong> an eligible {months}-month recharge. The discount cannot exceed the original plan price.</p> : <p>No active {months}-month recharge discount is currently available to select. Check the published plans below or contact the team for help.</p>}
      <p>The offer applies to eligible recharge plans with the stated duration, rather than custom top-ups or new-connection equipment packages. Offer settings can change; the final payment review shows the applicable discount.</p>
    </section>
    {recharge && <section><h2>Published {months}-month plans</h2>{eligible.length ? <ul className="faq-index">{eligible.map(({ pack, option }) => {
      const discount = settings ? rechargeDiscountPaise(months, Math.round(option.price * 100), settings) : 0;
      return <li key={option.id}><a href={pack.path}>{pack.operator.name} {pack.name} ({pack.type})</a><p>Catalog price: {money(option.price)} for {months} months.{discount > 0 && <> Current discount: {money(discount / 100)}. After discount: <strong>{money((Math.round(option.price * 100) - discount) / 100)}</strong>.</>}</p><a href={checkout(pack, option.id)}>Review this recharge</a></li>;
    })}</ul> : <p>No {months}-month recharge plans are currently published. Do not pay using a price from an old offer.</p>}</section>}
    <section><h2>Before you pay</h2><p>Check the subscriber ID, operator, plan validity and final payable amount. A successful payment does not by itself confirm operator recharge completion. Track the status in Recharge history and contact support if it remains unclear.</p><p><a href="/refund-policy">Read cancellation and refund terms</a> / <a href="/service-request">Ask for payment or recharge help</a></p></section>
    <ShortFaq entries={[
      { question: `How do I get the ${months}-month recharge offer?`, answer: active ? `Choose a published ${months}-month recharge plan and review the eligible discount before payment. It is capped at the original price and depends on the current offer settings.` : `There is no selectable ${months}-month recharge discount at present. Check the current plans or contact support before making a payment.` },
      { question: 'Does this offer apply to new connections or custom top-ups?', answer: 'This page covers duration-based recharge plans. New-connection equipment packages and custom top-ups do not qualify through this recharge offer.' },
      { question: 'Can I assume an extra free month or a refund?', answer: 'Use the subscription duration and payable amount shown for the selected plan. Do not assume an extra free month or automatic refund; check the applicable plan and refund terms.' },
    ]} />
  </PublicInformationLayout>;
}
