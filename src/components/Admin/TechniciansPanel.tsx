import { useEffect, useState } from 'react';
import { ArrowClockwise, Wrench, CheckCircle, Clock, IdentificationCard, PauseCircle, ArrowLeft, ShieldCheck, UserCircle, MapPin, Phone, Briefcase, X } from '@phosphor-icons/react';
import { technicianStatuses, type TechnicianApplication } from '../../lib/technicians';
import { TechnicianAssetPreview } from './TechnicianAssetPreview';
import '../technician.css';
import { TechnicianServiceAreas } from '../TechnicianServiceAreas';

export function TechniciansPanel({ getAuthHeaders }: { getAuthHeaders: () => Promise<Record<string, string>> }) {
  const [status, setStatus] = useState('pending'); const [rows, setRows] = useState<any[]>([]); const [next, setNext] = useState<string | null>(null);
  const [selected, setSelected] = useState<TechnicianApplication | null>(null); const [busy, setBusy] = useState(false); const [notice, setNotice] = useState('');
  const [verification, setVerification] = useState({ phone: false, identity: false, profile: false }); const [note, setNote] = useState('');
  useEffect(() => {
    if (!['Technician approved. Their profile is now active.', 'Changes requested. The technician can edit and resubmit.', 'Technician profile paused.'].includes(notice)) return;
    const timer = setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  async function request(path = '', body?: unknown) {
    const response = await fetch(`/api/admin/technicians${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { ...await getAuthHeaders(), 'Content-Type': 'application/json' }, cache: 'no-store', body: body === undefined ? undefined : JSON.stringify(body) });
    const data = await response.json(); if (!response.ok || !data.success) throw new Error(data.error || 'Technician details could not be loaded.'); return data;
  }
  async function load(cursor?: string) {
    setBusy(true); try { const data = await request(`?status=${status}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`); setRows(previous => cursor ? [...previous, ...data.applications] : data.applications); setNext(data.nextCursor); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Please retry.'); } finally { setBusy(false); }
  }
  useEffect(() => { setRows([]); setNext(null); setSelected(null); void load(); }, [status]);
  async function open(uid: string) {
    setBusy(true); setNotice(''); try { const data = await request(`/${encodeURIComponent(uid)}`); setSelected(data.application); setVerification(data.application.verification); setNote(''); } catch (error) { setNotice(error instanceof Error ? error.message : 'Please retry.'); } finally { setBusy(false); }
  }
  async function review(action: 'approve' | 'reject' | 'suspend') {
    if (!selected || busy) return;
    if (action !== 'approve' && note.trim().length < 5) { setNotice('Enter a review note of at least 5 characters.'); return; }
    setBusy(true); setNotice('');
    try { const result = await request(`/${encodeURIComponent(selected.uid)}/review`, { action, revision: selected.revision, verification, note }); setSelected(result.application); await load(); setNotice(action === 'approve' ? 'Technician approved. Their profile is now active.' : action === 'reject' ? 'Changes requested. The technician can edit and resubmit.' : 'Technician profile paused.'); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Review could not be saved.'); } finally { setBusy(false); }
  }
  return <section className="technician-admin">
    <header className="rewards-toolbar"><div><h3 className="rewards-section-title"><Wrench size={21} aria-hidden="true" />Technicians</h3><p>Review applications and service areas. Only the owner can activate profiles.</p></div><button className="rewards-icon-button" title="Refresh technicians" aria-label="Refresh technicians" disabled={busy} onClick={() => selected ? void open(selected.uid) : void load()}><ArrowClockwise size={19} aria-hidden="true" /></button></header>
    {notice && <div className="technician-notice technician-dismissible-notice" role="status"><span>{notice}</span><button type="button" aria-label="Dismiss notification" title="Dismiss" onClick={() => setNotice('')}><X size={18} aria-hidden="true" /></button></div>}
    {selected ? <><button className="technician-back-button" onClick={() => setSelected(null)}><ArrowLeft size={16} aria-hidden="true" />Back to applications</button>
      <details key={`${selected.uid}:${selected.status}`} className="technician-review-disclosure" data-status={selected.status} open={selected.status !== 'approved'}>
        <summary><UserCircle size={23} aria-hidden="true" /><strong>{selected.name}</strong><span className="technician-phone-badge is-verified"><CheckCircle size={15} weight="fill" aria-hidden="true" />Approved</span><span className="technician-review-chevron" aria-hidden="true" /></summary>
        <div className="technician-review-body">
      <section className="technician-card technician-profile-review">
        <header className="technician-review-header"><span className="technician-review-avatar"><UserCircle size={32} aria-hidden="true" /></span><div className="technician-review-name"><span>TECHNICIAN APPLICATION</span><h3>{selected.name}</h3><p><MapPin size={14} aria-hidden="true" />{selected.city}<span className="technician-review-experience"><Briefcase size={14} aria-hidden="true" />{selected.experienceYears} years of experience</span></p><div className="technician-review-phone"><Phone size={15} aria-hidden="true" /><a href={`tel:+91${selected.phone}`} aria-label={`Call ${selected.name}`}>{selected.phone}</a><span className={`technician-phone-badge ${selected.phoneVerified ? 'is-verified' : 'is-pending'}`}>{selected.phoneVerified ? <CheckCircle size={15} weight="fill" aria-hidden="true" /> : <Clock size={15} aria-hidden="true" />}{selected.phoneVerified ? 'Phone verified' : 'Verification needed'}</span></div></div><span className="technician-badge" data-status={selected.status}>{selected.status === 'pending' ? <Clock size={14} aria-hidden="true" /> : selected.status === 'approved' ? <CheckCircle size={14} aria-hidden="true" /> : <PauseCircle size={14} aria-hidden="true" />}{selected.status === 'pending' ? 'Awaiting approval' : selected.status}</span></header>
        <dl className="technician-review-facts"><div><dt><MapPin size={17} aria-hidden="true" />Service areas <span>({selected.pincodes.length})</span></dt><dd><TechnicianServiceAreas pins={selected.pincodes} /></dd></div></dl>
        {selected.skills.length > 0 && <p>{selected.skills.join(', ')}</p>}{selected.bio && <p>{selected.bio}</p>}
        <div className="technician-asset-grid" key={selected.uid}>
          {selected.photoAssetId && <TechnicianAssetPreview key={selected.photoAssetId} id={selected.photoAssetId} label="Profile photo" getAuthHeaders={getAuthHeaders} />}
          {selected.toolkitAssetId && <TechnicianAssetPreview key={selected.toolkitAssetId} id={selected.toolkitAssetId} label="Toolkit photo" getAuthHeaders={getAuthHeaders} />}
        </div>
        {selected.status === 'pending' && (!selected.photoAssetId || !selected.toolkitAssetId) && <p className="technician-notice">Profile photo and toolkit photo are required. Request changes so the applicant can upload them.</p>}
      </section>
      <section className="technician-card"><h3 className="technician-section-heading"><IdentificationCard size={20} aria-hidden="true" />Identity & verification</h3><dl className="technician-status-details"><div><dt>ID type</dt><dd>{selected.idType}</dd></div><div><dt>Name on ID</dt><dd>{selected.idName}</dd></div><div><dt>ID number</dt><dd>{selected.idNumber}</dd></div></dl><div className="technician-asset-grid" key={selected.uid}>{selected.idFrontAssetId && <TechnicianAssetPreview key={selected.idFrontAssetId} id={selected.idFrontAssetId} label="ID front" getAuthHeaders={getAuthHeaders} />}{selected.idBackAssetId && <TechnicianAssetPreview key={selected.idBackAssetId} id={selected.idBackAssetId} label="ID back" getAuthHeaders={getAuthHeaders} />}{selected.idAssetId && !selected.idFrontAssetId && <TechnicianAssetPreview key={selected.idAssetId} id={selected.idAssetId} label="Previous ID document" getAuthHeaders={getAuthHeaders} />}</div>{selected.status === 'pending' && (!selected.idFrontAssetId || !selected.idBackAssetId) && <p className="technician-notice">Separate ID front and back uploads are required. Request changes so the technician can upload both sides.</p>}
        {selected.status === 'pending' && <div className="technician-verification">{([{ key: 'phone', label: 'Phone verified and contact confirmed' }, { key: 'identity', label: 'ID front, back and name checked' }, { key: 'profile', label: 'Profile photo, toolkit and service PIN codes checked' }] as const).map(check => <label key={check.key}><input type="checkbox" checked={verification[check.key]} disabled={busy || (check.key === 'phone' && !selected.phoneVerified)} onChange={e => setVerification(current => ({ ...current, [check.key]: e.target.checked }))} />{check.label}</label>)}{!selected.phoneVerified && <p>The applicant must verify this phone through their sign-in methods before approval.</p>}</div>}
      </section>
      <section className="technician-card"><h3 className="technician-section-heading"><ShieldCheck size={20} aria-hidden="true" />Owner review</h3>{selected.reviewNote && <p>Previous note: {selected.reviewNote}</p>}{['pending', 'approved'].includes(selected.status) ? <><label>Review note <small>Visible to the technician. Required for changes or suspension.</small><textarea maxLength={500} rows={3} value={note} onChange={e => setNote(e.target.value)} disabled={busy} /></label><div className="technician-actions">{selected.status === 'pending' ? <><button className="technician-primary" disabled={busy || !selected.phoneVerified || !selected.photoAssetId || !selected.toolkitAssetId || !selected.idFrontAssetId || !selected.idBackAssetId || !Object.values(verification).every(Boolean)} onClick={() => void review('approve')}><CheckCircle size={18} aria-hidden="true" />Approve &amp; activate</button><button disabled={busy} onClick={() => void review('reject')}>Request changes</button></> : <button className="technician-primary" disabled={busy} onClick={() => void review('suspend')}><PauseCircle size={18} aria-hidden="true" />Pause profile</button>}</div></> : <p>No profile activation is allowed until the technician submits a new application for review.</p>}</section>
        </div>
      </details>
    </> : <section className="technician-card"><div className="technician-list-heading"><h3>Applications</h3><label>Status<select value={status} disabled={busy} onChange={e => setStatus(e.target.value)}>{['all', ...technicianStatuses].map(item => <option key={item} value={item}>{item === 'all' ? 'All applications' : item.charAt(0).toUpperCase() + item.slice(1)}</option>)}</select></label></div>
      {busy && <p role="status">Loading applications…</p>}{!busy && !rows.length && <div className="technician-welcome"><Clock size={28} aria-hidden="true" /><p>No {status === 'all' ? '' : status} applications yet.</p></div>}
      {!!rows.length && <div className="technician-table-wrap"><table><thead><tr><th>Technician</th><th>Phone</th><th>Service areas</th><th>Status</th><th>Submitted</th><th>Review</th></tr></thead><tbody>{rows.map(row => <tr key={row.uid}><td><strong>{row.name}</strong><small>{row.city}</small></td><td>{row.phone}</td><td>{row.pincodes.slice(0, 3).join(', ')}{row.pincodes.length > 3 ? ` +${row.pincodes.length - 3}` : ''}</td><td><span className="technician-badge" data-status={row.status}>{row.status}</span></td><td>{new Date(row.submittedAt).toLocaleDateString('en-IN')}</td><td><button className="technician-text-button" disabled={busy} onClick={() => void open(row.uid)}>Open</button></td></tr>)}</tbody></table></div>}
      {next && <button disabled={busy} onClick={() => void load(next)}>Load more</button>}
    </section>}
  </section>;
}
