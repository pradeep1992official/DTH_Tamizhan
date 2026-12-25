import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowClockwise, ArrowRight, ChatText, CheckCircle, Clock, MapPin, PauseCircle, PencilSimple, Phone, ShieldCheck, UserCircle, Wrench } from '../lib/icons';
import type { Language, UserProfile } from '../types';
import { auth } from '../lib/firebase';
import type { TechnicianApplication } from '../lib/technicians';
import { technicianApi } from '../lib/technicianApi';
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
  const [application, setApplication] = useState<TechnicianApplication | null>(null);
  const [loading, setLoading] = useState(!!user);
  const [started, setStarted] = useState(false);
  const [editing, setEditing] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  async function load(signal?: AbortSignal) {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const result = await technicianApi('/api/technician/application', undefined, signal);
      if (!signal?.aborted) setApplication(result.application);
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

  if (application?.status === 'approved') {
    return user ? <TechnicianProfile application={application} lang={lang} onLanguageChange={onLanguageChange} onSignOut={onSignOut} onOpenAuth={onOpenAuth} onPhotoChange={photoAssetId => {
      setApplication(current => current && { ...current, photoAssetId });
    }} /> : null;
  }

  const isNewApplicant = !!user && !loading && !error && !application;
  const showChecklist = isNewApplicant && !started;
  const statusText = { pending: say('Awaiting approval', 'ஒப்புதலுக்குக் காத்திருக்கிறது'), rejected: say('Changes requested', 'திருத்தங்கள் தேவை'), suspended: say('Profile paused', 'சுயவிவரம் இடைநிறுத்தப்பட்டுள்ளது') };
  const showForm = user && !loading && !error && (editing || (isNewApplicant && started));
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
      <button type="button" className="technician-primary" onClick={() => setStarted(true)}>
        {say('Start registration', 'பதிவைத் தொடங்கு')}<ArrowRight size={20} aria-hidden="true" />
      </button>
    </div>}
    {!showForm && !showChecklist && <header className="technician-heading">
      <span className="technician-heading-icon"><Wrench size={26} aria-hidden="true" /></span>
      <h1>{application ? say('Application status', 'விண்ணப்ப நிலை') : say('Technician portal', 'தொழில்நுட்ப நிபுணர் தளம்')}</h1>
    </header>}
    {!user && <div className="technician-card technician-welcome"><ShieldCheck size={36} aria-hidden="true" /><button type="button" className="technician-primary" onClick={onOpenAuth}>{say('Sign in to continue', 'தொடர உள்நுழையவும்')}<ArrowRight size={18} aria-hidden="true" /></button></div>}
    {loading && <p role="status">{say('Loading your application…', 'விண்ணப்பம் ஏற்றப்படுகிறது…')}</p>}
    {error && <div><p className="technician-postal-warning" role="alert">{error}</p><button type="button" className="technician-primary" onClick={() => void load()}>{say('Retry', 'மீண்டும் முயல்க')}</button></div>}
    {submitted && !editing && <p className="technician-notice" role="status">{say('Application sent for approval.', 'விண்ணப்பம் ஒப்புதலுக்கு அனுப்பப்பட்டது.')}</p>}
    {!loading && !error && application && !editing && <section className="technician-card technician-status" data-status={application.status}>
      <div className="technician-section-heading">
        {application.status === 'rejected' ? <ChatText size={24} aria-hidden="true" /> : application.status === 'suspended' ? <PauseCircle size={24} aria-hidden="true" /> : <Clock size={24} aria-hidden="true" />}
        <h2>{statusText[application.status]}</h2>
      </div>
      <dl className="technician-status-details">
        <div><dt><UserCircle size={17} aria-hidden="true" />{say('Name', 'பெயர்')}</dt><dd>{application.name}</dd></div>
        <div><dt><Phone size={17} aria-hidden="true" />{say('Phone', 'தொலைபேசி')}</dt><dd>{application.phone}<span className={`technician-phone-badge ${application.phoneVerified ? 'is-verified' : 'is-pending'}`}>{application.phoneVerified ? <CheckCircle size={16} aria-hidden="true" /> : <Clock size={16} aria-hidden="true" />}{application.phoneVerified ? say('Verified', 'சரிபார்க்கப்பட்டது') : say('Verification needed', 'சரிபார்ப்பு தேவை')}</span></dd></div>
        <div><dt><MapPin size={17} aria-hidden="true" />{say('Service PIN codes', 'சேவை அஞ்சல் குறியீடுகள்')}</dt><dd className="technician-status-pins">{application.pincodes.map(pin => <span key={pin}>{pin}</span>)}</dd></div>
      </dl>
      {application.reviewNote && <p className="technician-review-note"><ChatText size={18} aria-hidden="true" /><strong>{say('Review note: ', 'குறிப்பு: ')}</strong>{application.reviewNote}</p>}
      <div className="technician-actions">
        <button type="button" className="technician-primary" onClick={() => { setEditing(true); setSubmitted(false); }}><PencilSimple size={17} aria-hidden="true" />{say('Edit application', 'விண்ணப்பத்தைத் திருத்தவும்')}</button>
        {!application.phoneVerified && <button type="button" onClick={onOpenAuth}><ShieldCheck size={17} aria-hidden="true" />{say('Verify phone', 'எண்ணைச் சரிபார்க்கவும்')}</button>}
        <button type="button" onClick={() => void load()}><ArrowClockwise size={17} aria-hidden="true" />{say('Refresh status', 'நிலையைப் புதுப்பிக்கவும்')}</button>
      </div>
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
        setSubmitted(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }}
    />}
    {!isNewApplicant && <p className="technician-back"><Link to="/account">{say('Back to My Account', 'எனது கணக்கிற்குத் திரும்பு')}</Link></p>}
  </section>;
}
