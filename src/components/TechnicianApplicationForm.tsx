import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, CheckCircle, IdentificationCard, MapPin, ShieldCheck, UploadSimple, UserCircle, Wrench, X } from '../lib/icons';
import { districtTamil } from '../lib/newConnectionBookingCopy';
import { downloadTechnicianAsset, technicianApi, uploadTechnicianAsset } from '../lib/technicianApi';
import { technicianApplicationSchema, technicianDraftSchema, technicianIdTypes, technicianPhoneVerified, type TechnicianApplication, type TechnicianDraft } from '../lib/technicians';
import { serviceAreaIssue, type TechnicianServiceArea } from '../lib/technicianServiceAreas';
import type { Language, UserProfile } from '../types';

const idTypesTamil: Record<typeof technicianIdTypes[number], string> = {
  'Driving licence': 'ஓட்டுநர் உரிமம்',
  'Voter ID': 'வாக்காளர் அட்டை',
  Passport: 'கடவுச்சீட்டு',
  'Aadhaar (last 4 digits)': 'ஆதார் (கடைசி 4 இலக்கங்கள்)',
};

const uploads = [
  { field: 'photoAssetId', kind: 'profile', icon: UserCircle, name: ['Your photo', 'உங்கள் புகைப்படம்'], help: ['Use a clear photo of your face.', 'உங்கள் முகம் தெளிவாகத் தெரியும் படம்.'] },
  { field: 'toolkitAssetId', kind: 'toolkit', icon: Wrench, name: ['Toolkit photo', 'கருவிகளின் படம்'], help: ['Show the tools you use for DTH work.', 'DTH பணிக்குப் பயன்படுத்தும் கருவிகளைக் காட்டவும்.'] },
  { field: 'idFrontAssetId', kind: 'identity-front', icon: IdentificationCard, name: ['ID front', 'அடையாள அட்டை முன்பக்கம்'], help: ['Include the whole front side.', 'முன்பக்கம் முழுவதும் தெரிய வேண்டும்.'] },
  { field: 'idBackAssetId', kind: 'identity-back', icon: IdentificationCard, name: ['ID back', 'அடையாள அட்டை பின்பக்கம்'], help: ['Include the whole back side.', 'பின்பக்கம் முழுவதும் தெரிய வேண்டும்.'] },
] as const;

type Fields = TechnicianDraft['fields'];
type Upload = typeof uploads[number];

function initialFields(user: UserProfile, application: TechnicianApplication | null, phone?: string): Fields {
  const name = application?.name ?? user.displayName ?? '';
  return {
    name,
    phone: application?.phone ?? (phone ?? user.phoneNumber ?? '').replace(/^\+91/, '').replace(/\D/g, '').slice(0, 10),
    city: application?.city ?? '',
    experienceYears: application?.experienceYears ?? 0,
    bio: application?.bio ?? '',
    skills: application?.skills ?? [],
    pincodes: application?.pincodes ?? [],
    idType: application?.idType ?? technicianIdTypes[0],
    idName: application?.idName ?? name,
    idNumber: application?.idNumber ?? '',
    idFrontAssetId: application?.idFrontAssetId ?? '',
    idBackAssetId: application?.idBackAssetId ?? '',
    photoAssetId: application?.photoAssetId ?? '',
    toolkitAssetId: application?.toolkitAssetId ?? '',
  };
}

