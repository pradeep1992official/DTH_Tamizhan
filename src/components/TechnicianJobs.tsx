import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowClockwise, ArrowLeft, Briefcase, Calendar, ChevronRight, MapPin, CheckCircle, Phone, Radio, Wrench, UserCircle, Menu, History } from '../lib/icons';
import type { UserProfile, Language } from '../types';
import { technicianApi } from '../lib/technicianApi';
import { helpProblems } from '../lib/help';
import { districtTamil } from '../lib/newConnectionBookingCopy';
import { serviceVisitLabel, serviceVisitToday, type ServiceVisitSlot } from '../lib/serviceVisit';
import { unsuccessfulVisitReasons, type UnsuccessfulVisitReason } from '../lib/technicianJobReasons';
import './technician.css';
import { TechnicianPush } from './TechnicianPush';
import { InstallApp } from './InstallApp';

type Job = {
  id: string;
  ticketNo: string;
  pinCode: string;
  issueType: string;
  createdAt: string;
  status: string;
  queuedAt?: string;
  brandName?: string;
  district?: string;
  preferredVisitDate?: string;
  preferredVisitSlot?: ServiceVisitSlot;
  onTheWayAt?: string;
  scheduledVisitAt?: string;
  customer?: { name: string; phone: string };
  fullAddress?: string;
  description?: string;
};
const jobModes = ['open', 'mine', 'completed'] as const;
type JobMode = typeof jobModes[number];
type JobPage = { jobs: Job[]; nextCursor: string | null };
type JobCount = { count: number; hasMore: boolean };
type JobAction = 'completed' | 'cancelled' | 'rescheduled';
const backgroundRefreshMs = 120_000;
const pushRefreshCooldownMs = 10_000;
const firstPageReuseMs = 30_000;
const quickVisitTimes = ['09:00', '14:00', '18:00'] as const;

function visitTimestamp(date: string, time: string) {
  return new Date(`${date}T${time}+05:30`);
}

function preferredJobMode(accepted: JobCount): JobMode {
  return accepted.count > 0 || accepted.hasMore ? 'mine' : 'open';
}

function jobAge(timestamp: string, locale: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(timestamp)) / 60_000));
  if (!Number.isFinite(minutes)) return '';
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' });
  if (minutes >= 1440) return relative.format(-Math.floor(minutes / 1440), 'day');
  if (minutes >= 60) return relative.format(-Math.floor(minutes / 60), 'hour');
  return relative.format(-minutes, 'minute');
}

function fetchJobs(mode: JobMode, cursor?: string | null, signal?: AbortSignal): Promise<JobPage> {
  const query = new URLSearchParams({ mode });
  if (cursor) query.set('cursor', cursor);
  return technicianApi(`/api/technician/jobs?${query}`, undefined, signal);
}

function issueLabel(issueType: string, lang: Language) {
  const problem = helpProblems[issueType as keyof typeof helpProblems];
  if (problem) return problem[lang];
  if (lang === 'en') return issueType.replace(/_/g, ' ');
  return issueType === 'box_issue' ? 'செட்-டாப் பாக்ஸ் கோளாறு' : 'பிற பிரச்சனை';
}

