import React from 'react';

export function ServiceJourneyLinks({ recharge = false }: { recharge?: boolean }) {
  return <section className="service-journey-links" aria-label="Continue with DTH Tamizhan">
    <h2>Choose your next step</h2>
    <nav aria-label="Booking, recharge and support">
      <a href="/new-connection"><span>New connection</span><strong>Compare packs and book</strong><b aria-hidden="true">→</b></a>
      {recharge && <a href="/recharge"><span>Recharge</span><strong>Recharge an existing box</strong><b aria-hidden="true">→</b></a>}
      <a href="/locations"><span>Installation</span><strong>Find your town or city</strong><b aria-hidden="true">→</b></a>
      <a href="/account/bookings"><span>My account</span><strong>Track your booking</strong><b aria-hidden="true">→</b></a>
      <a href="/help"><span>Support</span><strong>Get connection or payment help</strong><b aria-hidden="true">→</b></a>
    </nav>
    <p className="service-journey-policy">Before confirming, read the <a href="/terms">terms of use</a>, <a href="/refund-policy">cancellation and refund policy</a> and <a href="/privacy-policy">privacy policy</a>. <a href="/contact">Contact and grievance details</a>.</p>
  </section>;
}