export function TechnicianApplicationForm({ user, application, verifiedPhone, lang, onOpenAuth, onSubmitted, onCancel }: {
  user: UserProfile;
  application: TechnicianApplication | null;
  verifiedPhone?: string;
  lang: Language;
  onOpenAuth: () => void;
  onSubmitted: (application: TechnicianApplication) => void;
  onCancel: () => void;
}) {
  const ta = lang === 'ta';
  const say = (en: string, tamil: string) => ta ? tamil : en;
  const revision = application?.revision ?? 0;
  const [fields, setFields] = useState(() => initialFields(user, application, verifiedPhone));
  const [step, setStep] = useState(0);
  const [pinInput, setPinInput] = useState('');
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState<'pins' | 'draft' | 'submit' | Upload['kind'] | null>(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<'restored' | 'saved' | null>(null);
  const [areas, setAreas] = useState<Record<string, TechnicianServiceArea>>(
    () => Object.fromEntries((application?.serviceAreas ?? []).map(area => [area.pincode, area])),
  );
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const focusStep = useRef(false);
  const operation = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    technicianApi('/api/technician/application/draft', undefined, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      const parsed = technicianDraftSchema.safeParse(result.draft);
      if (!parsed.success || parsed.data.revision !== revision) return;
      setFields(parsed.data.fields);
      setPinInput(parsed.data.pinInput);
      setStep(parsed.data.step);
      setFeedback('restored');
    }).catch(() => {
      if (!controller.signal.aborted) setError(say('Saved draft could not be loaded. Try refreshing if you have one.', 'சேமித்த வரைவை ஏற்ற முடியவில்லை. வரைவு இருந்தால் பக்கத்தைப் புதுப்பிக்கவும்.'));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [user.uid, revision]);

  useEffect(() => {
    if (focusStep.current) {
      stepHeading.current?.focus();
      focusStep.current = false;
    }
  }, [step]);

  const busy = working !== null;
  const verified = technicianPhoneVerified(fields.phone, verifiedPhone);
  const accountPhone = verifiedPhone?.match(/^\+91([6-9]\d{9})$/)?.[1];
  const isAadhaar = fields.idType === 'Aadhaar (last 4 digits)';
  const stages = [
    say('Your details', 'உங்கள் விவரங்கள்'),
    say('Service areas', 'சேவைப் பகுதிகள்'),
    say('Photos and ID', 'படங்களும் அடையாளமும்'),
    say('Review', 'சரிபார்ப்பு'),
  ];

  function change<K extends keyof Fields>(key: K, value: Fields[K]) {
    setFields(current => ({ ...current, [key]: value }));
    setError('');
    setFeedback(null);
  }

  function goTo(next: number) {
    focusStep.current = next !== step;
    setStep(next);
    setError('');
  }

  async function checkPins(requireThree: boolean) {
    const incoming = pinInput.split(/[\s,;]+/).filter(Boolean);
    const pins = [...fields.pincodes, ...incoming];
    if (!requireThree && !incoming.length) {
      setError(say('Enter a PIN code, then tap Add.', 'அஞ்சல் குறியீட்டை உள்ளிட்டு சேர் என்பதை அழுத்தவும்.'));
      return false;
    }
    if (pins.some(pin => !/^[1-9]\d{5}$/.test(pin)) || pins.length > 10) {
      setError(say('Use six-digit PIN codes. You can add up to 10.', 'ஆறு இலக்க அஞ்சல் குறியீடுகளைப் பயன்படுத்தவும். அதிகபட்சம் 10 சேர்க்கலாம்.'));
      return false;
    }
    if (new Set(pins).size !== pins.length) {
      setError(say('That PIN is already in the list.', 'அந்த அஞ்சல் குறியீடு ஏற்கனவே பட்டியலில் உள்ளது.'));
      return false;
    }
    try {
      const results = await Promise.all(pins.map(async pin => areas[pin] ??
        (await technicianApi(`/api/technician/pincodes/${pin}`)).area as TechnicianServiceArea));
      setAreas(current => ({ ...current, ...Object.fromEntries(results.map(area => [area.pincode, area])) }));
      const issue = serviceAreaIssue(results);
      if (issue) {
        setError(say(issue, 'உங்கள் முதன்மை மாவட்டம் அல்லது அதன் அண்டை மாவட்டங்களில் உள்ள அஞ்சல் குறியீடுகளை மட்டும் சேர்க்கவும்.'));
        return false;
      }
      if (incoming.length) { change('pincodes', pins); setPinInput(''); }
      if (requireThree && pins.length < 3) {
        setError(say('Add at least 3 service PIN codes.', 'குறைந்தது 3 சேவை அஞ்சல் குறியீடுகளைச் சேர்க்கவும்.'));
        return false;
      }
      return true;
    } catch (failure) {
      setError(say(failure instanceof Error ? failure.message : 'Could not check these PIN codes. Try again.', 'அஞ்சல் குறியீடுகளைச் சரிபார்க்க முடியவில்லை. மீண்டும் முயலவும்.'));
      return false;
    }
  }

  async function run(action: NonNullable<typeof working>, callback: () => Promise<void>) {
    if (operation.current) return;
    operation.current = true;
    setWorking(action);
    setError('');
    setFeedback(null);
    try { await callback(); }
    finally { operation.current = false; setWorking(null); }
  }

  function saveDraft() {
    void run('draft', async () => {
      try {
        await technicianApi('/api/technician/application/draft', { revision, fields, step, pinInput });
        setFeedback('saved');
      } catch (failure) {
        setError(say(failure instanceof Error ? failure.message : 'Could not save your draft. Try again.', 'வரைவைச் சேமிக்க முடியவில்லை. மீண்டும் முயலவும்.'));
      }
    });
  }

  function selectFile(file: File | undefined, upload: Upload) {
    if (!file) return;
    void run(upload.kind, async () => {
      try {
        change(upload.field, await uploadTechnicianAsset(file, upload.kind));
      } catch (failure) {
        setError(say(failure instanceof Error ? failure.message : 'Upload failed. Choose the file again.', 'பதிவேற்றம் தோல்வியடைந்தது. கோப்பை மீண்டும் தேர்ந்தெடுக்கவும்.'));
      }
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (step === 0) {
      if (fields.name.trim().length < 2 || !/^[6-9]\d{9}$/.test(fields.phone)) {
        setError(say('Enter your full name and a valid mobile number.', 'முழுப் பெயரையும் சரியான கைபேசி எண்ணையும் உள்ளிடவும்.'));
        return;
      }
      goTo(1);
    } else if (step === 1) {
      void run('pins', async () => {
        if (!await checkPins(true)) return;
        if (fields.city.trim().length < 2) {
          setError(say('Enter your base town or use the district shown below.', 'உங்கள் ஊரை உள்ளிடவும் அல்லது காட்டப்பட்ட மாவட்டத்தைப் பயன்படுத்தவும்.'));
          return;
        }
        goTo(2);
      });
    } else if (step === 2) {
      if (!uploads.every(upload => fields[upload.field])) {
        setError(say('Add all four photos or documents before continuing.', 'தொடரும் முன் நான்கு படங்கள் அல்லது ஆவணங்களையும் சேர்க்கவும்.'));
        return;
      }
      if (fields.idName.trim().length < 2 || !(isAadhaar ? /^\d{4}$/ : /^[A-Z0-9 /-]{4,30}$/i).test(fields.idNumber.trim())) {
        setError(isAadhaar
          ? say('Enter the name on your ID and the last four Aadhaar digits.', 'ஆவணத்தின் பெயரையும் ஆதாரின் கடைசி நான்கு இலக்கங்களையும் உள்ளிடவும்.')
          : say('Enter the name and number shown on your ID.', 'ஆவணத்தில் உள்ள பெயரையும் எண்ணையும் உள்ளிடவும்.'));
        return;
      }
      goTo(3);
    } else {
      const input = technicianApplicationSchema.safeParse({ ...fields, consent });
      if (!input.success) {
        setError(say('Check your details and tick the consent box.', 'விவரங்களைச் சரிபார்த்து ஒப்புதல் பெட்டியைத் தேர்ந்தெடுக்கவும்.'));
        return;
      }
      void run('submit', async () => {
        try {
          const { application: saved } = await technicianApi('/api/technician/application', input.data);
          onSubmitted(saved);
        } catch (failure) {
          setError(say(failure instanceof Error ? failure.message : 'Could not submit your application. Try again.', 'விண்ணப்பத்தைச் சமர்ப்பிக்க முடியவில்லை. மீண்டும் முயலவும்.'));
        }
      });
    }
  }

  if (loading) return <p role="status">{say('Checking for a saved draft…', 'சேமித்த வரைவு உள்ளதா எனச் சரிபார்க்கப்படுகிறது…')}</p>;
  const baseDistrict = areas[fields.pincodes[0]]?.district;
  return <form className="technician-wizard" onSubmit={submit} noValidate>
    <div className="technician-wizard-top">
      <ol className="technician-wizard-progress" aria-label={say('Registration progress', 'பதிவு முன்னேற்றம்')}>
        {stages.map((label, index) => <li key={index} aria-current={index === step ? 'step' : undefined} data-complete={index < step || undefined}>
          <span aria-hidden="true">{index < step ? <CheckCircle size={17} /> : index + 1}</span><span>{label}</span>
        </li>)}
      </ol>
      <button className="technician-wizard-secondary" type="button" disabled={busy} onClick={saveDraft}>
        {working === 'draft' ? say('Saving…', 'சேமிக்கிறது…') : say('Save and continue later', 'சேமித்து பிறகு தொடரவும்')}
      </button>
    </div>
    {feedback && <p className="technician-notice" role="status">{feedback === 'saved'
      ? say('Draft saved. You can leave and continue after signing in again.', 'வரைவு சேமிக்கப்பட்டது. மீண்டும் உள்நுழைந்து தொடரலாம்.')
      : say('Your saved draft is ready to continue.', 'சேமித்த வரைவிலிருந்து தொடரலாம்.')}</p>}
    <fieldset disabled={busy} className="technician-card technician-wizard-panel">
      <h2 ref={stepHeading} tabIndex={-1}>{stages[step]}</h2>
      {step === 0 && <>
        <p>{say('Check your name and mobile number.', 'உங்கள் பெயரையும் கைபேசி எண்ணையும் சரிபார்க்கவும்.')}</p>
        <label>{say('Full name', 'முழுப் பெயர்')}<input required autoComplete="name" maxLength={100} value={fields.name} onChange={event => {
          const name = event.target.value;
          setFields(current => ({ ...current, name, idName: current.idName === current.name ? name : current.idName }));
          setError(''); setFeedback(null);
        }} /></label>
        <label>{say('Mobile number', 'கைபேசி எண்')}<span className="technician-phone-input"><span>+91</span><input required type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} value={fields.phone} onChange={event => change('phone', event.target.value.replace(/\D/g, '').slice(0, 10))} /></span></label>
        {verified ? <span className="technician-phone-badge is-verified"><CheckCircle size={17} aria-hidden="true" />{say('Phone verified', 'கைபேசி எண் சரிபார்க்கப்பட்டது')}</span>
          : <button className="technician-wizard-secondary" type="button" onClick={accountPhone ? () => change('phone', accountPhone) : onOpenAuth}><ShieldCheck size={19} aria-hidden="true" />{accountPhone ? say('Use verified number', 'சரிபார்க்கப்பட்ட எண்ணைப் பயன்படுத்து') : say('Verify phone', 'கைபேசி எண்ணைச் சரிபார்')}</button>}
        <label>{say('Years of experience', 'அனுபவ ஆண்டுகள்')}<select value={fields.experienceYears} onChange={event => change('experienceYears', Number(event.target.value))}>
          <option value={0}>{say('Just starting', 'புதிதாகத் தொடங்குகிறேன்')}</option>
          {Array.from({ length: 60 }, (_, index) => index + 1).map(year => <option key={year} value={year}>{year}</option>)}
        </select></label>
      </>}
      {step === 1 && <>
        <p>{say('Add 3 to 10 PIN codes. Add your base PIN first, then PINs in the same or neighbouring districts.', '3 முதல் 10 அஞ்சல் குறியீடுகளைச் சேர்க்கவும். முதன்மை அஞ்சல் குறியீட்டை முதலில் சேர்க்கவும். பின்னர் அதே மாவட்டம் அல்லது அண்டை மாவட்டங்களிலுள்ள குறியீடுகளைச் சேர்க்கவும்.')}</p>
        <label htmlFor="technician-wizard-pin">{say('Service PIN code', 'சேவை அஞ்சல் குறியீடு')}</label>
        <div className="technician-pin-entry">
          <input id="technician-wizard-pin" inputMode="numeric" maxLength={80} placeholder="605757" value={pinInput} onChange={event => { setPinInput(event.target.value); setError(''); setFeedback(null); }} onKeyDown={event => {
            if (event.key === 'Enter') { event.preventDefault(); void run('pins', async () => { await checkPins(false); }); }
          }} />
          <button type="button" onClick={() => void run('pins', async () => { await checkPins(false); })}>{working === 'pins' ? say('Checking…', 'சரிபார்க்கிறது…') : say('Add', 'சேர்')}</button>
        </div>
        {fields.pincodes.length > 0 && <ul className="technician-wizard-pins">
          {fields.pincodes.map((pin, index) => {
            const district = areas[pin]?.district;
            return <li key={pin}><span><strong>{pin}</strong>{district && <> · {ta ? districtTamil[district] || district : district}</>}{index === 0 && <> · {say('Base', 'முதன்மை')}</>}</span>
              <button type="button" aria-label={`${say('Remove PIN', 'அஞ்சல் குறியீட்டை நீக்கு')} ${pin}`} onClick={() => change('pincodes', fields.pincodes.filter(value => value !== pin))}><X size={18} aria-hidden="true" /></button></li>;
          })}
        </ul>}
        <label>{say('Base town or district', 'ஊர் அல்லது மாவட்டம்')}<input required autoComplete="address-level2" maxLength={100} value={fields.city} onChange={event => change('city', event.target.value)} /></label>
        {baseDistrict && fields.city !== baseDistrict && <button type="button" className="technician-wizard-secondary" onClick={() => change('city', baseDistrict)}>
          <MapPin size={18} aria-hidden="true" />{ta ? `${districtTamil[baseDistrict] || baseDistrict} பயன்படுத்தவும்` : `Use ${baseDistrict}`}
        </button>}
      </>}
      {step === 2 && <>
        <p>{say('Add your photo, a photo of your tools, and both sides of your ID. Your ID is shared only with the owner reviewing your application.', 'உங்கள் படம், கருவிகளின் படம், அடையாள அட்டையின் இரு பக்கங்களையும் சேர்க்கவும். அடையாள ஆவணத்தை விண்ணப்பத்தைச் சரிபார்க்கும் உரிமையாளர் மட்டுமே பார்க்கலாம்.')}</p>
        <div className="technician-wizard-inputs">
          <label>{say('ID type', 'அடையாள ஆவண வகை')}<select value={fields.idType} onChange={event => {
            setFields(current => ({ ...current, idType: event.target.value as Fields['idType'], idNumber: '' }));
            setError(''); setFeedback(null);
          }}>{technicianIdTypes.map(type => <option key={type} value={type}>{ta ? idTypesTamil[type] : type}</option>)}</select></label>
          <label>{isAadhaar ? say('Last 4 Aadhaar digits', 'ஆதாரின் கடைசி 4 இலக்கங்கள்') : say('ID number', 'அடையாள எண்')}
            <input required autoComplete="off" inputMode={isAadhaar ? 'numeric' : 'text'} maxLength={isAadhaar ? 4 : 30} value={fields.idNumber} onChange={event => change('idNumber', isAadhaar ? event.target.value.replace(/\D/g, '').slice(0, 4) : event.target.value.toUpperCase())} />
          </label>
          <label>{say('Name on ID', 'ஆவணத்தில் உள்ள பெயர்')}<input required autoComplete="off" maxLength={100} value={fields.idName} onChange={event => change('idName', event.target.value)} /></label>
        </div>
        {isAadhaar && <p className="technician-postal-warning">{say('Use masked copies that show only the last four Aadhaar digits.', 'கடைசி நான்கு ஆதார் இலக்கங்கள் மட்டும் தெரியும் மறைக்கப்பட்ட நகல்களைப் பயன்படுத்தவும்.')}</p>}
        <div className="technician-wizard-uploads">
          {uploads.map(upload => {
            const name = upload.name[ta ? 1 : 0];
            const assetId = fields[upload.field];
            const identity = upload.kind.startsWith('identity-');
            const Icon = upload.icon;
            return <div className="technician-wizard-upload" key={upload.field}>
              <h3><Icon size={19} aria-hidden="true" />{name}</h3>
              <p>{upload.help[ta ? 1 : 0]}</p>
              <label className="technician-wizard-upload-button">
                <input type="file" accept={identity ? 'image/jpeg,image/png,application/pdf' : 'image/jpeg,image/png'} aria-label={`${assetId ? say('Replace', 'மாற்று') : say('Add', 'சேர்')} ${name}`} onChange={event => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  selectFile(file, upload);
                }} />
                {assetId ? <CheckCircle size={22} aria-hidden="true" /> : <UploadSimple size={22} aria-hidden="true" />}
                {working === upload.kind ? say('Uploading…', 'பதிவேற்றுகிறது…') : assetId ? say('Replace file', 'கோப்பை மாற்று') : identity ? say('Add file', 'கோப்பைச் சேர்') : say('Add photo', 'படத்தைச் சேர்')}
              </label>
              {assetId && <div className="technician-wizard-upload-status">
                <span role="status">{say('Uploaded', 'பதிவேற்றப்பட்டது')}</span>
                {identity && <button type="button" onClick={() => void downloadTechnicianAsset(assetId).catch(() => setError(say('Could not open the file.', 'கோப்பைத் திறக்க முடியவில்லை.')))}>{say('View file', 'கோப்பைப் பார்')}</button>}
              </div>}
            </div>;
          })}
        </div>
      </>}
      {step === 3 && <>
        <p>{say('Check your details before sending them for approval.', 'ஒப்புதலுக்கு அனுப்பும் முன் உங்கள் விவரங்களைச் சரிபார்க்கவும்.')}</p>
        <dl className="technician-wizard-review">
          <div><dt>{stages[0]} <button type="button" onClick={() => goTo(0)}>{say('Edit', 'திருத்து')}</button></dt><dd>{fields.name} · +91 {fields.phone}</dd></div>
          <div><dt>{stages[1]} <button type="button" onClick={() => goTo(1)}>{say('Edit', 'திருத்து')}</button></dt><dd>{fields.city} · {fields.pincodes.join(', ')}</dd></div>
          <div><dt>{stages[2]} <button type="button" onClick={() => goTo(2)}>{say('Edit', 'திருத்து')}</button></dt><dd>{uploads.filter(upload => fields[upload.field]).length}/4 {say('uploaded', 'பதிவேற்றப்பட்டது')}</dd></div>
        </dl>
        <label className="technician-wizard-consent"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
          <span>{say('My details are correct. I agree to identity and profile verification.', 'எனது விவரங்கள் சரியானவை. அடையாளம் மற்றும் சுயவிவரச் சரிபார்ப்புக்கு ஒப்புக்கொள்கிறேன்.')}</span>
        </label>
      </>}
      {error && <p className="technician-postal-warning" role="alert">{error}</p>}
    </fieldset>
    <div className="technician-wizard-actions">
      {step > 0 && <button type="button" className="technician-wizard-secondary" disabled={busy} onClick={() => goTo(step - 1)}>{say('Back', 'பின் செல்')}</button>}
      {step === 0 && application && <button type="button" className="technician-wizard-secondary" disabled={busy} onClick={onCancel}>{say('Cancel', 'ரத்து செய்')}</button>}
      <button type="submit" className="technician-primary" disabled={busy || (step === 3 && !consent)}>
        {working === 'submit' ? say('Sending…', 'அனுப்புகிறது…') : step < 3 ? say('Continue', 'தொடரவும்') : application ? say('Send changes', 'மாற்றங்களை அனுப்பு') : say('Submit application', 'விண்ணப்பத்தை அனுப்பு')}<ArrowRight size={20} aria-hidden="true" />
      </button>
    </div>
  </form>;
}
