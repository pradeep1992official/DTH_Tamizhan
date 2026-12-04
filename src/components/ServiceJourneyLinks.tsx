import React from 'react';

export function ServiceJourneyLinks({ recharge = false }: { recharge?: boolean }) {
  return <section className="service-journey-links" aria-label="Continue with DTH Tamizhan">
    <h2>Choose your next step</h2>
    <nav aria-label="Booking, recharge and support"><ul>
      <li><a href="/new-connection">Compare connections and start a booking</a></li>
      {recharge && <li><a href="/recharge">Recharge an existing connection</a></li>}
      <li><a href="/locations">Find your town or city</a></li>
      <li><a href="/account/bookings">Track your booking</a></li>
      <li><a href="/help">Get help with a connection or payment</a></li>
    </ul></nav>
    <p>Before confirming, read the <a href="/terms">terms of use</a>, <a href="/refund-policy">cancellation and refund policy</a> and <a href="/privacy-policy">privacy policy</a>. <a href="/contact">Contact and grievance details</a>.</p>
  </section>;
}
