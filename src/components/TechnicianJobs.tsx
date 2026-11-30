import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowClockwise, MapPin, Clock, LockKey, CheckCircle, Phone, Wrench } from '@phosphor-icons/react';
import type { UserProfile, Language } from '../types';
import { technicianApi } from '../lib/technicianApi';
import { helpProblems } from '../lib/help';
import './technician.css';

type Job = { id: string; ticketNo: string; pinCode: string; issueType: string; createdAt: string; status: string; customer?: { name: string; phone: string }; fullAddress?: string; description?: string };
export function TechnicianJobs({ user, lang, onOpenAuth }: { user: UserProfile | null; lang: Language; onOpenAuth: () => void }) {
  const say = (en: string, ta: string) => lang === 'ta' ? ta : en;
  const [mode, setMode] = useState<'open' | 'mine'>('open'); const [jobs, setJobs] = useState<Job[]>([]);
  const [cursor, setCursor] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [accepting, setAccepting] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<Job | null>(null);
  async function load(more = false, signal?: AbortSignal) {
    if (!user) return; setBusy(true); setError('');
    try { const data = await technicianApi(`/api/technician/jobs?mode=${mode}${more && cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, undefined, signal); if (!signal?.aborted) { setJobs(old => more ? [...old, ...data.jobs] : data.jobs); setCursor(data.nextCursor); } }
    catch (error) { if (!signal?.aborted) setError(error instanceof Error ? error.message : 'Please retry.'); }
    finally { if (!signal?.aborted) setBusy(false); }
  }
  useEffect(() => { const controller = new AbortController(); setJobs([]); setCursor(null); setAccepted(null); void load(false, controller.signal); return () => controller.abort(); }, [mode, user?.uid]);
  const card = (job: Job) => {
    const problem = helpProblems[job.issueType as keyof typeof helpProblems];
    return <article className="service-job-card technician-job-card" key={job.id}>
      <header className="service-job-header"><strong>{job.ticketNo}</strong><span className={`technician-phone-badge ${job.status === 'accepted' ? 'is-verified' : 'is-pending'}`}>{job.status === 'accepted' ? <CheckCircle size={14} aria-hidden="true" /> : <Clock size={14} aria-hidden="true" />}{job.status === 'accepted' ? say('Accepted', 'ஏற்கப்பட்டது') : say('Open request', 'புதிய கோரிக்கை')}</span></header>
      <div className="technician-job-content"><span className="technician-job-pin"><MapPin size={18} aria-hidden="true" />{job.pinCode}</span><h2><Wrench size={18} aria-hidden="true" />{problem ? problem[lang] : job.issueType.replace(/_/g, ' ')}</h2><time dateTime={job.createdAt}><Clock size={14} aria-hidden="true" />{new Date(job.createdAt).toLocaleString(lang === 'ta' ? 'ta-IN' : 'en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}</time>
      {job.customer ? <div className="technician-job-contact"><strong>{job.customer.name}</strong><a href={`tel:+91${job.customer.phone}`}><Phone size={17} aria-hidden="true" />{job.customer.phone}</a><p>{job.fullAddress}</p>{job.description && <p>{job.description}</p>}</div> : <><p className="technician-job-private"><LockKey size={16} aria-hidden="true" />{say('Customer contact and address unlock after you accept.', 'ஏற்ற பிறகு வாடிக்கையாளர் தொடர்பு மற்றும் முகவரி காட்டப்படும்.')}</p><button type="button" className="technician-primary" disabled={!!accepting || busy} onClick={async () => {
        if (accepting) return; setAccepting(job.id); setError('');
        try { const result = await technicianApi(`/api/technician/jobs/${encodeURIComponent(job.id)}/accept`, {}); setAccepted(result.job); setJobs(old => old.filter(row => row.id !== job.id)); }
        catch (error) { setError(error instanceof Error ? error.message : 'Please retry.'); } finally { setAccepting(null); }
      }}>{accepting === job.id ? say('Accepting…', 'ஏற்கிறது…') : say('Accept request', 'கோரிக்கையை ஏற்கவும்')}</button></>}
      </div></article>;
  };
  return <section className="technician-page technician-jobs"><header className="technician-heading"><span className="technician-heading-icon"><Wrench size={26} aria-hidden="true" /></span><div><h1>{say('Your service jobs', 'உங்கள் சேவைப் பணிகள்')}</h1><p>{say('Open requests in your approved service PIN codes.', 'உங்கள் அங்கீகரிக்கப்பட்ட பகுதிகளில் உள்ள கோரிக்கைகள்.')}</p></div></header>
    {!user ? <div className="technician-card technician-welcome"><p>{say('Sign in to view technician jobs.', 'பணிகளைப் பார்க்க உள்நுழையவும்.')}</p><button className="technician-primary" onClick={onOpenAuth}>{say('Sign in', 'உள்நுழைக')}</button></div> : <>
      <div className="technician-jobs-toolbar"><div role="group" aria-label="Job list"><button aria-pressed={mode === 'open'} disabled={!!accepting} onClick={() => setMode('open')}>{say('Open requests', 'புதிய கோரிக்கைகள்')}</button><button aria-pressed={mode === 'mine'} disabled={!!accepting} onClick={() => setMode('mine')}>{say('My accepted jobs', 'ஏற்ற பணிகள்')}</button></div><button disabled={busy || !!accepting} aria-label="Refresh jobs" title="Refresh" onClick={() => void load()}><ArrowClockwise size={20} aria-hidden="true" /></button></div>
      {error && <p className="technician-postal-warning" role="alert">{error}</p>}
      {accepted && <section aria-label="Accepted request"><p className="technician-notice" role="status">{say('Request accepted. Customer details are now available.', 'கோரிக்கை ஏற்கப்பட்டது. வாடிக்கையாளர் விவரங்கள் கிடைக்கின்றன.')}</p>{card(accepted)}</section>}
      {busy && <p role="status">{say('Loading jobs…', 'பணிகள் ஏற்றப்படுகின்றன…')}</p>}
      {!busy && !error && !jobs.length && <div className="technician-card technician-welcome"><MapPin size={28} aria-hidden="true" /><p>{mode === 'open' ? say('No open requests in your service areas right now.', 'தற்போது உங்கள் பகுதியில் புதிய கோரிக்கைகள் இல்லை.') : say('You have no accepted jobs yet.', 'நீங்கள் இன்னும் பணிகளை ஏற்கவில்லை.')}</p></div>}
      <div className="technician-job-grid">{jobs.map(card)}</div>{cursor && <button className="technician-primary" disabled={busy} onClick={() => void load(true)}>{say('Load more', 'மேலும் பார்க்க')}</button>}
    </>}
    <p className="technician-back"><Link to="/technician/signup">{say('Your technician profile', 'உங்கள் தொழில்நுட்ப நிபுணர் விவரம்')}</Link></p>
  </section>;
}
