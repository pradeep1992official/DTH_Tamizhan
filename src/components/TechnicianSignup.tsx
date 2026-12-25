import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Wrench, MapPin, IdentificationCard, ShieldCheck, Clock, CheckCircle, UploadSimple, X, ArrowRight, UserCircle, Phone, PencilSimple, ArrowClockwise, ChatText, PauseCircle, WarningCircle } from '../lib/icons';
import type { Language, UserProfile } from '../types';
import { auth } from '../lib/firebase';
import { technicianApplicationSchema, technicianIdTypes, technicianPhoneVerified, type TechnicianApplication } from '../lib/technicians';
import { technicianApi, uploadTechnicianAsset, downloadTechnicianAsset } from '../lib/technicianApi';
import './technician.css';
import { TechnicianServiceAreas } from './TechnicianServiceAreas';
import { InstallApp } from './InstallApp';
import { TechnicianProfile } from './TechnicianProfile';
import { serviceAreaIssue, type TechnicianServiceArea } from '../lib/technicianServiceAreas';

const technicianIdTypesTamil: Record<typeof technicianIdTypes[number], string> = {
  'Driving licence': 'ஓட்டுநர் உரிமம்',
  'Voter ID': 'வாக்காளர் அட்டை',
  Passport: 'கடவுச்சீட்டு',
  'Aadhaar (last 4 digits)': 'ஆதார் (கடைசி 4 இலக்கங்கள்)',
};