export function TechnicianJobs({ user, lang, onOpenAuth, onLanguageChange, onSignOut }: {
  user: UserProfile | null;
  lang: Language;
  onOpenAuth: () => void;
  onLanguageChange: (language: Language) => void;
  onSignOut: () => void;
}) {
  const say = (en: string, ta: string) => lang === 'ta' ? ta : en;
  const [mode, setMode] = useState<JobMode | null>(null); const [jobs, setJobs] = useState<Job[]>([]);
  const [counts, setCounts] = useState<Partial<Record<JobMode, JobCount>>>({});
  const [countRefresh, setCountRefresh] = useState<{ skipMode?: JobMode }>({});
  const [cursor, setCursor] = useState<string | null>(null); const [busy, setBusy] = useState(!!user); const [error, setError] = useState(''); const [accepting, setAccepting] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<{ id: string; status: JobAction } | null>(null);
  const [outcomeNote, setOutcomeNote] = useState(''); const [outcomeError, setOutcomeError] = useState(''); const [notice, setNotice] = useState('');
  const [visitReason, setVisitReason] = useState<UnsuccessfulVisitReason | ''>('');
  const [visitDate, setVisitDate] = useState('');
  const [visitTime, setVisitTime] = useState('');
  const [navigationError, setNavigationError] = useState('');
  const [notifications, setNotifications] = useState<{ id: string; pinCode: string }[]>([]);
  const seenNotifications = useRef(new Set<string>());
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const outcomeHeading = useRef<HTMLElement>(null);
  const acceptedCall = useRef<HTMLAnchorElement>(null);
  const focusCall = useRef(false);
  const listRequest = useRef(0);
  const prefetchedPages = useRef(new Map<JobMode, { page: Promise<JobPage>; requestedAt: number }>());
  const hasLoadedMore = useRef(false);
  const name = user?.displayName?.trim().split(/\s+/)[0];
  const locale = lang === 'ta' ? 'ta-IN' : 'en-IN';
  const active = jobModes.some(key => counts[key] !== undefined);
  const canManageAlerts = active && !error;
  const chooseMode = (next: JobMode) => {
    setSelectedJob(null);
    setOutcome(null);
    setNavigationError('');
    if (next === mode) return;
    setMode(next);
  };
  function recordCount(key: JobMode, count: number, nextCursor: string | null) {
    setCounts(previous => ({ ...previous, [key]: { count, hasMore: Boolean(nextCursor) } }));
  }

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    const pages = prefetchedPages.current;
    pages.clear();
    for (const key of jobModes) {
      if (key === countRefresh.skipMode) continue;
      const pageRequest = fetchJobs(key, null, controller.signal);
      pages.set(key, { page: pageRequest, requestedAt: Date.now() });
      void pageRequest.then(page => {
        if (controller.signal.aborted) return;
        recordCount(key, page.jobs.length, page.nextCursor);
        if (key === 'mine') {
          setMode(current => current ?? preferredJobMode({ count: page.jobs.length, hasMore: Boolean(page.nextCursor) }));
        }
      }).catch(() => {
        // Let the accepted-jobs list retry and report errors if the initial check fails.
        if (controller.signal.aborted) return;
        if (pages.get(key)?.page === pageRequest) pages.delete(key);
        if (key === 'mine') setMode(current => current ?? 'mine');
      });
    }
    return () => { controller.abort(); pages.clear(); };
  }, [user?.uid, countRefresh]);

  useEffect(() => {
    if (!selectedJob) return;
    (focusCall.current ? acceptedCall.current ?? detailHeading.current : detailHeading.current)?.focus();
    focusCall.current = false;
  }, [selectedJob?.id]);
  useEffect(() => {
    if (outcome) outcomeHeading.current?.focus();
  }, [outcome]);
  async function load({ more = false, signal, background = false, usePrefetched = false }: {
    more?: boolean;
    signal?: AbortSignal;
    background?: boolean;
    usePrefetched?: boolean;
  } = {}) {
    if (!user || !mode) return;
    if (!background) { setBusy(true); setError(''); }
    const request = ++listRequest.current;
    const isCurrent = () => !signal?.aborted && request === listRequest.current && mode === live.current.mode;
    const prefetched = prefetchedPages.current.get(mode);
    prefetchedPages.current.delete(mode);
    try {
      const data = usePrefetched && prefetched && Date.now() - prefetched.requestedAt < firstPageReuseMs
        ? await prefetched.page
        : await fetchJobs(mode, more ? cursor : null, signal);
      if (!isCurrent()) return;
      hasLoadedMore.current = more;
      setError('');
      setJobs(old => more ? [...old, ...data.jobs] : data.jobs);
      setCursor(data.nextCursor);
      recordCount(mode, (more ? jobs.length : 0) + data.jobs.length, data.nextCursor);
    }
    catch (error) { if (isCurrent() && !background) setError(say(error instanceof Error ? error.message : 'Please retry.', 'பணிகளை ஏற்ற முடியவில்லை. மீண்டும் முயலவும்.')); }
    finally { if (isCurrent() && !background) setBusy(false); }
  }
  useEffect(() => { const controller = new AbortController(); hasLoadedMore.current = false; setJobs([]); setCursor(null); void load({ signal: controller.signal, usePrefetched: true }); return () => controller.abort(); }, [mode, user?.uid]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(''), 5000); return () => clearTimeout(timer); }, [notice]);
  const live = useRef({ mode, accepting, outcome, busy, load }); live.current = { mode, accepting, outcome, busy, load };
  useEffect(() => {
    if (!user || !active) return;
    const controller = new AbortController();
    let running = false;
    let lastCheck: number | undefined;
    async function refresh(reason: 'initial' | 'scheduled' | 'push') {
      if (running || document.visibilityState === 'hidden' || live.current.accepting || live.current.outcome) return;
      const now = Date.now();
      const cooldown = reason === 'push' ? pushRefreshCooldownMs : backgroundRefreshMs;
      if (lastCheck !== undefined && now - lastCheck < cooldown) return;
      lastCheck = now;
      running = true;
      try {
        const result = await technicianApi('/api/technician/job-notifications', undefined, controller.signal);
        if (!controller.signal.aborted) setNotifications(result.notifications.filter((row: { id: string }) => !seenNotifications.current.has(row.id)));
      } catch { /* Keep existing notifications when a background check fails. */ }
      try {
        if (reason !== 'initial' && live.current.mode === 'open' && !live.current.busy && !live.current.accepting && !live.current.outcome && !hasLoadedMore.current && !controller.signal.aborted) {
          await live.current.load({ signal: controller.signal, background: true });
        }
      } finally { running = false; }
    }
    void refresh('initial');
    const scheduled = () => void refresh('scheduled');
    const push = () => void refresh('push');
    const timer = setInterval(scheduled, backgroundRefreshMs);
    window.addEventListener('focus', scheduled);
    window.addEventListener('dth-job-push', push);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener('focus', scheduled); window.removeEventListener('dth-job-push', push); };
  }, [user?.uid, active]);
  const saveProgress = (jobId: string, updated: Job) => {
    const apply = (job: Job) => job.id === jobId ? {
      ...job, onTheWayAt: updated.onTheWayAt, scheduledVisitAt: updated.scheduledVisitAt,
    } : job;
    setJobs(current => current.map(apply));
    setSelectedJob(current => current && apply(current));
  };
  const scheduleLabel = (timestamp: string) => new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(timestamp));
  const acceptedLabel = (job: Job) => job.onTheWayAt
    ? say('On the way', 'வழியில் உள்ளார்')
    : say('Accepted', 'ஏற்றுக்கொண்டது');
  const today = serviceVisitToday();
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const plannedVisit = visitTimestamp(visitDate, visitTime);
  const hasValidVisit = Number.isFinite(plannedVisit.getTime()) && plannedVisit.getTime() > Date.now();
  const startOutcome = (job: Job, status: JobAction) => {
    setOutcome({ id: job.id, status });
    setOutcomeNote('');
    setOutcomeError('');
    setVisitReason('');
    if (status === 'rescheduled') {
      setVisitDate(quickVisitTimes.some(time => visitTimestamp(today, time).getTime() > Date.now()) ? today : tomorrow);
      setVisitTime('');
    }
  };

  const contactActions = (job: Job, inDetails = false) => {
    if (!job.customer) return null;
    const address = job.fullAddress?.trim();
    const directionsUrl = address && `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', destination: address, dir_action: 'navigate' })}`;
    return <div className="technician-job-contact-actions">
      <a ref={inDetails ? acceptedCall : undefined} className="technician-call-customer" href={`tel:+91${job.customer.phone}`} aria-label={say('Call customer', 'அழைக்க')}><Phone size={18} weight="duotone" aria-hidden="true" />{say('Call', 'அழைக்க')}</a>
      {directionsUrl && <a className="technician-job-directions" href={directionsUrl} target="_blank" rel="noreferrer" onClick={async () => {
        if (job.onTheWayAt || accepting) return;
        setAccepting(job.id);
        setNavigationError('');
        try {
          const result = await technicianApi(`/api/technician/jobs/${encodeURIComponent(job.id)}/status`, { status: 'on_the_way' });
          saveProgress(job.id, result.job);
        } catch {
          setNavigationError(say('Could not update the job to On the way. Tap Navigate again to retry.', 'பணி நிலையைப் புதுப்பிக்க முடியவில்லை. வழிகாட்டு என்பதை மீண்டும் அழுத்தவும்.'));
        } finally { setAccepting(null); }
      }}><MapPin size={18} aria-hidden="true" />{say('Navigate', 'வழிகாட்டு')}</a>}
    </div>;
  };
  const card = (job: Job) => {
    const statusLabel = job.status === 'completed' ? say('Completed', 'முடிந்தது') : job.status === 'cancelled' ? say('Cancelled', 'ரத்து செய்யப்பட்டது') : acceptedLabel(job);
    const issue = issueLabel(job.issueType, lang);
    if (job.status === 'requested') {
      const timestamp = job.queuedAt || job.createdAt;
      const district = job.district && (lang === 'ta' ? (districtTamil[job.district] || job.district) : job.district);
      const visit = serviceVisitLabel(job.preferredVisitDate, job.preferredVisitSlot, lang);
      return <article className="service-job-card technician-job-card technician-available-job" key={job.id}>
        <header className="service-job-header">
          <span className="technician-phone-badge is-pending">{say('Available', 'புதிய பணி')}</span>
          <time dateTime={timestamp}>{jobAge(timestamp, locale)}</time>
        </header>
        <div className="technician-job-content">
          <div className="technician-available-issue">
            <Radio size={22} aria-hidden="true" />
            <div><h2>{issue}</h2>{job.brandName && <p>{job.brandName}</p>}</div>
          </div>
          <p className="technician-available-location"><MapPin size={18} aria-hidden="true" />{[district, job.pinCode].filter(Boolean).join(' · ')}</p>
          <p className="technician-available-visit">
            <span>{say('Preferred visit', 'விருப்பமான வருகை')}</span>
            <strong>{visit || say('Not specified', 'குறிப்பிடப்படவில்லை')}</strong>
          </p>
          <button type="button" className="technician-primary" disabled={!!accepting || busy} onClick={async () => {
            if (accepting) return; ++listRequest.current; setAccepting(job.id); setError('');
            try {
              const result = await technicianApi(`/api/technician/jobs/${encodeURIComponent(job.id)}/accept`, {});
              focusCall.current = true;
              setSelectedJob({ ...result.job, brandName: job.brandName });
              setJobs(old => old.filter(row => row.id !== job.id));
              setCountRefresh({});
              setMode('mine');
            } catch (error) { setError(say(error instanceof Error ? error.message : 'Please retry.', 'பணியை ஏற்க முடியவில்லை. மீண்டும் முயலவும்.')); } finally { setAccepting(null); }
          }}>{accepting === job.id ? say('Accepting…', 'ஏற்கிறது…') : say('Accept job', 'பணியை ஏற்கவும்')}</button>
        </div>
      </article>;
    }
    return <article className="service-job-card technician-job-card" key={job.id}>
      <header className="service-job-header"><strong>{job.ticketNo}</strong><span className={`technician-phone-badge ${job.status === 'cancelled' ? 'is-cancelled' : 'is-verified'}`}><CheckCircle size={14} aria-hidden="true" />{statusLabel}</span></header>
      <div className="technician-job-content">
      {job.status === 'accepted' && contactActions(job)}
      <h2><Wrench size={18} aria-hidden="true" />{issue}</h2>
      <div className="technician-job-meta">
        <span className="technician-job-pin"><MapPin size={18} aria-hidden="true" />{job.pinCode}</span>
        <time dateTime={job.createdAt}><Calendar size={16} aria-hidden="true" />{new Date(job.createdAt).toLocaleString(locale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}</time>
      </div>
      {job.scheduledVisitAt && <p className="technician-visit-schedule"><Calendar size={16} aria-hidden="true" /><span>{say('Rescheduled visit', 'மாற்றிய வருகை நேரம்')} · <time dateTime={job.scheduledVisitAt}>{scheduleLabel(job.scheduledVisitAt)}</time></span></p>}
      {job.status === 'accepted' && <div className="technician-card-work-actions">
        <button type="button" className="technician-job-details-link" disabled={!!accepting} onClick={() => setSelectedJob(job)}>{say('View job details', 'பணி விவரங்கள்')}<ChevronRight size={16} aria-hidden="true" /></button>
        {job.customer && <button type="button" className="technician-primary" disabled={!!accepting} onClick={() => {
          setSelectedJob(job);
          startOutcome(job, 'completed');
        }}>{say('Mark completed', 'பணி முடிந்தது')}</button>}
      </div>}
      </div></article>;
  };
  const jobDetails = (job: Job) => {
    const closeOutcome = () => setOutcome(null);
    return <article className="technician-accepted-details">
      <header className="technician-details-heading">
        <button type="button" disabled={!!accepting} aria-label={say('Back to my jobs', 'என் பணிகளுக்குத் திரும்பு')} onClick={() => chooseMode('mine')}><ArrowLeft size={22} aria-hidden="true" /></button>
        <h1 ref={detailHeading} tabIndex={-1}>{say('Job details', 'பணி விவரங்கள்')}</h1>
        <strong>{job.ticketNo}</strong>
      </header>
      <div className="technician-details-body">
        <span className={`technician-phone-badge ${job.onTheWayAt ? 'is-verified' : 'is-pending'}`}>{acceptedLabel(job)}</span>
        {job.scheduledVisitAt && <p className="technician-visit-schedule"><Calendar size={18} aria-hidden="true" /><span>{say('Rescheduled visit', 'மாற்றிய வருகை நேரம்')} · <time dateTime={job.scheduledVisitAt}>{scheduleLabel(job.scheduledVisitAt)}</time></span></p>}
        <div className="technician-details-issue">
          <h2>{issueLabel(job.issueType, lang)}</h2>
          {job.brandName && <p>{job.brandName}</p>}
        </div>
        {job.customer ? <>
          <div className="technician-details-customer">
            <h3>{job.customer.name}</h3>
            <div className="technician-details-address">
              <MapPin size={22} aria-hidden="true" />
              <div><span>{say('Service address', 'சேவை முகவரி')}</span>
                <p>{job.fullAddress?.trim() || say('Address unavailable. Confirm the location with the customer.', 'முகவரி கிடைக்கவில்லை. வாடிக்கையாளரிடம் இருப்பிடத்தை உறுதிப்படுத்தவும்.')}</p>
              </div>
            </div>
          </div>
          {contactActions(job, true)}
          {navigationError && <p role="alert" className="technician-postal-warning">{navigationError}</p>}
        </> : <p className="technician-job-private">{say('The original customer request is no longer open.', 'வாடிக்கையாளரின் அசல் கோரிக்கை இப்போது திறந்த நிலையில் இல்லை.')}</p>}
        {job.description && <section className="technician-details-problem">
          <h3>{say('Problem details', 'பிரச்சனை விவரங்கள்')}</h3>
          <p>{job.description}</p>
        </section>}
        <div className="technician-job-outcomes">{outcome?.id !== job.id ? <div className="technician-details-actions">
          <button type="button" className="technician-primary" disabled={!!accepting} onClick={() => startOutcome(job, 'completed')}>{say('Mark as completed', 'பணி முடிந்தது')}</button>
          {job.customer && <button type="button" className="technician-reschedule-button" disabled={!!accepting} onClick={() => startOutcome(job, 'rescheduled')}>{say('Reschedule', 'நேரத்தை மாற்று')}</button>}
          <button type="button" className="technician-unable-button" disabled={!!accepting} onClick={() => startOutcome(job, 'cancelled')}>{say('Unable to complete?', 'முடிக்க முடியவில்லையா?')}</button>
        </div> : <form onSubmit={async event => {
        event.preventDefault(); if (accepting) return;
        setOutcomeError('');
        if (outcome.status === 'rescheduled' && !hasValidVisit) {
          setOutcomeError(say('Choose a future visit date and time.', 'எதிர்கால வருகை தேதி மற்றும் நேரத்தைத் தேர்ந்தெடுக்கவும்.'));
          return;
        }
        setAccepting(job.id);
        try {
          const payload = outcome.status === 'rescheduled' ? { status: 'rescheduled', scheduledVisitAt: plannedVisit.toISOString() } : {
            status: outcome.status, note: outcomeNote, ...(outcome.status === 'cancelled' && visitReason ? { reason: visitReason } : {}),
          };
          const result = await technicianApi(`/api/technician/jobs/${encodeURIComponent(job.id)}/status`, payload);
          if (outcome.status === 'rescheduled') {
            saveProgress(job.id, result.job);
            setOutcome(null);
            return;
          }
          setNotice(result.job.status === 'operator_pending'
            ? say('Job cancelled. Two technicians have cancelled, so the admin has been alerted to register it with the operator.', 'பணி ரத்து செய்யப்பட்டது. இரண்டு தொழில்நுட்ப நிபுணர்கள் ரத்து செய்ததால், சேவை நிறுவனத்திடம் கோரிக்கையைப் பதிவு செய்ய நிர்வாகிக்குத் தெரிவிக்கப்பட்டது.')
            : outcome.status === 'completed'
              ? say('Job completed. The admin can now see your update.', 'பணி முடிந்தது. உங்கள் புதுப்பிப்பை நிர்வாகி இப்போது பார்க்கலாம்.')
              : say('Job cancelled and returned to the open queue for other technicians. The admin can see your reason.', 'பணி ரத்து செய்யப்பட்டு, மற்ற தொழில்நுட்ப நிபுணர்கள் ஏற்க மீண்டும் பட்டியலில் சேர்க்கப்பட்டது. ரத்துக்கான காரணத்தை நிர்வாகி பார்க்கலாம்.'));
          setOutcome(null); setSelectedJob(null); setJobs(old => old.filter(row => row.id !== job.id));
          setCountRefresh({});
          const hasMoreWork = jobs.some(row => row.id !== job.id && row.status === 'accepted') || (counts.mine?.count ?? 0) > 1 || counts.mine?.hasMore;
          setMode(outcome.status === 'completed' && !hasMoreWork ? 'completed' : 'mine');
        } catch (error) {
          setOutcomeError(say(error instanceof Error ? error.message : 'Update failed. Please retry.', 'பணி நிலையைப் புதுப்பிக்க முடியவில்லை. மீண்டும் முயலவும்.'));
        } finally { setAccepting(null); }
      }}>
        <strong tabIndex={-1} ref={outcomeHeading}>{outcome.status === 'completed' ? say('Confirm this job is completed', 'இந்தப் பணி முடிந்ததை உறுதிப்படுத்தவும்') : outcome.status === 'rescheduled' ? say('Reschedule visit', 'வருகை நேரத்தை மாற்றவும்') : say('Why couldn’t you complete this job?', 'இந்தப் பணியை ஏன் முடிக்க முடியவில்லை?')}</strong>
        {outcome.status === 'rescheduled' ? <>
          <div className="technician-quick-choices" role="group" aria-label={say('Visit day', 'வருகை நாள்')}>
            {[[today, say('Today', 'இன்று')], [tomorrow, say('Tomorrow', 'நாளை')]].map(([date, label]) =>
              <button key={date} type="button" aria-pressed={visitDate === date} disabled={!!accepting} onClick={() => {
                setVisitDate(date);
                if (visitTimestamp(date, visitTime).getTime() <= Date.now()) setVisitTime('');
              }}>{label}</button>)}
          </div>
          <div className="technician-quick-choices" role="group" aria-label={say('Visit time (IST)', 'வருகை நேரம் (இந்திய நேரம்)')}>
            {quickVisitTimes.map(time => {
              const timestamp = visitTimestamp(visitDate, time);
              return <button key={time} type="button" aria-pressed={visitTime === time} disabled={!!accepting || !visitDate || timestamp.getTime() <= Date.now()} onClick={() => setVisitTime(time)}>
                {new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }).format(visitTimestamp(today, time))}
              </button>;
            })}
          </div>
          <details className="technician-optional-fields">
            <summary>{say('Choose another date or time', 'வேறு நாள் அல்லது நேரம்')}</summary>
            <div className="technician-reschedule-fields">
              <label>{say('Visit date', 'வருகை தேதி')}<input name="visitDate" type="date" min={today} value={visitDate} onChange={event => setVisitDate(event.target.value)} disabled={!!accepting} /></label>
              <label>{say('Visit time (IST)', 'வருகை நேரம் (இந்திய நேரம்)')}<input name="visitTime" type="time" value={visitTime} onChange={event => setVisitTime(event.target.value)} disabled={!!accepting} /></label>
            </div>
          </details>
          {hasValidVisit && <p className="technician-visit-schedule"><Calendar size={16} aria-hidden="true" />{scheduleLabel(plannedVisit.toISOString())}</p>}
        </> : <>
          {outcome.status === 'cancelled' && <div className="technician-quick-choices technician-reason-choices" role="group" aria-label={say('Reason', 'காரணம்')}>
            {(Object.keys(unsuccessfulVisitReasons) as UnsuccessfulVisitReason[]).map(reason =>
              <button key={reason} type="button" aria-pressed={visitReason === reason} disabled={!!accepting} onClick={() => setVisitReason(reason)}>{unsuccessfulVisitReasons[reason][lang]}</button>)}
          </div>}
          {outcome.status === 'cancelled' && visitReason === 'other'
            ? <label>{say('Describe the reason', 'காரணத்தை விவரிக்கவும்')}
              <textarea required minLength={5} maxLength={450} rows={3} value={outcomeNote} onChange={event => setOutcomeNote(event.target.value)} disabled={!!accepting} />
            </label>
            : (outcome.status === 'completed' || visitReason) && <details className="technician-optional-fields">
              <summary>{say('Add a note (optional)', 'குறிப்பு சேர் (விருப்பம்)')}</summary>
              <textarea aria-label={say('Note', 'குறிப்பு')} maxLength={outcome.status === 'cancelled' ? 450 : 500} rows={2} value={outcomeNote} onChange={event => setOutcomeNote(event.target.value)} disabled={!!accepting} />
            </details>}
        </>}
        {outcomeError && <p role="alert" className="technician-postal-warning">{outcomeError}</p>}
        <div className="technician-actions">
          <button className={`technician-primary${outcome.status === 'cancelled' ? ' technician-confirm-cancellation' : ''}`} disabled={!!accepting || (outcome.status === 'cancelled' && !visitReason) || (outcome.status === 'rescheduled' && !hasValidVisit)} type="submit">
            {accepting ? say('Saving…', 'சேமிக்கிறது…') : outcome.status === 'completed' ? say('Confirm completed', 'முடிவை உறுதி செய்') : outcome.status === 'rescheduled' ? say('Save new visit', 'நேரத்தைச் சேமி') : say('Confirm cancellation', 'பணியை ரத்து செய்')}
          </button>
          <button type="button" disabled={!!accepting} onClick={closeOutcome}>{say('Go back', 'திரும்பு')}</button>
        </div>
      </form>}</div>
      </div></article>;
  };
  const sections = [
    { mode: 'open', label: say('Available', 'புதிய பணிகள்'), nav: say('Jobs', 'புதிய பணிகள்'), icon: Wrench },
    { mode: 'mine', label: say('My Jobs', 'என் பணிகள்'), nav: say('My Jobs', 'என் பணிகள்'), icon: Briefcase },
    { mode: 'completed', label: say('Done', 'முடிந்தது'), nav: say('History', 'வரலாறு'), icon: History },
  ] as const;

  return <div className="technician-dashboard" lang={lang}>
    <header className="technician-dashboard-header">
      <div className="technician-dashboard-header-inner">
        <Link to="/technician/jobs" onClick={() => {
          if (counts.mine && !accepting) chooseMode(preferredJobMode(counts.mine));
        }} className="technician-dashboard-brand">
          <Wrench size={20} aria-hidden="true" />{say('DTH Technician', 'DTH தொழில்நுட்ப நிபுணர்')}
        </Link>
        <div className="technician-dashboard-header-tools">
          <div className="technician-dashboard-languages" role="group" aria-label={say('Language', 'மொழி')}>
            <button type="button" lang="ta" aria-pressed={lang === 'ta'} onClick={() => onLanguageChange('ta')}>தமிழ்</button>
            <button type="button" lang="en" aria-label="English" aria-pressed={lang === 'en'} onClick={() => onLanguageChange('en')}>EN</button>
          </div>
          <details className="technician-dashboard-menu" onKeyDown={event => {
            if (event.key !== 'Escape' || !event.currentTarget.open) return;
            event.currentTarget.open = false;
            event.currentTarget.querySelector('summary')?.focus();
          }}>
            <summary aria-label={say('Menu', 'பட்டி')}><Menu size={23} aria-hidden="true" /></summary>
            <nav aria-label={say('Technician menu', 'தொழில்நுட்ப நிபுணர் பட்டி')}>
              <InstallApp lang={lang} role="technician" />
              <Link to="/technician/signup">{say('Technician profile', 'சுயவிவரம்')}</Link>
              <Link to="/help" reloadDocument>{say('Get help', 'உதவி பெறவும்')}</Link>
              <Link to="/" reloadDocument>{say('DTH Tamizhan home', 'DTH தமிழன் முகப்பு')}</Link>
              {user && <button type="button" onClick={event => {
                const menu = event.currentTarget.closest('details');
                if (menu) menu.open = false;
                onSignOut();
              }}>{say('Sign out', 'வெளியேறவும்')}</button>}
            </nav>
          </details>
        </div>
      </div>
    </header>
    <section className={`technician-page technician-jobs${selectedJob ? ' technician-showing-details' : ''}`}>
      <div className="technician-dashboard-content">
      {selectedJob ? jobDetails(selectedJob) : <>
      <div className="technician-dashboard-intro">
        <div>
          <h1>{user ? (name ? say(`Vanakkam, ${name}!`, `வணக்கம், ${name}!`) : say('Vanakkam!', 'வணக்கம்!')) : say('Technician dashboard', 'தொழில்நுட்ப நிபுணர் முகப்பு')}</h1>
          {active && !error && <span className="technician-dashboard-active">{say('Active', 'செயலில் உள்ளது')}</span>}
        </div>
        {user && <button className="technician-dashboard-refresh" type="button" disabled={busy || !!accepting} aria-label={say('Refresh jobs', 'பணிகளைப் புதுப்பிக்கவும்')} title={say('Refresh jobs', 'பணிகளைப் புதுப்பிக்கவும்')} onClick={() => {
          setCountRefresh({ skipMode: mode ?? undefined });
          void load();
        }}><ArrowClockwise size={21} aria-hidden="true" /></button>}
      </div>
    {!user ? <div className="technician-card technician-welcome"><p>{say('Sign in to view technician jobs.', 'பணிகளைப் பார்க்க உள்நுழையவும்.')}</p><button className="technician-primary" onClick={onOpenAuth}>{say('Sign in', 'உள்நுழைக')}</button></div> : <>
      <div className="technician-dashboard-counts" role="group" aria-label={say('Job list', 'பணிப் பட்டியல்')}>
        {sections.map(section => {
          const count = counts[section.mode];
          return <button key={section.mode} type="button" aria-pressed={mode === section.mode} disabled={!!accepting} onClick={() => chooseMode(section.mode)}>
            <span>{section.label}</span>
            <strong>{count ? `${count.count.toLocaleString(locale)}${count.hasMore ? '+' : ''}` : '—'}</strong>
          </button>;
        })}
      </div>
      {!!notifications.length && <div className="technician-postal-warning" role="status"><strong>{say(`${notifications.length} new service requests`, `${notifications.length} புதிய சேவைக் கோரிக்கைகள்`)}</strong><button type="button" className="technician-text-button" onClick={() => { notifications.forEach(row => seenNotifications.current.add(row.id)); setNotifications([]); if (mode === 'open') void load(); else chooseMode('open'); }}>{say('View requests', 'கோரிக்கைகளைப் பார்க்கவும்')}</button></div>}
      {notice && <p className="technician-notice" role="status">{notice}<button type="button" onClick={() => setNotice('')}>{say('Dismiss', 'மூடவும்')}</button></p>}
      {error && <p className="technician-postal-warning" role="alert">{error}</p>}
      {navigationError && <p className="technician-postal-warning" role="alert">{navigationError}</p>}
      {busy && <p role="status">{say('Loading jobs…', 'பணிகள் ஏற்றப்படுகின்றன…')}</p>}
      {!busy && !error && !jobs.length && <div className="technician-card technician-welcome"><MapPin size={28} aria-hidden="true" /><p>{mode === 'open'
        ? say('No open requests in your service areas right now.', 'தற்போது உங்கள் பகுதியில் புதிய கோரிக்கைகள் இல்லை.')
        : mode === 'completed'
          ? say('You have no completed jobs yet.', 'நீங்கள் இன்னும் எந்தப் பணியையும் முடிக்கவில்லை.')
          : say('You have no accepted jobs yet.', 'நீங்கள் இன்னும் பணிகளை ஏற்கவில்லை.')}</p></div>}
      <div className="technician-job-grid">{jobs.map(job => card(job))}</div>{cursor && <button className="technician-primary" disabled={busy} onClick={() => void load({ more: true })}>{say('Load more', 'மேலும் பார்க்க')}</button>}
      {canManageAlerts && <TechnicianPush uid={user.uid} lang={lang} />}
    </>}
      </>}
      </div>
      {user && (
      <nav className="technician-dashboard-dock" aria-label={say('Technician navigation', 'தொழில்நுட்ப நிபுணர் வழிசெலுத்தல்')}>
        <div>
          {sections.map(({ mode: key, nav, icon: Icon }) => <button key={key} type="button" aria-current={mode === key ? 'page' : undefined} disabled={!!accepting} onClick={() => chooseMode(key)}><Icon size={21} aria-hidden="true" />{nav}</button>)}
          <Link to="/technician/signup"><UserCircle size={22} aria-hidden="true" />{say('Me', 'சுயவிவரம்')}</Link>
        </div>
      </nav>
      )}
    </section>
  </div>;
}
