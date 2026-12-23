import React from 'react';
import { PublicInformationLayout } from './PublicInformationLayout';
import { ShortFaq } from './ShortFaq';
import { serviceRequestFaqs } from '../lib/pageFaqs';

export function ServiceRequestPage() {
  return <PublicInformationLayout title="DTH service requests and complaint help in Tamil Nadu" intro="Get help with a DTH signal problem, connection, booking or payment. Share the details and track the team's reply in your account.">
    <section className="service-request-options" aria-labelledby="service-request-options-title">
      <div className="service-request-section-heading">
        <span>1</span>
        <h2 id="service-request-options-title">Choose the right help</h2>
      </div>
      <div className="service-request-option-grid">
        <article>
          <span className="service-request-option-type">Signal & equipment</span>
          <h3>No signal or technical issue</h3>
          <p>Box, dish, remote, set-top box or connection problems.</p>
        </article>
        <article>
          <span className="service-request-option-type">New connection</span>
          <h3>Installation or booking help</h3>
          <p>Installation, relocation or an existing new-connection booking.</p>
        </article>
        <article>
          <span className="service-request-option-type">Payments</span>
          <h3>Recharge or refund issue</h3>
          <p>Deducted payment, pending status or refund questions.</p>
        </article>
      </div>
      <p className="service-request-notice">General support is free. Optional paid complaint assistance is explained before checkout. Confirm any technician work or visit charge before agreeing.</p>
    </section>
    <section className="service-request-details" aria-labelledby="service-request-details-title">
      <div className="service-request-section-heading">
        <span>2</span>
        <h2 id="service-request-details-title">Have these details ready</h2>
      </div>
      <p>Keep the operator, error message, booking or payment reference, and requested address details ready.</p>
      <p className="service-request-security">Never share passwords, OTPs, payment PINs or CVVs.</p>
      <div className="service-request-actions">
        <a className="service-request-primary" href="/help">Sign in and raise a request</a>
        <a className="service-request-secondary" href="/my-tickets">Track My Support Requests</a>
      </div>
    </section>
    <ShortFaq entries={serviceRequestFaqs} />
  </PublicInformationLayout>;
}
