import { adminBookingStatusUpdate } from '../../../lib/adminBookingStatus';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Phone, WhatsappLogo, X, Receipt, NotePencil, ArrowCounterClockwise, CheckCircle, ClockCounterClockwise } from '../../../lib/icons';
import { connectionTransitions, refundableConnectionPayments, moneyUnits, paymentProviders, paymentStatusSchema, bookingStatusSchema, TN_DISTRICTS, type NewConnectionOrder } from '../../../lib/newConnectionOrders';
import { useAccessibleModal } from '../../../lib/useAccessibleModal';
import { LegacyBankPaymentConfirmation } from '../NewConnectionPaymentReview';
import './catalog.css';
import './new-connections.css';

type Headers = () => Promise<Record<string, string>>;
const money = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(n);
const label = (s: string) => { const text = s.replaceAll('_', ' '); return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase(); };
export function NewConnectionsTab({ getAuthHeaders }: { getAuthHeaders: Headers }) {
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]); const [brandsUnavailable, setBrandsUnavailable] = useState(false);
  const location = useLocation();
  const [filters, setFilters] = useState<Record<string, string>>(() => {
    const query = new URLSearchParams(location.search);
    return Object.fromEntries(['awaiting', 'status', 'stage'].flatMap(key => {
      const value = query.get(key);
      return value ? [[key, value]] : [];
    }));
  });
  const [applied, setApplied] = useState(filters); const [orders, setOrders] = useState<NewConnectionOrder[]>([]); const [cursor, setCursor] = useState(''); const [next, setNext] = useState<string | null>(null); const [cursors, setCursors] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [counters, setCounters] = useState<Record<string, number> | null>(null); const [counterError, setCounterError] = useState(false);
  const request = useCallback(async (path: string, body?: unknown) => { const response = await fetch('/api/admin/new-connection/orders' + path, { method: body === undefined ? 'GET' : 'POST', headers: { ...await getAuthHeaders(), 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); const data = await response.json(); if (!response.ok) throw new Error(data.code || 'Request unavailable'); return data; }, [getAuthHeaders]);
  const query = (includeCursor = true) => new URLSearchParams({ ...Object.fromEntries(Object.entries(applied).filter(([, v]) => v)), ...(includeCursor && cursor ? { cursor } : {}) }).toString();
  const generation = useRef(0);
  const tableRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (tableRef.current) tableRef.current.scrollLeft = 0; }, [applied, cursor]);
  async function load() { const run = ++generation.current; setBusy(true); setError(''); try { const data = await request('?' + query()); if (run === generation.current) { setOrders(data.orders); setNext(data.nextCursor); } } catch { if (run === generation.current) { setOrders([]); setError('Bookings could not be loaded. Please retry.'); } } finally { if (run === generation.current) setBusy(false); } }
  async function loadCounters() { try { setCounters((await request('/counters')).counters); setCounterError(false); } catch { setCounterError(true); } }
  useEffect(() => { void load(); }, [applied, cursor]);
  useEffect(() => { void loadCounters(); void request('/options').then(data => { setBrands(data.brands); setBrandsUnavailable(Boolean(data.limited)); }).catch(() => setBrandsUnavailable(true)); }, []);
  const update = (key: string, value: string) => setFilters(f => ({ ...f, [key]: value }));
  const apply = (value: Record<string, string>) => { setFilters(value); setApplied(value); setCursor(''); setCursors([]); };
  async function download() { setBusy(true); try { const response = await fetch('/api/admin/new-connection/orders/export?' + query(false), { headers: await getAuthHeaders() }); if (!response.ok) throw new Error(); const url = URL.createObjectURL(await response.blob()); const a = document.createElement('a'); a.href = url; a.download = 'new-connections.csv'; a.click(); URL.revokeObjectURL(url); } catch { setError('Export failed. Narrow the filters if there are over 5,000 bookings.'); } finally { setBusy(false); } }
  return <section className="catalog-tab connection-admin" aria-label="New connection bookings"><div className="nc-heading"><p>Contact, schedule and track collections.</p><div className="nc-toolbar"><button disabled={busy} onClick={() => { void load(); void loadCounters(); }}>Refresh</button><button disabled={busy} onClick={download}>Export CSV</button></div></div>
    {counters && <div className="connection-counters">{Object.entries({ 'New today': counters.newToday, 'Awaiting contact': counters.awaitingContact, 'Awaiting scheduling': counters.awaitingScheduling, 'Payment review': counters.awaitingConfirmation, 'Installed this month': counters.installedThisMonth, 'Collected this month': money(counters.collectedThisMonth) }).map(([name, value]) => <div key={name}><small>{name}</small><strong>{value}</strong>{name === 'Collected this month' && <small>Net, excludes test</small>}</div>)}</div>}{counterError && <p role="status">Counters unavailable. <button onClick={loadCounters}>Retry counters</button></p>}
    <div className="nc-toolbar connection-views" role="group" aria-label="Booking view"><button aria-pressed={!applied.awaiting && !applied.stage} onClick={() => apply({})}>All bookings</button><button aria-pressed={applied.stage === 'scheduling'} onClick={() => apply({ stage: 'scheduling' })}>Awaiting scheduling</button><button aria-pressed={!!applied.awaiting} onClick={() => apply({ awaiting: 'true' })}>Payment review</button></div>
    <form className="connection-filters" onSubmit={e => { e.preventDefault(); apply(filters); }}>
      <div className="connection-filter-main">
        <label className="connection-search">Search bookings<input placeholder="Name, phone or booking ID" value={filters.search || ''} onChange={e => update('search', e.target.value)} /></label>
        <label>Booking status<select value={filters.status || ''} onChange={e => update('status', e.target.value)}><option value="">All statuses</option>{bookingStatusSchema.options.map(v => <option key={v} value={v}>{label(v)}</option>)}</select></label>
        <label>Payment status<select value={filters.paymentStatus || ''} onChange={e => update('paymentStatus', e.target.value)}><option value="">All payments</option>{paymentStatusSchema.options.map(v => <option key={v} value={v}>{label(v)}</option>)}</select></label>
        <button className="nc-primary" disabled={busy}>Apply filters</button>
        <button type="button" disabled={busy} onClick={() => apply({})}>Clear</button>
      </div>
      <details className="connection-more-filters">
        <summary>More filters{Object.entries(filters).filter(([key, value]) => ['provider', 'district', 'brandId', 'from', 'to', 'cancellation'].includes(key) && value).length > 0 && <span className="nc-count">{Object.entries(filters).filter(([key, value]) => ['provider', 'district', 'brandId', 'from', 'to', 'cancellation'].includes(key) && value).length} selected</span>}</summary>
        <div className="connection-filter-extra">
          {[['provider', 'Provider', paymentProviders], ['district', 'District', TN_DISTRICTS]].map(([key, title, options]) => <label key={key as string}>{title}<select value={filters[key as string] || ''} onChange={e => update(key as string, e.target.value)}><option value="">All</option>{(options as readonly string[]).map(v => <option key={v} value={v}>{label(v)}</option>)}</select></label>)}
          <label>Brand<select value={filters.brandId || ''} onChange={e => update('brandId', e.target.value)}><option value="">All brands</option>{brands.map(b => <option value={b.id} key={b.id}>{b.name}</option>)}</select></label>
          {brandsUnavailable && <label>Other brand ID<input value={filters.brandId || ''} onChange={e => update('brandId', e.target.value)} /></label>}
          <label>From date<input type="date" value={filters.from || ''} onChange={e => update('from', e.target.value)} /></label>
          <label>To date<input type="date" value={filters.to || ''} onChange={e => update('to', e.target.value)} /></label>
          <label className="catalog-checkbox"><input type="checkbox" checked={!!filters.cancellation} onChange={e => update('cancellation', e.target.checked ? 'true' : '')} />Cancellation requested</label>
        </div>
      </details>
    </form>
    {error && <p role="alert">{error}</p>}{busy && <p role="status">Loading bookings…</p>}{!busy && !error && !orders.length && <div className="nc-empty"><h3>{applied.awaiting === 'true' ? 'No booking payments awaiting review' : 'No bookings found'}</h3><p>{applied.awaiting === 'true' ? 'Booking payments that need staff verification will appear here.' : 'New customer bookings will appear here. Try clearing the filters.'}</p></div>}
    {!!orders.length && <div ref={tableRef} className="catalog-table-wrap connection-bookings-results" role="region" aria-label="New connection bookings" tabIndex={0}><table><caption className="sr-only">New connection bookings</caption><thead><tr>{['Booking / date', 'Customer', 'Brand / pack', 'Area', 'Total', 'Paid / balance', 'Payment / booking', 'Provider / flags', ''].map((v, i) => <th key={i} scope="col">{v || 'Details'}</th>)}</tr></thead><tbody>{orders.map(o => <tr key={o.id}><td data-label="Booking / date"><strong>{o.bookingId}</strong><small>{new Date(o.createdAt).toLocaleDateString('en-IN')}</small></td><td data-label="Customer">{o.customer.name}<small><a href={`tel:+91${o.customer.phone}`}>{o.customer.phone}</a></small></td><td data-label="Brand / pack">{o.snapshot.brand}<small>{o.snapshot.pack}</small>{o.snapshot.boxType && <small>{o.snapshot.boxType} box</small>}</td><td data-label="Area">{o.customer.district}<small>{o.customer.pincode}</small></td><td data-label="Total">{money(o.priceBreakdown.total)}</td><td data-label="Paid / balance">{money(o.amountPaid)}<small>Balance {money(o.balance)}</small></td><td data-label="Payment / booking"><span className="connection-table-status" data-paid={o.paymentStatus === 'paid'}>{o.amountPaid > 0 && o.balance > 0 && !o.amountRefunded ? 'Partial payment' : label(o.paymentStatus)}</span><small className="connection-table-booking-status">{label(o.status)}</small></td><td data-label="Provider / flags">{o.provider === 'none' ? '\u2014' : label(o.provider)}<small>{[o.cancellationRequest?.status === 'open' && 'Cancellation requested', o.paymentStatus === 'awaiting_admin_confirmation' && 'Awaiting confirmation', o.notificationFailed && 'Notification failed', o.status === 'installed' && o.balance > 0 && 'Balance due'].filter(Boolean).join(' · ')}</small></td><td data-label="Details"><button onClick={() => setSelected(o.id)} aria-label={`Open ${o.bookingId}`}>Open</button></td></tr>)}</tbody></table></div>}
    <div className="nc-toolbar connection-pagination"><button disabled={busy || !cursors.length} onClick={() => { setCursor(cursors.at(-1)!); setCursors(c => c.slice(0, -1)); }}>Previous</button><span>Page {cursors.length + 1}</span><button disabled={busy || !next} onClick={() => { setCursors(c => [...c, cursor]); setCursor(next!); }}>Next</button></div>
    {selected && <ConnectionDrawer id={selected} request={request} getAuthHeaders={getAuthHeaders} onClose={() => setSelected(null)} onChange={() => { void load(); void loadCounters(); }} />}
  </section>;
}
function ConnectionDrawer({ id, request, getAuthHeaders, onClose, onChange }: { id: string; request: (path: string, body?: unknown) => Promise<any>; getAuthHeaders: Headers; onClose: () => void; onChange: () => void }) {
  const [order, setOrder] = useState<NewConnectionOrder | null>(null); const [privateNotes, setPrivateNotes] = useState<{ at: string; by: string; text: string }[]>([]); const [bankCheck, setBankCheck] = useState<any>(null); const [policy, setPolicy] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [action, setAction] = useState('status'); const [statusDraft, setStatusDraft] = useState(''); const [cancellationDraft, setCancellationDraft] = useState(''); const [methodDraft, setMethodDraft] = useState(''); const [refundSourceId, setRefundSourceId] = useState(''); const keys = useRef(new Map<string, string>());
  const dirty = useRef(false);
  function mayDiscard() { return !dirty.current || window.confirm('Discard unsaved booking changes?'); }
  function closeDrawer() { if (!busy && mayDiscard()) onClose(); }
  const { modalRef } = useAccessibleModal({ isOpen: true, onClose: closeDrawer });
  async function load() { const data = await request('/' + id); setOrder(data.order); setPrivateNotes(data.privateNotes); setBankCheck(data.bankCheck); }
  useEffect(() => { void load().catch(() => setError('Booking details could not be loaded.')); void fetch('/api/new-connection/config').then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(d => setPolicy(d.settings.refundPolicy || 'No refund policy configured.')).catch(() => setPolicy('Refund policy unavailable. Review Catalog → Settings before refunding.')); }, [id]);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!order || busy) return; const form = event.currentTarget; const f = Object.fromEntries(new FormData(form)) as Record<string, string>; let body: Record<string, unknown>; let path = action;
    if (action === 'status') {
      const update = adminBookingStatusUpdate(order, f, proposedStatus || order.status);
      if (!update) { setError('Choose a new status or add a note before saving.'); return; }
      body = update;
    }
    else if (action === 'collections') body = { amount: Number(f.amount), method: f.method, reference: f.reference, note: f.note, privateNote: f.privateNote };
    else {
      if (!refundSource || refundSource.payment.id !== f.paymentEntryId || !Number.isFinite(Number(f.amount)) || Number(f.amount) <= 0 || moneyUnits(Number(f.amount)) > refundSource.refundablePaise) { setError('Choose an eligible payment and enter an amount within its refundable balance.'); return; }
      body = { amount: Number(f.amount), paymentEntryId: f.paymentEntryId, method: f.method, reference: f.reference, reason: f.reason, note: f.note };
      const confirmation = f.method === 'razorpay'
        ? `Initiate a Razorpay refund of ${money(Number(f.amount))}${order.testMode ? ' (test)' : ''}?`
        : `Confirm ${money(Number(f.amount))} was already returned to the customer outside this website?`;
      if (!window.confirm(confirmation)) return;
    }
    if (action === 'status' && body.status === 'cancelled' && (order.status !== 'cancelled' || body.cancellationResponse === 'accepted') && body.cancellationResponse !== 'declined' && String(body.reason || '').trim().length < 5) {
      setError('Enter a private cancellation reason of at least 5 characters. This reason is not shown to the customer.');
      const reasonField = form.querySelector<HTMLTextAreaElement>('textarea[name="reason"]');
      reasonField?.closest('details')?.setAttribute('open', ''); reasonField?.focus(); return;
    }
    const signature = JSON.stringify({ id, path, body }); if (!keys.current.has(signature)) keys.current.set(signature, crypto.randomUUID()); body.idempotencyKey = keys.current.get(signature);
    setBusy(true);
    setError('');
    try {
      await request('/' + id + '/' + path, body);
      keys.current.delete(signature);
      dirty.current = false;
      form.reset();
      await load();
      setStatusDraft('');
      setCancellationDraft('');
      if (action !== 'status') setAction('status');
      onChange();
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (action === 'refunds' && ['REFUND_VERIFICATION_PENDING', 'REFUND_ALREADY_IN_PROGRESS'].includes(code)) {
        await load().catch(() => {});
        setError('Refund verification is pending. Use Check existing refund to retry the same refund request.');
      } else {
        const messages: Record<string, string> = {
          VERIFY_GATEWAY_FIRST: 'Online payment is still pending. Check online payment before recording cash or another offline payment.',
          PROVIDER_CUSTOMER_ID_REQUIRED: 'Enter the provider customer ID to mark this booking as booked.',
          PROVIDER_BOOKING_ID_REQUIRED: 'Enter the provider booking ID to mark this booking as booked.',
          PRIVATE_REASON_REQUIRED: 'Enter a private cancellation reason of at least 5 characters. This reason is only visible to staff.',
          REFUND_EXCEEDS_PAID: 'The payment no longer has enough refundable balance. Refresh the booking before retrying.',
        };
        setError(messages[code] || `Could not save: ${code ? label(code) : 'please retry'}.`);
      }
    } finally {
      setBusy(false);
    }
  }
  const gatewayPending = Boolean(order && order.amountDueNow > 0 && ['razorpay', 'youpi'].includes(order.provider) && !order.providerPaymentId);
  const proposedStatus = statusDraft || order?.status || '';
  const refundSources = order ? refundableConnectionPayments(order) : [];
  const refundSource = refundSources.find(source => source.payment.id === refundSourceId) || refundSources[0];
  const gatewayRefund = action === 'refunds' && refundSource?.payment.method === 'razorpay';
  const selectedMethod = gatewayRefund ? 'razorpay' : methodDraft || 'cash';
  const cancellationReasonRequired = cancellationDraft === 'accepted' || (cancellationDraft !== 'declined' && proposedStatus === 'cancelled' && order?.status !== 'cancelled');
  return <div className="connection-drawer-backdrop"><div ref={modalRef} role="dialog" aria-modal="true" aria-labelledby="connection-drawer-title" className="connection-drawer"><div className="nc-heading connection-drawer-heading"><h2 id="connection-drawer-title">{order?.bookingId || 'Booking details'}</h2><button onClick={closeDrawer} disabled={busy} aria-label="Close booking details"><X size={18} aria-hidden="true" /></button></div>{error && <p role="alert">{error}</p>}{!order ? <p role="status">Loading details…</p> : <>
    <section className="connection-customer">
      <div className="connection-customer-heading"><h3>{order.customer.name}</h3><span className="nc-status">{label(order.status)}</span><span className="nc-status">{label(order.paymentStatus)}</span></div>
      <p>{order.customer.address}, {order.customer.district} {order.customer.pincode}</p>
      {(order.customer.landmark || order.customer.email) && <p>{[order.customer.landmark, order.customer.email].filter(Boolean).join(' \u00b7 ')}</p>}
      <div className="nc-toolbar connection-contact-actions">
        <a href={`tel:+91${order.customer.phone}`}><Phone size={16} aria-hidden="true" />{order.customer.phone}</a>
        {order.customer.altPhone && <a href={`tel:+91${order.customer.altPhone}`}><Phone size={16} aria-hidden="true" />Alternate phone</a>}
        <a className="connection-whatsapp" target="_blank" rel="noopener noreferrer" href={`https://wa.me/91${order.customer.phone}?text=${encodeURIComponent(`Hello ${order.customer.name}, regarding your DTH Tamizhan booking ${order.bookingId}. Confirmed slot: ${order.schedule ? `${order.schedule.date}, ${order.schedule.slot}` : 'not yet confirmed'}.`)}`}><WhatsappLogo size={18} aria-hidden="true" />WhatsApp</a>
      </div>
      {order.customer.notes && <p className="connection-customer-note">Customer note: {order.customer.notes}</p>}
    </section>
    <section className="connection-payment-summary">
      <h3>{order.snapshot.brand} <span className="connection-admin-pack-name">{order.snapshot.pack}</span></h3>
      <div className="connection-money-grid">{[['Total', order.priceBreakdown.total], ['Paid', order.amountPaid], ['Balance due', order.balance]].map(([name, amount]) => <div key={name}><small>{name}</small><strong>{money(Number(amount))}</strong></div>)}</div>
      {order.amountRefunded > 0 && <p>Refunded: {money(order.amountRefunded)}</p>}
      {order.status === 'installed' && order.balance > 0 && <p role="status">Balance due after installation</p>}
      <details className="connection-detail"><summary><Receipt size={16} aria-hidden="true" />Price & payment details</summary><div className="connection-detail-content">
        <p>{order.snapshot.boxType && `${order.snapshot.boxType} box / `}{order.snapshot.offer} &middot; {order.connectionCount} connection(s)</p>
        <p>Per connection: hardware {money(order.priceBreakdown.hardware)} + installation {money(order.priceBreakdown.installation)} + pack {money(order.priceBreakdown.pack)}</p>
        {Boolean(order.priceBreakdown.discount) && <p>Instant booking discount: {money(order.priceBreakdown.discount ?? 0)}</p>}
        {Boolean(order.walletApplied) && <p>Wallet rewards applied: {money(order.walletApplied ?? 0)}</p>}
        <p>Provider: {order.provider === 'none' ? 'No payment provider' : label(order.provider)}</p>
        {order.providerOrderId && <small>Order reference: {order.providerOrderId}</small>}{order.providerPaymentId && <small>Payment reference: {order.providerPaymentId}</small>}
        <h4>Payment ledger</h4>{!order.ledger.length && <p>No collections recorded.</p>}
        <ul>{order.ledger.map(e => <li key={e.id}>{label(e.type)} {money(e.amount)} &middot; {label(e.method)} &middot; {e.reference || 'No reference'}<small>{new Date(e.recordedAt).toLocaleString('en-IN')} &middot; {e.recordedBy}</small>{e.note && <p>{e.note}</p>}</li>)}</ul>
      </div></details>
      {order.pendingRefunds.filter(r => r.status !== 'completed').map(r => <div key={r.id}>
        <p role="status">Refund {label(r.status)} · {money(r.amount)} · {r.providerRefundId || 'Awaiting gateway confirmation'}</p>
        {r.status === 'initiated' && <button type="button" className="admin-quiet" disabled={busy} onClick={async () => {
          setBusy(true); setError('');
          try { await request('/' + id + '/check-refund', { operationId: r.id }); await load(); onChange(); }
          catch { setError('The existing refund could not be confirmed yet. Try checking it again shortly.'); }
          finally { setBusy(false); }
        }}>Check existing refund</button>}
      </div>)}
    </section>
    {(order.providerCustomerId || order.providerBookingId) && <section className="connection-provider-booking"><h3>Provider booking details</h3><dl><div><dt>Provider customer ID</dt><dd>{order.providerCustomerId || 'Not added'}</dd></div><div><dt>Provider booking ID</dt><dd>{order.providerBookingId || 'Not added'}</dd></div></dl></section>}
    <LegacyBankPaymentConfirmation key={order.id} order={order} getAuthHeaders={getAuthHeaders} onConfirmed={() => { void load(); onChange(); }} />
    <nav className="nc-toolbar" aria-label="Booking actions">{[['status', 'Update status'], ['collections', 'Collect payment'], ['refunds', 'Refund']].map(([id, name]) => <button key={id} disabled={busy || (id === 'collections' && order.balance <= 0) || (id === 'refunds' && !refundSource)} title={id === 'collections' && order.balance <= 0 ? 'No balance due' : id === 'refunds' && !refundSource ? 'No eligible refundable payment' : undefined} aria-pressed={action === id} onClick={() => { if (id === action || !mayDiscard()) return; dirty.current = false; setAction(id); setStatusDraft(''); setCancellationDraft(''); setMethodDraft(''); setRefundSourceId(''); }}>{id === 'status' ? <CheckCircle size={16} aria-hidden="true" /> : id === 'collections' ? <Receipt size={16} aria-hidden="true" /> : <ArrowCounterClockwise size={16} aria-hidden="true" />}{name}</button>)}</nav>
    {!refundSource && <p className="text-sm text-muted">No eligible payment is available to refund.</p>}
    {action === 'collections' && gatewayPending && <div className="connection-gateway-check" role="status"><strong>Online payment is not confirmed</strong><p>This booking has an online payment pending. Check it before recording money collected offline to avoid counting the same payment twice.</p>{order.providerOrderId && <p>Online order reference: <strong className="connection-gateway-reference">{order.providerOrderId}</strong></p>}{order.provider === 'razorpay' && <a href="https://dashboard.razorpay.com/" target="_blank" rel="noopener noreferrer">Open Razorpay dashboard</a>}<button type="button" disabled={busy} onClick={async () => { setBusy(true); setError(''); try { const result = await request('/' + id + '/check-payment', {}); await load(); onChange(); if (result.verificationPending) setError('Online payment could not be verified. Try again shortly.'); else if (!result.order.providerPaymentId) setError('No completed online payment was found. Review this checkout in your payment provider dashboard. If the customer paid online, confirm that payment first; do not record it again as cash.'); } catch { setError('Online payment could not be checked. Please retry.'); } finally { setBusy(false); } }}>Check online payment</button></div>}
    <form className="connection-action-form" key={action} onChange={() => { dirty.current = true; }} onSubmit={submit}><fieldset disabled={busy || (action === 'collections' && gatewayPending) || (action === 'refunds' && !refundSource)}><legend>{action === 'status' ? 'Status and schedule' : action === 'collections' ? 'Money already collected' : 'Refund'}</legend><div className="catalog-fields">
      {action === 'status' ? <><label>Booking status<select name="status" required value={proposedStatus} onChange={e => setStatusDraft(e.target.value)}>{[...new Set([order.status, ...connectionTransitions[order.status]])].map(s => <option key={s} value={s}>{s === order.status ? 'Keep status / add note' : label(s)}</option>)}</select></label>{order.cancellationRequest?.status === 'open' && <><p>Cancellation requested: {order.cancellationRequest.customerReason}</p><label>Respond to cancellation<select name="cancellationResponse" onChange={e => setCancellationDraft(e.target.value)}><option value="">No response</option><option value="accepted">Accept and cancel booking</option><option value="declined">Decline request</option></select></label></>}{proposedStatus === 'scheduled' && order.status !== 'scheduled' && !cancellationDraft && <><label>Installation date<input type="date" name="date" defaultValue={order.schedule?.date} /></label><label>Time slot<select name="slot" defaultValue={order.schedule?.slot || 'Morning'}>{['Morning', 'Afternoon', 'Evening', 'Any'].map(s => <option key={s}>{s}</option>)}</select></label></>}
        {proposedStatus === 'booked' && !cancellationDraft && <><p className="connection-provider-booking-hint">Enter the DTH provider's reference numbers to mark this booking as booked. The customer will see these in My Bookings.</p><label>Provider customer ID *<input name="providerCustomerId" required maxLength={128} defaultValue={order.providerCustomerId || ''} /></label><label>Provider booking ID *<input name="providerBookingId" required maxLength={128} defaultValue={order.providerBookingId || ''} /></label></>}
        <label>Customer update<textarea name="visibleNote" rows={2} placeholder="Optional message for the customer" maxLength={500} /></label>
        <details className="connection-detail connection-form-notes" open={cancellationReasonRequired || order.cancellationRequest?.status === 'open' || undefined}><summary><NotePencil size={16} aria-hidden="true" />Internal notes & cancellation</summary><div className="connection-detail-content catalog-fields"><label>Internal note<textarea name="privateNote" rows={2} maxLength={500} /></label><label>Private cancellation reason{cancellationReasonRequired ? ' (required)' : ''}<textarea name="reason" rows={2} required={cancellationReasonRequired} minLength={cancellationReasonRequired ? 5 : undefined} placeholder="At least 5 characters when cancelling" maxLength={500} /><small>Internal only. Not shown to the customer.</small></label></div></details></> : <>
        {action === 'refunds' && <><div className="connection-refund-guidance"><p><strong>Refund policy:</strong> {policy}</p><p>{gatewayRefund ? 'This refund uses the original Razorpay payment.' : 'Record a manual refund only after returning the money to the customer.'}</p></div>
          <label>Original payment<select required name="paymentEntryId" value={refundSource?.payment.id || ''} onChange={event => { setRefundSourceId(event.target.value); setMethodDraft(''); }}>
            {refundSources.map(({ payment, refundablePaise }) => <option key={payment.id} value={payment.id}>{money(refundablePaise / 100)} refundable · {label(payment.method)} · {payment.reference || payment.id.slice(0, 8)}</option>)}
          </select></label></>}
        <label>Amount (INR) *<input required name="amount" type="number" min="0.01" step="0.01" max={action === 'collections' ? order.balance : (refundSource?.refundablePaise ?? 0) / 100} /></label><label>Method<select name="method" value={selectedMethod} onChange={e => setMethodDraft(e.target.value)}>{(gatewayRefund ? ['razorpay'] : ['cash', 'upi', 'bank_transfer', 'other']).map(m => <option key={m} value={m}>{label(m)}</option>)}</select></label><label>{action === 'refunds' ? selectedMethod === 'razorpay' ? 'Reference (optional)' : 'Refund reference *' : ['upi', 'bank_transfer'].includes(selectedMethod) ? 'Payment reference *' : 'Reference (optional)'}<input required={action === 'refunds' ? selectedMethod !== 'razorpay' : ['upi', 'bank_transfer'].includes(selectedMethod)} name="reference" maxLength={128} /></label><label>Customer note (optional)<textarea name="note" rows={2} maxLength={500} /></label>{action === 'refunds' ? <label>Private refund reason *<textarea required name="reason" rows={2} placeholder="At least 5 characters" minLength={5} maxLength={500} /><small>Only staff can see this reason.</small></label> : <label>Internal only<textarea name="privateNote" maxLength={500} /></label>}
      </>}
    </div><button className="nc-primary" type="submit">{busy ? 'Saving…' : action === 'refunds' ? 'Confirm refund' : 'Save'}</button></fieldset></form>
    <details className="connection-detail"><summary><ClockCounterClockwise size={16} aria-hidden="true" />Customer history <span className="nc-count">{order.statusHistory.length}</span></summary><div className="connection-detail-content"><ol>{order.statusHistory.map((h, i) => <li key={i}><strong>{label(h.status)}</strong><small>{new Date(h.at).toLocaleString('en-IN')}</small>{h.note && <p>{h.note}</p>}<details className="connection-history-author"><summary>Updated by</summary><small>{h.by}</small></details></li>)}</ol></div></details>
    <details className="connection-detail"><summary><NotePencil size={16} aria-hidden="true" />Internal notes <span className="nc-count">{privateNotes.length}</span></summary><div className="connection-detail-content">{bankCheck?.note && <p>Bank check: {bankCheck.note} &middot; {bankCheck.by} &middot; {bankCheck.at}</p>}{!privateNotes.length && <p>No internal notes.</p>}<ul>{privateNotes.map((n, i) => <li key={i}>{n.text}<small>{n.by} &middot; {new Date(n.at).toLocaleString('en-IN')}</small></li>)}</ul></div></details>
    {order.notificationFailed && <div><p>Notification failed: {order.failedNotificationEvents.map(label).join(', ')}</p>{order.notificationFailureReasons?.map(reason => <p key={reason} className="text-xs">Email error: {reason.replaceAll('_', ' ').toLowerCase()}</p>)}<button disabled={busy} onClick={async () => { setBusy(true); try { await request('/' + id + '/retry-notification', {}); await load(); onChange(); } catch { setError('Notification retry could not be queued.'); } finally { setBusy(false); } }}>Retry notification</button></div>}
  </>}</div></div>;
}
