import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowClockwise, ArrowRight, ChatText, CheckCircle, Clock, PauseCircle, PencilSimple, Phone, ShieldCheck, Wrench } from '../lib/icons';
import type { Language, UserProfile } from '../types';
import { auth } from '../lib/firebase';
import type { TechnicianApplication } from '../lib/technicians';
import { markTechnicianReviewSeen, technicianApi } from '../lib/technicianApi';
import { BUSINESS_DETAILS } from '../lib/trustContent';
import { TechnicianApplicationForm } from './TechnicianApplicationForm';
import { TechnicianProfile } from './TechnicianProfile';
import './technician.css';

export function TechnicianSignup({ user, lang, onOpenAuth, onLanguageChange, onSignOut }: {
  user: UserProfile | null;
  lang: Language;
  onOpenAuth: () => void;
  onLanguageChange: (language: Language) => void;
  onSignOut: () => void;
}) {
  const say = (en: string, ta: string) => lang === 'ta' ? ta : en;
  const location = useLocation();
  const navigate = useNavigate();
  const startRequested = location.state?.startTechnicianRegistration === true;
  const [application, setApplication] = useState<TechnicianApplication | null>(null);
  const [loading, setLoading] = useState(!!user);
  const [started, setStarted] = useState(false);
  const [editing, setEditing] = useState(false);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState('');

  async function load(signal?: AbortSignal, manual = false) {
    if (!user) return;
    setLoading(true);
    setError('');
    setChecked(false);
    try {
      const result = await technicianApi('/api/technician/application', undefined, signal);
      if (!signal?.aborted) {
        setApplication(result.application);
        setChecked(manual);
      }
    } catch (failure) {
      if (!signal?.aborted) setError(say(failure instanceof Error ? failure.message : 'Could not load your application. Try again.', 'விண்ணப்பத்தை ஏற்ற முடியவில்லை. மீண்டும் முயலவும்.'));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [user?.uid]);

  useEffect(() => {
    if (user?.uid && application?.reviewedAt && application.status !== 'pending') {
      markTechnicianReviewSeen(user.uid, application.reviewedAt);
    }
  }, [user?.uid, application?.reviewedAt, application?.status]);

  useEffect(() => {
    if (!startRequested || !user || loading || error) return;
    if (!application) setStarted(true);
    navigate(location, { replace: true, state: { ...location.state, startTechnicianRegistration: false } });
  }, [startRequested, user, loading, error, application, location, navigate]);

  if (application?.status === 'approved') {
    return user ? <TechnicianProfile application={application} lang={lang} onLanguageChange={onLanguageChange} onSignOut={onSignOut} onOpenAuth={onOpenAuth} onPhotoChange={photoAssetId => {
      setApplication(current => current && { ...current, photoAssetId });
    }} /> : null;
  }

  const isNewApplicant = !!user && !loading && !error && !application;
  const showChecklist = !user || (isNewApplicant && !started && !startRequested);
  const statusText = { pending: say('Awaiting approval', 'ஒப்புதலுக்குக் காத்திருக்கிறது'), rejected: say('Changes requested', 'திருத்தங்கள் தேவை'), suspended: say('Profile paused', 'சுயவிவரம் இடைநிறுத்தப்பட்டுள்ளது') };
  const showForm = user && !loading && !error && (editing || (isNewApplicant && (started || startRequested)));
  const showTracking = !!application && !editing;
  const requirements = [
    say('Mobile number', 'கைபேசி எண்'),
    say('Profile photo', 'சுயவிவரப் படம்'),
    say('Toolkit photo', 'கருவிகளின் புகைப்படம்'),
    say('Identity document, both sides', 'அடையாள ஆவணத்தின் இரு பக்கங்கள்'),
    say('3–10 service area PIN codes', '3–10 சேவைப் பகுதி அஞ்சல் குறியீடுகள்'),
  ];

  return <section className="technician-page technician-signup-page" lang={lang}>
    {showChecklist && <div className="technician-card technician-registration-intro">
      <header>
        <span className="technician-heading-icon"><Wrench size={26} aria-hidden="true" /></span>
        <h1>{say('Join DTH Tamizhan', 'DTH தமிழனில் இணையுங்கள்')}</h1>
        <p>{say('Receive DTH service requests in your selected areas.', 'நீங்கள் தேர்ந்தெடுத்த பகுதிகளில் DTH சேவைக் கோரிக்கைகளைப் பெறுங்கள்.')}</p>
      </header>
      <div>
        <h2>{say('Keep these ready', 'இவற்றைத் தயாராக வைத்திருங்கள்')}</h2>
        <ul>{requirements.map(requirement => <li key={requirement}><CheckCircle size={18} aria-hidden="true" />{requirement}</li>)}</ul>
      </div>
      <button type="button" className="technician-primary" onClick={() => {
        if (user) {
          setStarted(true);
          return;
        }
        navigate(location, { replace: true, state: { ...location.state, startTechnicianRegistration: true } });
        onOpenAuth();
      }}>
        {user ? say('Start registration', 'பதிவைத் தொடங்கு') : say('Sign in to continue', 'தொடர உள்நுழையவும்')}<ArrowRight size={20} aria-hidden="true" />
      </button>
    </div>}
    {!showForm && !showChecklist && !showTracking && <header className="technician-heading">
      <span className="technician-heading-icon"><Wrench size={26} aria-hidden="true" /></span>
      <h1>{application ? say('Application status', 'விண்ணப்ப நிலை') : say('Technician portal', 'தொழில்நுட்ப நிபுணர் தளம்')}</h1>
    </header>}
    {loading && !showTracking && <p role="status">{say('Loading your application…', 'விண்ணப்பம் ஏற்றப்படுகிறது…')}</p>}
    {error && !showTracking && <div><p className="technician-postal-warning" role="alert">{error}</p><button type="button" className="technician-primary" onClick={() => void load()}>{say('Retry', 'மீண்டும் முயல்க')}</button></div>}
    {application && showTracking && <section className="technician-card technician-application-tracker" aria-busy={loading}>
      <header>
        {application.status === 'pending' ? <CheckCircle size={42} className="technician-tracker-success" aria-hidden="true" />
          : application.status === 'rejected' ? <ChatText size={38} aria-hidden="true" /> : <PauseCircle size={38} aria-hidden="true" />}
        <h1>{application.status === 'pending' ? say('Application submitted', 'விண்ணப்பம் சமர்ப்பிக்கப்பட்டது') : statusText[application.status]}</h1>
        {application.status === 'pending' && <p>{say('Your registration is under review.', 'உங்கள் விண்ணப்பம் பரிசீலனையில் உள்ளது.')}</p>}
      </header>
      <ol className="technician-tracker-progress">
        {[
          { label: say('Profile completed', 'சுயவிவரம் நிறைவடைந்தது'), incomplete: say('Profile details needed', 'சுயவிவர விவரங்கள் தேவை'), complete: Boolean(application.name && application.phone) },
          { label: say('Service areas selected', 'சேவைப் பகுதிகள் தேர்ந்தெடுக்கப்பட்டன'), incomplete: say('Service areas needed', 'சேவைப் பகுதிகள் தேவை'), complete: application.pincodes.length >= 3 },
          { label: say('Documents uploaded', 'ஆவணங்கள் பதிவேற்றப்பட்டன'), incomplete: say('Documents needed', 'ஆவணங்கள் தேவை'), complete: Boolean(application.photoAssetId && application.toolkitAssetId && application.idFrontAssetId && application.idBackAssetId) },
        ].map(({ label, incomplete, complete }) => <li key={label}>
          {complete ? <CheckCircle size={21} aria-hidden="true" /> : <Clock size={21} aria-hidden="true" />}
          {complete ? label : incomplete}
        </li>)}
        <li aria-current="step"><Clock size={21} aria-hidden="true" /><strong>{statusText[application.status]}</strong></li>
      </ol>
      {application.status === 'pending' && <p>{say('We’ll show an update in the app when your application is reviewed.', 'விண்ணப்பம் பரிசீலிக்கப்பட்டதும் செயலியில் நிலைப் புதுப்பிப்பைக் காணலாம்.')}</p>}
      {application.reviewNote && <p className="technician-review-note"><ChatText size={18} aria-hidden="true" /><strong>{say('Review note: ', 'குறிப்பு: ')}</strong>{application.reviewNote}</p>}
      {error && <p className="technician-postal-warning" role="alert">{error}</p>}
      {checked && application.status === 'pending' && <p role="status">{say('Still awaiting approval.', 'இன்னும் ஒப்புதலுக்குக் காத்திருக்கிறது.')}</p>}
      <button type="button" className="technician-primary" disabled={loading} onClick={() => void load(undefined, true)}><ArrowClockwise size={19} aria-hidden="true" />{loading ? say('Checking…', 'சரிபார்க்கிறது…') : say('Check application status', 'விண்ணப்ப நிலையைப் பார்க்கவும்')}</button>
      <div className="technician-tracker-actions">
        <button type="button" disabled={loading} onClick={() => { setEditing(true); setError(''); }}><PencilSimple size={17} aria-hidden="true" />{say('Edit application', 'விண்ணப்பத்தைத் திருத்தவும்')}</button>
        {!application.phoneVerified && <button type="button" disabled={loading} onClick={onOpenAuth}><ShieldCheck size={17} aria-hidden="true" />{say('Verify phone', 'எண்ணைச் சரிபார்க்கவும்')}</button>}
      </div>
      <a className="technician-tracker-support" href={`tel:${BUSINESS_DETAILS.phone.replace(/[^+0-9]/g, '')}`}><Phone size={18} aria-hidden="true" />{say('Need help? Contact support', 'உதவி வேண்டுமா? ஆதரவைத் தொடர்புகொள்ளவும்')}</a>
    </section>}
    {showForm && <TechnicianApplicationForm
      user={user}
      application={application}
      verifiedPhone={auth?.currentUser?.uid === user.uid ? auth.currentUser.phoneNumber ?? undefined : undefined}
      lang={lang}
      onOpenAuth={onOpenAuth}
      onCancel={() => setEditing(false)}
      onSubmitted={saved => {
        setApplication(saved);
        setEditing(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }}
    />}
    {!isNewApplicant && <p className="technician-back"><Link to="/account">{say('Back to My Account', 'எனது கணக்கிற்குத் திரும்பு')}</Link></p>}
  </section>;
}
