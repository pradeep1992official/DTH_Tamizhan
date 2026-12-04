import React from 'react';
import { PublicInformationLayout } from './PublicInformationLayout';
import { ShortFaq } from './ShortFaq';
import { serviceRequestFaqs } from '../lib/pageFaqs';

export function ServiceRequestPage() {
  return <PublicInformationLayout title="DTH service requests and complaint help in Tamil Nadu" intro="Get help with a DTH signal problem, connection, booking or payment. Share the details and track the team's reply in your account.">
    <section><h2>Choose the right help</h2><ul><li>No signal or a problem with the box, dish or connection.</li><li>Installation, relocation or an existing new-connection booking.</li><li>Payment deducted, pending payment or refund questions.</li></ul><p>General support is free. Any optional paid complaint assistance is explained before checkout; confirm charges for any technician work before agreeing.</p></section>
    <section><h2>Have these details ready</h2><p>Keep the operator, error message, booking or payment reference, and any requested address details ready. Never share passwords, OTPs, payment PINs or CVVs.</p><p><a href="/help">Sign in and raise a service request</a></p><p><a href="/my-tickets">Track an existing request in My tickets</a></p></section>
    <ShortFaq entries={serviceRequestFaqs} />
  </PublicInformationLayout>;
}
