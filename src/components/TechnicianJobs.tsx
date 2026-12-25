import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowClockwise, MapPin, Clock, LockKey, CheckCircle, Phone, Wrench, UserCircle } from '../lib/icons';
import type { UserProfile, Language } from '../types';
import { technicianApi } from '../lib/technicianApi';
import { helpProblems } from '../lib/help';
import './technician.css';
import { TechnicianPush } from './TechnicianPush';

type Job = { id: string; ticketNo: string; pinCode: string; issueType: string; createdAt: string; status: string; completedAt?: string; cancelledAt?: string; customer?: { name: string; phone: string }; fullAddress?: string; description?: string };
export function TechnicianJobs({ user, lang, onOpenAuth }: { user: UserProfile | null; lang: Language; onOpenAuth: () => void }) {
  const say = (en: string, ta: string) => lang === 'ta' ? ta : en;
  const [mode, setMode] = useState<'open' | 'mine' | 'completed'>('open'); const [jobs, setJobs] = useState<Job[]>([]);
  const [cursor, setCursor] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [accepting, setAccepting] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<{ id: string; status: 'completed' | 'cancelled' } | null>(null);
  const [outcomeNote, setOutcomeNote] = useState(''); const [outcomeError, setOutcomeError] = useState(''); const [notice, setNotice] = useState('');
  const [notifications, setNotifications] = useState<{ id: string; pinCode: string }[]>([]);
  const seenNotifications = useRef(new Set<string>());
  const [accepted, setAccepted] = useState<Job | null>(null);
  const acceptedCall = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (accepted) acceptedCall.current?.focus();
  }, [accepted]);
  async function load(more = false, signal?: AbortSignal) {
    if (!user) return; setBusy(true); setError('');
    try { const data = await technicianApi(`/api/technician/jobs?mode=${mode}${more && cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, undefined, signal); if (!signal?.aborted) { setJobs(old => more ? [...old, ...data.jobs] : data.jobs); setCursor(data.nextCursor); } }
    catch (error) { if (!signal?.aborted) setError(error instanceof Error ? error.message : 'Please retry.'); }
    finally { if (!signal?.aborted) setBusy(false); }
  }
  useEffect(() => { const controller = new AbortController(); setJobs([]); setCursor(null); setAccepted(null); void load(false, controller.signal); return () => controller.abort(); }, [mode, user?.uid]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(''), 5000); return () => clearTimeout(timer); }, [notice]);
  const live = useRef({ mode, accepting, outcome, load }); live.current = { mode, accepting, outcome, load };
  useEffect(() => {
    if (!user) return; const controller = new AbortController(); let running = false;
    async function refresh() {
      if (running || document.visibilityState === 'hidden' || live.current.accepting || live.current.outcome) return;
      running = true;
      try {
        const result = await technicianApi('/api/technician/job-notifications', undefined, controller.signal);
        if (!controller.signal.aborted) setNotifications(result.notifications.filter((row: { id: string }) => !seenNotifications.current.has(row.id)));
        if (live.current.mode === 'open' && !controller.signal.aborted) await live.current.load(false, controller.signal);
      } catch { /* The main job list reports access and refresh failures. */ } finally { running = false; }
    }
    void refresh(); const timer = setInterval(() => void refresh(), 15000);
    const focus = () => void refresh(); window.addEventListener('focus', focus); window.addEventListener('dth-job-push', focus);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener('focus', focus); window.removeEventListener('dth-job-push', focus); };
  }, [user?.uid]);
  const card = (job: Job, newlyAccepted = false) => {
    const statusLabel = job.status === 'completed' ? say('Completed', 'முடிந்தது') : job.status === 'cancelled' ? say('Cancelled', 'ரத்து செய்யப்பட்டது') : job.status === 'accepted' ? say('Accepted', 'ஏற்கப்பட்டது') : say('Open request', 'புதிய கோரிக்கை');
    const problem = helpProblems[job.issueType as keyof typeof helpProblems];
    const address = job.fullAddress?.trim();
    const directionsUrl = job.status === 'accepted' && address
      ? `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', destination: address, dir_action: 'navigate' })}`
      : undefined;
    return <article className="service-job-card technician-job-card" key={job.id}>
      <header className="service-job-header"><strong>{job.ticketNo}</strong><span className={`technician-phone-badge ${job.status === 'cancelled' ? 'is-cancelled' : job.status === 'requested' ? 'is-pending' : 'is-verified'}`}><CheckCircle size={14} aria-hidden="true" />{statusLabel}</span></header>
      <div className="technician-job-content">
      {job.customer && <div className="technician-job-contact-actions">
        <a ref={newlyAccepted ? acceptedCall : undefined} className="technician-call-customer" href={`tel:+91${job.customer.phone}`}><Phone size={18} weight="duotone" aria-hidden="true" />{say('Call customer', 'வாடிக்கையாளரை அழைக்கவும்')}</a>
        {directionsUrl && <a className="technician-job-directions" href={directionsUrl} target="_blank" rel="noreferrer"><MapPin size={18} aria-hidden="true" />{say('Get directions', 'வழியைப் பார்க்கவும்')}</a>}
      </div>}
      <h2><Wrench size={18} aria-hidden="true" />{problem ? problem[lang] : job.issueType.replace(/_/g, ' ')}</h2>
      <div className="technician-job-meta">
        <span className="technician-job-pin"><MapPin size={18} aria-hidden="true" />{job.pinCode}</span>
        <time dateTime={job.createdAt}><Clock size={14} aria-hidden="true" />{new Date(job.createdAt).toLocaleString(lang === 'ta' ? 'ta-IN' : 'en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}</time>
      </div>
      {job.customer ? <div className="technician-job-contact">
        <div className="technician-job-customer-heading"><UserCircle size={24} aria-hidden="true" /><div><span className="service-job-label">{say('Customer', 'வாடிக்கையாளர்')}</span><strong>{job.customer.name}</strong></div></div>
        <div className="technician-job-contact-field"><span className="service-job-label"><Phone size={14} aria-hidden="true" />{say('Phone number', 'தொலைபேசி எண்')}</span><strong>{job.customer.phone}</strong></div>
        <div className="technician-job-contact-field"><span className="service-job-label"><MapPin size={14} aria-hidden="true" />{say('Service address', 'சேவை முகவரி')}</span><p>{address || say('Address unavailable. Confirm the location with the customer.', 'முகவரி கிடைக்கவில்லை. வாடிக்கையாளரிடம் இருப்பிடத்தை உறுதிப்படுத்தவும்.')}</p></div>
        {job.description && <div className="technician-job-contact-field"><span className="service-job-label">{say('Issue details', 'பிரச்சனை விவரங்கள்')}</span><p>{job.description}</p></div>}
      </div> : job.status === 'requested' ? <><p className="technician-job-private"><LockKey size={16} aria-hidden="true" />{say('Customer contact and address unlock after you accept.', 'ஏற்ற பிறகு வாடிக்கையாளர் தொடர்பு மற்றும் முகவரி காட்டப்படும்.')}</p><button type="button" className="technician-primary" disabled={!!accepting || busy} onClick={async () => {
        if (accepting) return; setAccepting(job.id); setError('');
        try { const result = await technicianApi(`/api/technician/jobs/${encodeURIComponent(job.id)}/accept`, {}); setAccepted(result.job); setJobs(old => old.filter(row => row.id !== job.id)); }
        catch (error) { setError(error instanceof Error ? error.message : 'Please retry.'); } finally { setAccepting(null); }
      }}>{accepting === job.id ? say('Accepting…', 'ஏற்கிறது…') : say('Accept request', 'கோரிக்கையை ஏற்கவும்')}</button></> : <p className="technician-job-private">{job.status === 'accepted' ? 'The original customer request is no longer open.' : `${statusLabel} on ${new Date(job.completedAt || job.cancelledAt || job.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`}</p>}
      {job.status === 'accepted' && <div className="technician-job-outcomes">{outcome?.id !== job.id ? <div className="technician-actions">
        <button type="button" className="technician-primary" disabled={!!accepting} onClick={() => { setOutcome({ id: job.id, status: 'completed' }); setOutcomeNote(''); setOutcomeError(''); }}>{say('Mark completed', 'முடிந்ததாகக் குறிக்கவும்')}</button>
        <button type="button" disabled={!!accepting} onClick={() => { setOutcome({ id: job.id, status: 'cancelled' }); setOutcomeNote(''); setOutcomeError(''); }}>{say('Cancel job', 'பணியை ரத்து செய்யவும்')}</button>
      </div> : <form onSubmit={async event => {
        event.preventDefault(); if (accepting) return; setAccepting(job.id); setOutcomeError('');
        try {
          const result = await technicianApi(`/api/technician/jobs/${encodeURIComponent(job.id)}/status`, { status: outcome.status, note: outcomeNote });
          setNotice(result.job.status === 'operator_pending'
            ? say('Job cancelled. Two technicians have cancelled, so the admin has been alerted to register it with the operator.', 'பணி ரத்து செய்யப்பட்டது. இரண்டு தொழில்நுட்ப நிபுணர்கள் ரத்து செய்ததால், சேவை நிறுவனத்திடம் கோரிக்கையைப் பதிவு செய்ய நிர்வாகிக்குத் தெரிவிக்கப்பட்டது.')
            : outcome.status === 'completed'
              ? say('Job completed. The admin can now see your update.', 'பணி முடிந்தது. உங்கள் புதுப்பிப்பை நிர்வாகி இப்போது பார்க்கலாம்.')
              : say('Job cancelled and returned to the open queue for other technicians. The admin can see your reason.', 'பணி ரத்து செய்யப்பட்டு, மற்ற தொழில்நுட்ப நிபுணர்கள் ஏற்க மீண்டும் பட்டியலில் சேர்க்கப்பட்டது. ரத்துக்கான காரணத்தை நிர்வாகி பார்க்கலாம்.'));
          setOutcome(null); setAccepted(null); setJobs(old => old.filter(row => row.id !== job.id));
          setMode(outcome.status === 'completed' ? 'completed' : 'mine');
        } catch (error) {
          setOutcomeError(say(error instanceof Error ? error.message : 'Update failed. Please retry.', 'பணி நிலையைப் புதுப்பிக்க முடியவில்லை. மீண்டும் முயலவும்.'));
        } finally { setAccepting(null); }
      }}>
        <strong>{outcome.status === 'completed' ? say('Confirm this job is completed', 'இந்தப் பணி முடிந்ததை உறுதிப்படுத்தவும்') : say('Cancel this job', 'இந்தப் பணியை ரத்து செய்யவும்')}</strong>
        <label>
          {outcome.status === 'cancelled' ? say('Cancellation reason (required)', 'ரத்துக்கான காரணம் (கட்டாயம்)') : say('Completion note (optional)', 'பணி முடிவுக் குறிப்பு (விருப்பம்)')}
          <textarea required={outcome.status === 'cancelled'} minLength={outcome.status === 'cancelled' ? 5 : undefined} maxLength={500} rows={3} value={outcomeNote} onChange={event => setOutcomeNote(event.target.value)} disabled={!!accepting} />
        </label>
        {outcomeError && <p role="alert" className="technician-postal-warning">{outcomeError}</p>}
        <div className="technician-actions">
          <button className="technician-primary" disabled={!!accepting} type="submit">
            {accepting ? say('Saving…', 'சேமிக்கப்படுகிறது…') : outcome.status === 'completed' ? say('Confirm completed', 'பணி முடிவை உறுதிப்படுத்தவும்') : say('Confirm cancellation', 'ரத்தை உறுதிப்படுத்தவும்')}
          </button>
          <button type="button" disabled={!!accepting} onClick={() => setOutcome(null)}>{say('Go back', 'பின்னால் செல்லவும்')}</button>
        </div>
      </form>}</div>}
      </div></article>;
  };
  return <section className="technician-page technician-jobs"><header className="technician-heading"><span className="technician-heading-icon"><Wrench size={26} aria-hidden="true" /></span><div><h1>{say('Your service jobs', 'உங்கள் சேவைப் பணிகள்')}</h1><p>{say('Open requests in your approved service PIN codes.', 'உங்கள் அங்கீகரிக்கப்பட்ட பகுதிகளில் உள்ள கோரிக்கைகள்.')}</p></div></header>
    {!user ? <div className="technician-card technician-welcome"><p>{say('Sign in to view technician jobs.', 'பணிகளைப் பார்க்க உள்நுழையவும்.')}</p><button className="technician-primary" onClick={onOpenAuth}>{say('Sign in', 'உள்நுழைக')}</button></div> : <>
      <div className="technician-jobs-toolbar">
        <div role="group" aria-label={say('Job list', 'பணிப் பட்டியல்')}>
          <button aria-pressed={mode === 'open'} disabled={!!accepting} onClick={() => setMode('open')}>{say('Open requests', 'புதிய கோரிக்கைகள்')}</button>
          <button aria-pressed={mode === 'mine'} disabled={!!accepting} onClick={() => setMode('mine')}>{say('My accepted jobs', 'ஏற்ற பணிகள்')}</button>
          <button aria-pressed={mode === 'completed'} disabled={!!accepting} onClick={() => setMode('completed')}>{say('Completed jobs', 'முடிந்த பணிகள்')}</button>
        </div>
        <div className="technician-jobs-tools">
          <button disabled={busy || !!accepting} aria-label="Refresh jobs" title="Refresh" onClick={() => void load()}><ArrowClockwise size={20} aria-hidden="true" /></button>
          {!error && <TechnicianPush uid={user.uid} lang={lang} />}
        </div>
      </div>
      {!!notifications.length && <div className="technician-postal-warning" role="status"><strong>{notifications.length} new request(s) in your service areas</strong><button type="button" className="technician-text-button" onClick={() => { notifications.forEach(row => seenNotifications.current.add(row.id)); setNotifications([]); if (mode === 'open') void load(); else setMode('open'); }}>View requests</button></div>}
      {notice && <p className="technician-notice" role="status">{notice}<button type="button" onClick={() => setNotice('')}>{say('Dismiss', 'மூடவும்')}</button></p>}
      {error && <p className="technician-postal-warning" role="alert">{error}</p>}
      {accepted && <section aria-label="Accepted request"><p className="technician-notice" role="status">{say('Request accepted. Customer details are now available.', 'கோரிக்கை ஏற்கப்பட்டது. வாடிக்கையாளர் விவரங்கள் கிடைக்கின்றன.')}</p>{card(accepted, true)}</section>}
      {busy && <p role="status">{say('Loading jobs…', 'பணிகள் ஏற்றப்படுகின்றன…')}</p>}
      {!busy && !error && !jobs.length && <div className="technician-card technician-welcome"><MapPin size={28} aria-hidden="true" /><p>{mode === 'open'
        ? say('No open requests in your service areas right now.', 'தற்போது உங்கள் பகுதியில் புதிய கோரிக்கைகள் இல்லை.')
        : mode === 'completed'
          ? say('You have no completed jobs yet.', 'நீங்கள் இன்னும் எந்தப் பணியையும் முடிக்கவில்லை.')
          : say('You have no accepted jobs yet.', 'நீங்கள் இன்னும் பணிகளை ஏற்கவில்லை.')}</p></div>}
      <div className="technician-job-grid">{jobs.map(job => card(job))}</div>{cursor && <button className="technician-primary" disabled={busy} onClick={() => void load(true)}>{say('Load more', 'மேலும் பார்க்க')}</button>}
    </>}
    <p className="technician-back"><Link to="/technician/signup">{say('Your technician profile', 'உங்கள் தொழில்நுட்ப நிபுணர் விவரம்')}</Link></p>
  </section>;
}
