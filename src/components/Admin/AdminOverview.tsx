import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AdminSiteTraffic } from './AdminSiteTraffic';

const queues = [
  ['shopReview', 'Shop orders awaiting review', '/admin/shop?status=requested', 'Review stock before confirming'],
  ['shopShip', 'Shop orders to dispatch', '/admin/shop?status=ready', 'Hand parcels to the courier and record tracking'],
  ['shopDelivery', 'Shop orders in transit', '/admin/shop?status=shipped', 'Mark orders delivered after courier confirmation'],
  ['shopStock', 'Out-of-stock shop products', '/admin/shop?stock=out', 'Update stock quantities after restocking'],
  ['pending', 'Paid recharges awaiting processing', '/admin/pending', 'Payment received, fulfillment pending'],
  ['contact', 'Bookings awaiting contact', '/admin/new-connections?status=received', 'Contact the customer'],
  ['scheduling', 'Bookings awaiting scheduling', '/admin/new-connections?stage=scheduling', 'Contacted or booked, visit details pending'],
  ['review', 'Payment review', '/admin/new-connections?awaiting=true', 'Online payments that need verification'],
  ['bookingRefunds', 'Booking refunds in progress', '/admin/new-connections?status=refund_initiated', 'Check the existing booking refund'],
  ['overdue', 'Overdue complaint refunds', '/admin/tickets?type=service_request&queue=overdue', 'Paid complaints past the placement deadline'],
  ['refunding', 'Refunds in progress', '/admin/tickets?type=service_request&queue=refunding', 'Follow up on the existing refund'],
  ['open', 'Open help tickets', '/admin/tickets?queue=open', 'Open and in-progress support requests'],
  ['technician', 'Technician escalations', '/admin/tickets?queue=operator', 'Jobs escalated for operator registration'],
  ['renewals', 'Upcoming renewals', '/admin/customers?renewal=upcoming', 'Renewal dates in the next 30 days'],
] as const;

type QueueCount = number | { live: number; test: number; unknown?: number };

// The overview is for live operations. Retain unknown-mode items so real work is not hidden.
export function formatOverviewCount(count: QueueCount | null | undefined, loading = false): string {
  if (loading) return 'Loading...';
  if (count == null) return 'Unavailable';
  if (typeof count === 'number') return String(count);
  return `${count.live} live${count.unknown ? ` · ${count.unknown} mode not recorded` : ''}`;
}
const attentionQueues = new Set(['pending', 'review', 'overdue', 'technician', 'shopReview', 'shopShip', 'shopStock']);

export function AdminOverview({ getAuthHeaders }: { getAuthHeaders: () => Promise<Record<string, string>> }) {
  const [counts, setCounts] = useState<Record<string, QueueCount | null>>({});
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/admin/overview', { headers: await getAuthHeaders(), signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('Queue counts unavailable');
        const result = await response.json();
        if (!controller.signal.aborted) { setCounts(result.counts); setFailed(false); }
      } catch {
        if (!controller.signal.aborted) { setCounts({}); setFailed(true); }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [getAuthHeaders, version]);

  const unavailable = !loading && (failed || queues.some(([id]) => counts[id] == null));
  const allUnavailable = failed || queues.every(([id]) => counts[id] == null);
  return <section aria-busy={loading}>
    <AdminSiteTraffic getAuthHeaders={getAuthHeaders} />
    <div className="admin-overview-toolbar">
      <button type="button" className="admin-quiet" disabled={loading} onClick={() => { setLoading(true); setFailed(false); setVersion(value => value + 1); }}>Refresh queue counts</button>
      {loading && <p role="status">Loading queue counts...</p>}
      {unavailable && <p role="alert">{allUnavailable ? 'Queue counts are unavailable. Refresh to retry.' : 'Some queue counts are unavailable. Refresh to retry.'}</p>}
    </div>
    <nav className="admin-overview-grid" aria-label="Operations queues">
      {queues.map(([id, label, to, description]) => {
        const count = counts[id];
        const attention = !loading && attentionQueues.has(id) && (typeof count === 'number' ? count : count?.live ?? 0) > 0;
        return <Link key={id} to={to} className="admin-overview-card">
          <strong>{label}</strong><span>{description}</span>
          <strong className="admin-overview-count">{formatOverviewCount(count, loading)}</strong>
          {attention && <span className="admin-overview-attention">Needs attention</span>}
        </Link>;
      })}
    </nav>
  </section>;
}