export function TechnicianSignup({ user, lang, onOpenAuth, onLanguageChange, onSignOut }: {
  user: UserProfile | null;
  lang: Language;
  onOpenAuth: () => void;
  onLanguageChange: (language: Language) => void;
  onSignOut: () => void;
}) {
  const ta = lang === 'ta'; const say = (en: string, tamil: string) => ta ? tamil : en;
  const [application, setApplication] = useState<TechnicianApplication | null>(null); const [loading, setLoading] = useState(!!user); const [busy, setBusy] = useState(false); const [editing, setEditing] = useState(false); const [notice, setNotice] = useState(''); const [loadFailed, setLoadFailed] = useState(false);
  const [draft, setDraft] = useState({ name: user?.displayName ?? '', phone: user?.phoneNumber?.replace(/^\+91/, '') ?? '', city: '', experienceYears: 0, bio: '', idType: technicianIdTypes[0] as string, idName: user?.displayName ?? '', idNumber: '', idFrontAssetId: '', idBackAssetId: '', photoAssetId: '', toolkitAssetId: '', skills: [] as string[], pincodes: [] as string[], consent: false });
  const [pinInput, setPinInput] = useState('');
  useEffect(() => {
    if (notice !== say('Application submitted. Your profile will go live only after approval.', 'விண்ணப்பம் சமர்ப்பிக்கப்பட்டது. ஒப்புதலுக்குப் பிறகே செயல்படுத்தப்படும்.')) return;
    const timer = setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(timer);
  }, [notice, lang]);
  const [pinError, setPinError] = useState('');
  const pinWarning = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (pinError) pinWarning.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [pinError]);
  function useApplication(value: TechnicianApplication | null) { setApplication(value); if (value) setDraft({ ...value, idFrontAssetId: value.idFrontAssetId ?? '', idBackAssetId: value.idBackAssetId ?? '', photoAssetId: value.photoAssetId ?? '', toolkitAssetId: value.toolkitAssetId ?? '' }); }
  async function load(signal?: AbortSignal) {
    if (!user) return; setLoading(true); setLoadFailed(false);
    try { const result = await technicianApi('/api/technician/application', undefined, signal); if (!signal?.aborted) useApplication(result.application); }
    catch (error) { if (!signal?.aborted) { setLoadFailed(true); setNotice(error instanceof Error ? error.message : say('Please retry.', 'மீண்டும் முயல்க.')); } }
    finally { if (!signal?.aborted) setLoading(false); }
  }
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [user?.uid]);
  const change = (key: string, value: unknown) => setDraft(current => ({ ...current, [key]: value }));
  async function addPins() {
    if (busy) return;
    const incoming = pinInput.split(/[\s,;]+/).filter(Boolean);
    if (!incoming.length) { setPinError(say('Enter a PIN code to add.', 'சேர்க்க அஞ்சல் குறியீட்டை உள்ளிடவும்.')); return; }
    const seen = new Set(draft.pincodes);
    const duplicates = new Set<string>();
    for (const pin of incoming) { if (seen.has(pin)) duplicates.add(pin); seen.add(pin); }
    if (duplicates.size) { setPinError(say(`Already added or repeated: ${[...duplicates].join(', ')}. Enter unique PIN codes.`, `ஏற்கனவே சேர்க்கப்பட்டது அல்லது மீண்டும் உள்ளிடப்பட்டது: ${[...duplicates].join(', ')}. தனித்துவமான அஞ்சல் குறியீடுகளை உள்ளிடவும்.`)); return; }
    const pins = [...draft.pincodes, ...incoming];
    if (incoming.some(pin => !/^[1-9]\d{5}$/.test(pin)) || pins.length > 10) { setPinError(say('Enter valid 6-digit PIN codes, up to 10 in total.', '6 இலக்க அஞ்சல் குறியீடுகளை உள்ளிடவும். அதிகபட்சம் 10.')); return; }
    setBusy(true); setPinError(''); setNotice('');
    try {
      const areas = await Promise.all(pins.map(pin => technicianApi(`/api/technician/pincodes/${pin}`).then(result => result.area as TechnicianServiceArea)));
      const issue = serviceAreaIssue(areas); if (issue) throw new Error(issue);
      change('pincodes', pins); setPinInput('');
    } catch (error) { setPinError(error instanceof Error ? error.message : 'PIN code validation failed.'); }
    finally { setBusy(false); }
  }
  async function upload(file: File | undefined, kind: 'identity-front' | 'identity-back' | 'profile' | 'toolkit') {
    if (!file || busy) return; setBusy(true); setNotice('');
    try { change(kind === 'identity-front' ? 'idFrontAssetId' : kind === 'identity-back' ? 'idBackAssetId' : kind === 'toolkit' ? 'toolkitAssetId' : 'photoAssetId', await uploadTechnicianAsset(file, kind)); }
    catch (error) { setNotice(error instanceof Error ? error.message : say('Upload failed.', 'பதிவேற்றம் தோல்வி.')); } finally { setBusy(false); }
  }
  const verified = technicianPhoneVerified(draft.phone, auth?.currentUser?.phoneNumber ?? undefined);
  if (application?.status === 'approved') {
    return user ? <TechnicianProfile application={application} lang={lang} onLanguageChange={onLanguageChange} onSignOut={onSignOut} onOpenAuth={onOpenAuth} onPhotoChange={photoAssetId => {
      setApplication(current => current && { ...current, photoAssetId });
    }} /> : null;
  }
  const isNewApplicant = !!user && !loading && !loadFailed && !application;
  const statusText = { pending: say('Awaiting approval', 'ஒப்புதலுக்குக் காத்திருக்கிறது'), rejected: say('Changes requested', 'திருத்தங்கள் தேவை'), suspended: say('Profile paused', 'சுயவிவரம் இடைநிறுத்தப்பட்டுள்ளது') };
  return <section className="technician-page" lang={lang}>
    <div className="technician-install"><InstallApp lang={lang} /></div>
    <header className="technician-heading">
      <span className="technician-heading-icon"><Wrench size={28} aria-hidden="true" /></span>
      <div>
        {isNewApplicant ? <>
          <h1>{say('Join as a technician', 'தொழில்நுட்ப நிபுணராக இணையவும்')}</h1>
          <p>{say('Build your profile, choose your service areas and submit for owner approval.', 'உங்கள் விவரங்கள் மற்றும் சேவைப் பகுதிகளைச் சமர்ப்பித்து ஒப்புதல் பெறவும்.')}</p>
        </> : <h1>{application
          ? editing ? say('Edit technician application', 'தொழில்நுட்ப நிபுணர் விண்ணப்பத்தைத் திருத்தவும்') : say('Application status', 'விண்ணப்ப நிலை')
          : say('Technician portal', 'தொழில்நுட்ப நிபுணர் தளம்')}</h1>}
      </div>
    </header>
    {!user ? <div className="technician-card technician-welcome"><ShieldCheck size={36} aria-hidden="true" /><button className="technician-primary" onClick={onOpenAuth}>{say('Sign in to continue', 'தொடர உள்நுழையவும்')}<ArrowRight size={18} aria-hidden="true" /></button></div> : <>
      {loading && <p role="status">{say('Loading your application…', 'விண்ணப்பம் ஏற்றப்படுகிறது…')}</p>}
      {notice && <div className="technician-notice technician-dismissible-notice" role="status"><span>{notice}</span><button type="button" aria-label={say('Dismiss notification', 'அறிவிப்பை மூடு')} title={say('Dismiss', 'மூடு')} onClick={() => setNotice('')}><X size={18} aria-hidden="true" /></button></div>}
      {loadFailed && <button type="button" className="technician-primary" onClick={() => void load()}>{say('Retry', 'மீண்டும் முயல்க')}</button>}
      {!loading && !loadFailed && application && !editing && <section className="technician-card technician-status" data-status={application.status}><div className="technician-section-heading">{application.status === 'rejected' ? <ChatText size={24} aria-hidden="true" /> : application.status === 'suspended' ? <PauseCircle size={24} aria-hidden="true" /> : <Clock size={24} aria-hidden="true" />}<h2>{statusText[application.status]}</h2></div><p>{say('Your profile stays inactive until the owner completes verification and approves it.', 'சரிபார்ப்பு மற்றும் உரிமையாளர் ஒப்புதல் பெறும் வரை செயல்படுத்தப்படாது.')}</p>
        <dl className="technician-status-details"><div><dt><UserCircle size={17} aria-hidden="true" />{say('Name', 'பெயர்')}</dt><dd>{application.name}</dd></div><div><dt><Phone size={17} aria-hidden="true" />{say('Phone', 'தொலைபேசி')}</dt><dd>{application.phone}<span className={`technician-phone-badge ${application.phoneVerified ? 'is-verified' : 'is-pending'}`}>{application.phoneVerified ? <CheckCircle size={16} weight="duotone" aria-hidden="true" /> : <Clock size={16} aria-hidden="true" />}{application.phoneVerified ? say('Verified', 'சரிபார்க்கப்பட்டது') : say('Verification needed', 'சரிபார்ப்பு தேவை')}</span></dd></div><div><dt><MapPin size={17} aria-hidden="true" />{say('Service PIN codes', 'சேவை அஞ்சல் குறியீடுகள்')}</dt><dd className="technician-status-pins">{application.pincodes.map(pin => <span key={pin}>{pin}</span>)}</dd></div></dl>
        {application.reviewNote && <p className="technician-review-note"><ChatText size={18} aria-hidden="true" /><strong>{say('Review note: ', 'குறிப்பு: ')}</strong>{application.reviewNote}</p>}
        <div className="technician-actions"><button className="technician-primary" onClick={() => { setEditing(true); change('consent', false); }}><PencilSimple size={17} aria-hidden="true" />{say('Edit application', 'விண்ணப்பத்தைத் திருத்தவும்')}</button>{!application.phoneVerified && <button type="button" onClick={onOpenAuth}><ShieldCheck size={17} aria-hidden="true" />{say('Verify phone in sign-in methods', 'உள்நுழைவு முறைகளில் தொலைபேசியைச் சரிபார்க்கவும்')}</button>}<button type="button" onClick={() => void load()}><ArrowClockwise size={17} aria-hidden="true" />{say('Refresh status', 'நிலையைப் புதுப்பிக்கவும்')}</button></div>
      </section>}
      {!loading && !loadFailed && (!application || editing) && <form className="technician-form" onSubmit={async event => {
        event.preventDefault(); if (busy) return;
        const pincodes = [...draft.pincodes, ...pinInput.split(/[\s,;]+/).filter(Boolean)];
        const repeated = [...new Set(pincodes.filter((pin, index) => pincodes.indexOf(pin) !== index))];
        if (repeated.length) { setNotice(''); setPinError(say(`Already added or repeated: ${repeated.join(', ')}. Enter unique PIN codes.`, `ஏற்கனவே சேர்க்கப்பட்டது அல்லது மீண்டும் உள்ளிடப்பட்டது: ${repeated.join(', ')}. தனித்துவமான அஞ்சல் குறியீடுகளை உள்ளிடவும்.`)); return; }
        // Only editable application fields are sent; workflow fields are server-owned.
        const { name, phone, city, experienceYears, bio, idType, idName, idNumber, idFrontAssetId, idBackAssetId, photoAssetId, toolkitAssetId, skills, consent } = draft;
        const input = technicianApplicationSchema.safeParse({ name, phone, city, experienceYears, bio, idType, idName, idNumber, idFrontAssetId, idBackAssetId, photoAssetId, toolkitAssetId, skills, consent, pincodes });
        if (!input.success) { const pinIssue = input.error.issues.find(issue => issue.path[0] === 'pincodes'); if (pinIssue) { setPinError(pinIssue.message); setNotice(''); } else setNotice(input.error.issues[0].message); return; }
        setBusy(true); setPinError(''); setNotice('');
        try {
          const areas = await Promise.all(pincodes.map(pin => technicianApi(`/api/technician/pincodes/${pin}`).then(result => result.area as TechnicianServiceArea)));
          const issue = serviceAreaIssue(areas); if (issue) throw new Error(issue);
        } catch (error) { setPinError(error instanceof Error ? error.message : 'PIN code validation failed.'); setBusy(false); return; }
        try { const result = await technicianApi('/api/technician/application', input.data); useApplication(result.application); setEditing(false); setPinInput(''); setNotice(say('Application submitted. Your profile will go live only after approval.', 'விண்ணப்பம் சமர்ப்பிக்கப்பட்டது. ஒப்புதலுக்குப் பிறகே செயல்படுத்தப்படும்.')); window.scrollTo({ top: 0, behavior: 'smooth' }); }
        catch (error) { setNotice(error instanceof Error ? error.message : 'Please retry.'); } finally { setBusy(false); }
      }}><fieldset disabled={busy}>
        <section className="technician-card"><h2 className="technician-section-heading"><UserCircle size={22} aria-hidden="true" />{say('Your profile', 'உங்கள் சுயவிவரம்')}</h2><div className="technician-fields">
          <label>{say('Full name', 'முழுப் பெயர்')}<input required minLength={2} maxLength={100} autoComplete="name" value={draft.name} onChange={e => change('name', e.target.value)} /></label>
          <label>{say('Mobile number', 'கைபேசி எண்')}<div className={`technician-phone-input${verified ? ' is-verified' : ''}`}><span>+91</span><input required type="tel" inputMode="numeric" autoComplete="tel-national" pattern="[6-9][0-9]{9}" maxLength={10} placeholder="98765 43210" value={draft.phone} onChange={e => change('phone', e.target.value.replace(/\D/g, ''))} /></div><div className="technician-phone-status"><span className={`technician-phone-badge ${verified ? 'is-verified' : 'is-pending'}`} role="status">{verified ? <CheckCircle size={16} weight="duotone" aria-hidden="true" /> : <Clock size={16} aria-hidden="true" />}{verified ? say('Phone verified', 'தொலைபேசி சரிபார்க்கப்பட்டது') : say('Verify before approval', 'ஒப்புதலுக்கு முன் சரிபார்க்கவும்')}</span>{!verified && <button className="technician-verify-button" type="button" onClick={onOpenAuth}><ShieldCheck size={14} aria-hidden="true" />{say('Verify phone', 'தொலைபேசியைச் சரிபார்க்கவும்')}</button>}</div></label>
          <label>{say('Base city / town', 'நகரம் / ஊர்')}<input required minLength={2} maxLength={100} autoComplete="address-level2" value={draft.city} onChange={e => change('city', e.target.value)} /></label>
          <label>{say('Years of experience', 'அனுபவம் (ஆண்டுகள்)')}<input required type="number" min={0} max={60} value={draft.experienceYears} onChange={e => change('experienceYears', Number(e.target.value))} /></label>
          <div className="technician-upload"><label><span className="technician-upload-title"><UserCircle size={18} aria-hidden="true" />{say('Profile photo', 'சுயவிவரப் படம்')} *</span><small>{say('Upload a clear photo of yourself.', 'உங்கள் தெளிவான புகைப்படத்தைப் பதிவேற்றவும்.')}</small><input key={draft.photoAssetId || 'empty-profile'} type="file" required={!draft.photoAssetId} accept="image/jpeg,image/png" onChange={e => void upload(e.target.files?.[0], 'profile')} /></label><div className="technician-upload-status"><small>{draft.photoAssetId ? say('Photo uploaded', 'படம் பதிவேற்றப்பட்டது') : 'JPG / PNG · 2 MB'}</small>{draft.photoAssetId && <button type="button" className="technician-remove-upload" onClick={() => change('photoAssetId', '')}><X size={14} aria-hidden="true" />{say('Remove photo', 'படத்தை நீக்கு')}</button>}</div></div>
          <div className="technician-upload"><label><span className="technician-upload-title"><Wrench size={18} aria-hidden="true" />{say('Toolkit photo', 'கருவித் தொகுப்பு புகைப்படம்')} *</span><small>{say('Show the tools you use for DTH installation and service.', 'DTH நிறுவல் மற்றும் சேவைக்குப் பயன்படுத்தும் கருவிகளைக் காட்டவும்.')}</small><input key={draft.toolkitAssetId || 'empty-toolkit'} type="file" required={!draft.toolkitAssetId} accept="image/jpeg,image/png" onChange={e => void upload(e.target.files?.[0], 'toolkit')} /></label><div className="technician-upload-status"><small>{draft.toolkitAssetId ? say('Toolkit photo uploaded', 'கருவிகளின் படம் பதிவேற்றப்பட்டது') : 'JPG / PNG · 5 MB'}</small>{draft.toolkitAssetId && <button type="button" className="technician-remove-upload" onClick={() => change('toolkitAssetId', '')}><X size={14} aria-hidden="true" />{say('Remove photo', 'படத்தை நீக்கு')}</button>}</div></div>
        </div></section>
        <section className="technician-card"><h2 className="technician-section-heading"><MapPin size={22} aria-hidden="true" />{say('Service areas', 'சேவைப் பகுதிகள்')}<span>{draft.pincodes.length}/10</span></h2><p>{say('Add 3–10 PIN codes where you can provide service.', 'நீங்கள் சேவை வழங்கும் 3–10 அஞ்சல் குறியீடுகளைச் சேர்க்கவும்.')}</p><p className="technician-postal-help">{say('Enter your base PIN first. All other PIN codes must be in the same district or a directly neighbouring district.', 'முதன்மை அஞ்சல் குறியீட்டை முதலில் உள்ளிடவும். மற்ற குறியீடுகள் அதே மாவட்டத்திலோ நேரடியாக அடுத்துள்ள மாவட்டத்திலோ இருக்க வேண்டும்.')}</p><label>{say('Service PIN codes', 'சேவை அஞ்சல் குறியீடுகள்')}<div className="technician-pin-entry"><input value={pinInput} aria-invalid={!!pinError} aria-describedby={pinError ? 'technician-pin-error' : undefined} inputMode="numeric" maxLength={80} placeholder="600001, 600002, 600003" onChange={e => { setPinInput(e.target.value); setPinError(''); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addPins(); } }} /><button type="button" onClick={addPins}>{say('Add', 'சேர்')}</button></div></label>{pinError && <p ref={pinWarning} id="technician-pin-error" className="technician-postal-warning" role="alert"><WarningCircle size={19} aria-hidden="true" />{pinError}</p>}<div className="technician-pin-chips">{draft.pincodes.map(pin => <span key={pin}>{pin}<button type="button" aria-label={`${say('Remove', 'நீக்கு')} ${pin}`} onClick={() => { change('pincodes', draft.pincodes.filter(p => p !== pin)); setPinError(''); }}><X size={14} aria-hidden="true" /></button></span>)}</div><TechnicianServiceAreas pins={draft.pincodes} lang={lang} /></section>
        <section className="technician-card"><h2 className="technician-section-heading"><IdentificationCard size={22} aria-hidden="true" />{say('Identity verification', 'அடையாளச் சரிபார்ப்பு')}</h2><p>{say('Your ID is private and available only to you and the owner reviewing your application.', 'உங்கள் அடையாள ஆவணத்தை நீங்களும் உரிமையாளரும் மட்டுமே பார்க்க முடியும்.')}</p><div className="technician-fields">
          <label>{say('ID type', 'அடையாள ஆவண வகை')}<select value={draft.idType} onChange={e => { change('idType', e.target.value); change('idNumber', ''); }}>{technicianIdTypes.map(type => <option key={type} value={type}>{say(type, technicianIdTypesTamil[type])}</option>)}</select></label>
          <label>{draft.idType === 'Aadhaar (last 4 digits)' ? say('Last 4 digits only', 'கடைசி 4 இலக்கங்கள் மட்டும்') : say('ID number', 'அடையாள எண்')}<input required minLength={4} maxLength={draft.idType === 'Aadhaar (last 4 digits)' ? 4 : 30} value={draft.idNumber} onChange={e => change('idNumber', e.target.value.toUpperCase())} autoComplete="off" /></label>
          <label className="technician-wide">{say('Name on ID', 'ஆவணத்தில் உள்ள பெயர்')}<input required minLength={2} maxLength={100} value={draft.idName} onChange={e => change('idName', e.target.value)} /></label>
          {([{ side: 'front', field: 'idFrontAssetId', kind: 'identity-front' }, { side: 'back', field: 'idBackAssetId', kind: 'identity-back' }] as const).map(({ side, field, kind }) => <div className="technician-upload" key={side}><label><span className="technician-upload-title"><IdentificationCard size={18} aria-hidden="true" />{side === 'front' ? say('ID front', 'அடையாள அட்டை முன்பக்கம்') : say('ID back', 'அடையாள அட்டை பின்பக்கம்')} *</span><small>{side === 'front' ? say('Upload the front side of your ID.', 'அடையாள அட்டையின் முன்பக்கத்தைப் பதிவேற்றவும்.') : say('Upload the back side of your ID.', 'அடையாள அட்டையின் பின்பக்கத்தைப் பதிவேற்றவும்.')}</small><input key={draft[field] || `empty-${side}`} type="file" required={!draft[field]} accept="image/jpeg,image/png,application/pdf" onChange={e => void upload(e.target.files?.[0], kind)} /></label><div className="technician-upload-status"><small>{draft[field] ? say('Document uploaded', 'ஆவணம் பதிவேற்றப்பட்டது') : 'JPG / PNG / PDF · 5 MB'}</small>{draft[field] && <button type="button" className="technician-remove-upload" aria-label={side === 'front' ? say('Remove ID front', 'முன்பக்கத்தை நீக்கு') : say('Remove ID back', 'பின்பக்கத்தை நீக்கு')} onClick={() => change(field, '')}><X size={14} aria-hidden="true" />{say('Remove', 'நீக்கு')}</button>}</div>{draft[field] && <button type="button" className="technician-text-button" onClick={() => void downloadTechnicianAsset(draft[field]).catch(e => setNotice(e.message))}>{say('View uploaded file', 'பதிவேற்றிய ஆவணத்தைப் பார்')}</button>}</div>)}
          {draft.idType === 'Aadhaar (last 4 digits)' && <small className="technician-wide">{say('Upload masked Aadhaar copies showing only the last 4 digits.', 'கடைசி 4 இலக்கங்கள் மட்டும் தெரியும் மறைக்கப்பட்ட ஆதார் நகல்களைப் பதிவேற்றவும்.')}</small>}
        </div></section>
        <section className="technician-card"><label className="technician-consent"><input type="checkbox" required checked={draft.consent} onChange={e => change('consent', e.target.checked)} /><span>{say('I confirm these details are correct and consent to identity and profile verification.', 'எனது விவரங்கள் சரியானவை என்றும் அடையாளச் சரிபார்ப்பிற்கு ஒப்புதல் அளிக்கிறேன் என்றும் உறுதிப்படுத்துகிறேன்.')}</span></label>{isNewApplicant && <p className="technician-submit-note"><ShieldCheck size={16} aria-hidden="true" />{say('Your profile goes live only after owner approval.', 'உரிமையாளரின் ஒப்புதலுக்குப் பிறகே செயல்படுத்தப்படும்.')}</p>}<div className="technician-actions"><button className="technician-primary" type="submit">{busy ? say('Saving…', 'சேமிக்கிறது…') : application ? say('Submit changes for review', 'மாற்றங்களை மறு ஆய்வுக்குச் சமர்ப்பிக்கவும்') : say('Submit for approval', 'ஒப்புதலுக்குச் சமர்ப்பி')}<ArrowRight size={18} aria-hidden="true" /></button>{application && <button type="button" onClick={() => { useApplication(application); setPinInput(''); setEditing(false); setNotice(''); }}>{say('Cancel', 'ரத்து')}</button>}</div></section>
      </fieldset></form>}
    </>}
    <p className="technician-back"><Link to="/account">{say('Back to My Account', 'எனது கணக்கிற்குத் திரும்பு')}</Link></p>
  </section>;
}
