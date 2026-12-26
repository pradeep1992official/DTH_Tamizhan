import { MatchingTechnicians } from './MatchingTechnicians';
import { useEffect, useRef, useState } from 'react';
import { ArrowClockwise, Plus, MapPin, Clock, UserCircle, Phone, Wrench, CheckCircle, XCircle } from '../../lib/icons';
import type { ServiceRequestRecord } from '../../lib/serviceRequestRecords';
import { helpProblems } from '../../lib/help';
import type { ServiceBrand } from '../../lib/serviceBrands';
import '../technician.css';

export function ServiceRequestRecordsPanel({ getAuthHeaders, brands, onOpenTicket, initialOperatorOnly = false }: { getAuthHeaders: () => Promise<Record<string, string>>; brands: ServiceBrand[]; onOpenTicket?: (id: string) => void; initialOperatorOnly?: boolean }) {
  const [operatorOnly, setOperatorOnly] = useState(initialOperatorOnly);
  const [operatorAlerts, setOperatorAlerts] = useState<{ id: string; ticketNo: string }[]>([]);
  const [records, setRecords] = useState<ServiceRequestRecord[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [customerType, setCustomerType] = useState<'walk_in' | 'registered'>('walk_in');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const requestKey = useRef(crypto.randomUUID());
  const locked = useRef(false);
  const visibleRecords = useRef(records); visibleRecords.current = records;
  const latestApi = useRef(api); latestApi.current = api;
  const [statusError, setStatusError] = useState(false);
  async function api(path: string, body?: unknown, signal?: AbortSignal) {
    const response = await fetch(`/api/admin/tickets/service-records${path}`, { method: body ? 'POST' : 'GET', headers: { ...await getAuthHeaders(), 'Content-Type': 'application/json' }, cache: 'no-store', signal, body: body ? JSON.stringify(body) : undefined });
    const data = await response.json(); if (!response.ok || !data.success) throw new Error(data.error || 'Service request could not be loaded.'); return data;
  }
  async function load(more = false) {
    setBusy(true); setError('');
    try { const data = await api(`?${operatorOnly ? 'queue=operator&' : ''}${more && cursor ? `cursor=${encodeURIComponent(cursor)}` : ''}`); setRecords(previous => more ? [...previous, ...data.records] : data.records); setCursor(data.nextCursor); }
    catch (error) { setError(error instanceof Error ? error.message : 'Please retry.'); } finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, [operatorOnly]);
  useEffect(() => {
    const controller = new AbortController(); let refreshing = false;
    async function refreshStatuses() {
      if (refreshing || document.visibilityState === 'hidden') return;
      refreshing = true;
      try {
        const alertData = await latestApi.current('/alerts', undefined, controller.signal);
        if (!controller.signal.aborted) setOperatorAlerts(alertData.alerts);
        const ids = visibleRecords.current.map(record => record.id); const updates: any[] = [];
        for (let index = 0; index < ids.length; index += 100) {
          const data = await latestApi.current('/statuses', { ids: ids.slice(index, index + 100) }, controller.signal); updates.push(...data.records);
        }
        if (controller.signal.aborted) return;
        const byId = new Map(updates.map(update => [update.id, update]));
        setRecords(previous => previous.map(record => { const update = byId.get(record.id); return update ? { ...record, status: update.status, acceptedBy: update.acceptedBy ?? undefined, acceptedAt: update.acceptedAt ?? undefined, dispatchReady: update.dispatchReady, queuedAt: update.queuedAt ?? undefined, acceptBy: update.acceptBy ?? undefined, operatorAlertAt: update.operatorAlertAt ?? undefined, operatorRegisteredAt: update.operatorRegisteredAt ?? undefined, companyRefNo: update.companyRefNo ?? undefined, lastCancellation: update.lastCancellation ?? undefined, cancellationHistory: update.cancellationHistory ?? [], cancellationCount: update.cancellationCount ?? 0, operatorAlertReason: update.operatorAlertReason ?? undefined, completedAt: update.completedAt ?? undefined, cancelledAt: update.cancelledAt ?? undefined, outcomeNote: update.outcomeNote ?? undefined, updatedBy: update.updatedBy ?? undefined, acceptedTechnician: update.acceptedTechnician ?? undefined } : record; }));
        setStatusError(false);
      } catch { if (!controller.signal.aborted) setStatusError(true); }
      finally { refreshing = false; }
    }
    void refreshStatuses();
    const timer = setInterval(() => void refreshStatuses(), 10000);
    const onFocus = () => void refreshStatuses();
    window.addEventListener('focus', onFocus); document.addEventListener('visibilitychange', onFocus);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onFocus); };
  }, []);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(''), 5000); return () => clearTimeout(timer); }, [notice]);
  return <section className="technician-admin">
    <header className="rewards-toolbar"><div><h3>Technician jobs</h3><p>Requests awaiting review before technician assignment.</p></div><div className="technician-actions"><button type="button" className="technician-primary" disabled={busy} onClick={() => setShowForm(value => !value)}><Plus size={17} aria-hidden="true" />Raise request</button><button type="button" disabled={busy} aria-label="Refresh technician jobs" title="Refresh" onClick={() => void load()}><ArrowClockwise size={18} aria-hidden="true" /></button></div></header>
    {!!operatorAlerts.length && <div className="technician-postal-warning" role="alert"><Clock size={19} aria-hidden="true" /><div><strong>{operatorAlerts.length === 25 ? '25+' : operatorAlerts.length} request(s) need operator registration</strong><p>These requests timed out or were cancelled by two technicians. Please register the complaints manually.</p><button className="technician-text-button" type="button" onClick={() => setOperatorOnly(true)}>View operator queue</button></div></div>}
    {operatorOnly && <button className="technician-text-button" onClick={() => setOperatorOnly(false)}>Show all jobs</button>}
    {statusError && <p role="status" className="technician-postal-warning">Status updates are temporarily unavailable. Use Refresh to check the latest status.</p>}
    {error && <p role="alert" className="technician-postal-warning">{error}</p>}{notice && <p role="status" className="technician-notice">{notice}</p>}
    {showForm && <form className="technician-card" onChange={() => { requestKey.current = crypto.randomUUID(); }} onSubmit={async event => {
      event.preventDefault(); if (locked.current) return; locked.current = true; setBusy(true); setError('');
      const form = event.currentTarget; const values = new FormData(form); const text = (key: string) => String(values.get(key) ?? '').trim();
      try {
        const data = await api('', { customerType, customer: text('customer'), name: text('name'), waiveFee: customerType === 'walk_in' || values.get('waiveFee') === 'on', request: { requestKey: requestKey.current, phone: text('phone'), brand: text('brand'), subscriberId: text('subscriberId'), fullAddress: text('fullAddress'), pinCode: text('pinCode'), problem: text('problem'), description: text('description'), language: 'en' } });
        form.reset(); requestKey.current = crypto.randomUUID(); setShowForm(false); setNotice(`${data.ticket.ticketNo}: service request saved as Requested.`); await load();
      } catch (error) { setError(error instanceof Error ? error.message : 'Request could not be saved.'); } finally { locked.current = false; setBusy(false); }
    }}><h3>Raise a request for a customer</h3><fieldset disabled={busy} className="technician-fields">
      <label className="technician-wide">Customer type<select value={customerType} onChange={event => setCustomerType(event.target.value as 'walk_in' | 'registered')}><option value="walk_in">New / walk-in customer</option><option value="registered">Existing account</option></select><small>{customerType === 'walk_in' ? 'No signup or email needed. Track this request here in admin.' : 'Link this request to the customer’s existing DTH Tamizhan account.'}</small></label>
      {customerType === 'walk_in' ? <p className="technician-wide text-sm"><CheckCircle size={16} className="inline" aria-hidden="true" /> Admin service fee waived. Send directly to eligible technicians.</p> : <><label className="technician-wide"><span><input type="checkbox" name="waiveFee" defaultChecked /> Waive INR 50 service fee (admin request)</span><small>Send directly to eligible technicians without collecting a payment.</small></label><label>Registered email or UID<input name="customer" required maxLength={254} /></label></>}
      <label>Customer name<input name="name" required maxLength={100} autoComplete="name" /></label>
      <label>Mobile number<input name="phone" required type="tel" inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10} /></label><label>PIN code<input name="pinCode" required inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} /></label>
      <label>Brand<select name="brand" required><option value="">Choose brand</option>{brands.filter(brand => brand.enabled).map(brand => <option key={brand.id} value={brand.id}>{brand.displayName}</option>)}</select></label><label>Subscriber ID<input name="subscriberId" required inputMode="numeric" pattern="[0-9]{1,25}" maxLength={25} /></label>
      <label className="technician-wide">Full address<textarea name="fullAddress" required minLength={15} maxLength={500} rows={2} /></label><label>Issue<select name="problem" required>{Object.entries(helpProblems).filter(([, problem]) => problem.route === 'dth_service').map(([key, problem]) => <option key={key} value={key}>{problem.en}</option>)}</select></label><label>Issue details<textarea name="description" maxLength={1000} rows={2} /></label>
      <div className="technician-actions technician-wide"><button className="technician-primary" type="submit">{busy ? 'Saving…' : 'Save request'}</button><button type="button" onClick={() => setShowForm(false)}>Cancel</button></div>
    </fieldset></form>}
    <div className="technician-card">{busy && <p role="status">Loading…</p>}{!busy && !records.length && <p>No technician jobs yet. DTH issues submitted through Get Help will appear here.</p>}
      {!!records.length && <div className="service-job-list">{records.map(record => <details className="service-job-card service-job-disclosure" key={`${record.id}:${record.status}`} open={record.status === 'requested' || record.status === 'operator_pending'}>
        <summary className="service-job-header"><div><strong>{record.ticketNo}</strong><time dateTime={record.createdAt}>{new Date(record.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}</time></div><span className={`technician-phone-badge ${['cancelled', 'operator_pending'].includes(record.status) ? 'is-cancelled' : record.status === 'requested' ? 'is-pending' : 'is-verified'}`}>{record.status === 'cancelled' ? <XCircle size={14} aria-hidden="true" /> : record.status === 'requested' ? <Clock size={14} aria-hidden="true" /> : <CheckCircle size={14} aria-hidden="true" />}{record.status === 'operator_pending' ? 'Operator action needed' : record.status === 'operator_registered' ? 'Registered with operator' : record.status.charAt(0).toUpperCase() + record.status.slice(1)}</span>{record.acceptedBy && <span className="service-job-summary-assignee">{record.acceptedTechnician?.name || 'Technician assigned'}</span>}<span className="service-job-disclosure-chevron" aria-hidden="true" /></summary>
        <div className="service-job-details"><div className="service-job-customer"><span className="service-job-icon"><UserCircle size={22} aria-hidden="true" /></span><div><span className="service-job-label">Customer</span><strong>{record.customer.name}</strong><a href={`tel:+91${record.customer.phone}`}><Phone size={13} aria-hidden="true" />{record.customer.phone}</a></div></div><div className="service-job-issue"><span className="service-job-label"><Wrench size={14} aria-hidden="true" />Issue</span><strong>{record.issue.category.replace(/_/g, ' ')}</strong><p>{record.issue.description}</p></div><div className="service-job-location"><span className="service-job-label"><MapPin size={14} aria-hidden="true" />Service PIN</span><strong>{record.pinCode}</strong></div></div>
        {record.lastCancellation && <div className="service-job-requeue-note"><strong>{record.status === 'operator_pending' ? 'Technician cancellations - operator action needed' : 'Technician cancellation history'}</strong>{(record.cancellationHistory || [record.lastCancellation]).map(entry => <p key={entry.technicianUid}>{entry.name}: {entry.reason}</p>)}</div>}
        {record.status === 'requested' && record.dispatchReady && record.acceptBy && <p className="service-job-queue-time">Awaiting technician acceptance until {new Date(record.acceptBy).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}</p>}
        <footer className="service-job-footer"><div className="service-job-meta"><span>{record.type === 'dth_service' ? 'DTH service' : 'Service request'}</span><span>Raised by {record.raisedBy.role === 'admin' ? 'admin' : 'customer'}</span>{record.customer.type === 'walk_in' && <span>Walk-in customer</span>}{record.feeWaiver && <span className="service-job-waiver">Fee waived by admin</span>}</div>{record.status === 'requested' ? record.dispatchReady ? <MatchingTechnicians requestId={record.id} getAuthHeaders={getAuthHeaders} /> : <span className="technician-phone-badge is-pending">Awaiting verified INR 50 payment</span> : record.status === 'operator_pending' ? <div className="service-job-operator-action"><strong>{record.operatorAlertReason || 'No acceptance within 20 minutes'}</strong><p>Register this complaint with {record.brand.replace(/_/g, ' ')}.</p>{record.feeWaiver ? <form onSubmit={async event => { event.preventDefault(); if (busy) return; const companyRefNo = String(new FormData(event.currentTarget).get('companyRefNo') || '').trim(); setBusy(true); setError(''); try { await api(`/${record.id}/operator`, { companyRefNo }); await load(); } catch (error) { setError(error instanceof Error ? error.message : 'Please retry.'); } finally { setBusy(false); } }}><label>Operator complaint number<input name="companyRefNo" required maxLength={120} /></label><button className="technician-primary" disabled={busy}>Save registration</button></form> : onOpenTicket && <button className="technician-primary" type="button" onClick={() => onOpenTicket(record.ticketId)}>Open complaint</button>}</div> : (record.status === 'operator_registered' || (record.companyRefNo && !record.acceptedBy)) ? <div className="service-job-operator-action"><strong>{record.status === 'completed' ? 'Completed through operator' : 'Registered with operator'}</strong><p>Complaint number: {record.companyRefNo}</p></div> : <div className="service-job-assignee"><span className="service-job-assignee-icon"><UserCircle size={25} aria-hidden="true" /></span><div className="service-job-assignee-identity"><span className="service-job-label">Assigned technician</span><strong>{record.acceptedTechnician?.name || record.acceptedBy || 'Technician'}</strong></div>{record.acceptedTechnician?.phone && <a className="service-job-call-technician" href={`tel:+91${record.acceptedTechnician.phone}`} aria-label={`Call technician ${record.acceptedTechnician.name}`}><Phone size={16} aria-hidden="true" /><span>{record.acceptedTechnician.phone}</span></a>}{record.acceptedAt && <time dateTime={record.acceptedAt}><CheckCircle size={13} aria-hidden="true" />Accepted {new Date(record.acceptedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}</time>}{(record.completedAt || record.cancelledAt) && <div className="service-job-outcome"><strong>{record.status === 'completed' ? 'Completed' : 'Cancelled'}</strong><time>{new Date(record.completedAt || record.cancelledAt!).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</time>{record.outcomeNote && <p>{record.outcomeNote}</p>}</div>}</div>}</footer>
      </details>)}</div>}
      {cursor && <button type="button" className="technician-text-button" disabled={busy} onClick={() => void load(true)}>Load more</button>}
    </div>
  </section>;
}
