import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle, IdentificationCard, ShieldCheck, UploadSimple, UserCircle, Wrench } from '../lib/icons';
import { districtTamil } from '../lib/newConnectionBookingCopy';
import { fetchTechnicianAsset, technicianApi, uploadTechnicianAsset } from '../lib/technicianApi';
import { prepareTechnicianUpload } from '../lib/technicianImageUpload';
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
  { field: 'photoAssetId', kind: 'profile', icon: UserCircle, name: ['Profile photo', 'சுயவிவரப் படம்'], help: ['Use a clear photo of your face.', 'உங்கள் முகம் தெளிவாகத் தெரியும் படம்.'] },
  { field: 'toolkitAssetId', kind: 'toolkit', icon: Wrench, name: ['Toolkit photo', 'கருவிகளின் புகைப்படம்'], help: ['Show the tools you use for DTH work.', 'DTH பணிக்குப் பயன்படுத்தும் கருவிகளைக் காட்டவும்.'] },
  { field: 'idFrontAssetId', kind: 'identity-front', icon: IdentificationCard, name: ['ID front', 'அடையாள அட்டை முன்பக்கம்'], help: ['Include the whole front side.', 'முன்பக்கம் முழுவதும் தெரிய வேண்டும்.'] },
  { field: 'idBackAssetId', kind: 'identity-back', icon: IdentificationCard, name: ['ID back', 'அடையாள அட்டை பின்பக்கம்'], help: ['Include the whole back side.', 'பின்பக்கம் முழுவதும் தெரிய வேண்டும்.'] },
] as const;

type Fields = TechnicianDraft['fields'];
type Upload = typeof uploads[number];
type LocalizedMessage = { en: string; ta: string };
type UploadPreview = { assetId: string; url: string; mime: string };

function initialFields(user: UserProfile, application: TechnicianApplication | null, phone?: string): Fields {
  const name = application?.name ?? user.displayName ?? '';
  return {
    name,
    phone: application?.phone ?? (phone ?? user.phoneNumber ?? '').replace(/^\+91/, '').replace(/\D/g, '').slice(0, 10),
    city: application?.city ?? '',
    experienceYears: application?.experienceYears ?? null,
    bio: application?.bio ?? '',
    skills: application?.skills ?? [],
    pincodes: application?.pincodes ?? [],
    idType: application?.idType ?? '',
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
  const [extraPinInput, setExtraPinInput] = useState('');
  const [areaSearch, setAreaSearch] = useState('');
  const [selectedLocalities, setSelectedLocalities] = useState<Record<string, string>>({});
  const [directory, setDirectory] = useState<typeof import('../lib/technicianAreaSuggestions') | null>(null);
  const [directoryFailed, setDirectoryFailed] = useState(false);
  const [baseLookupFailed, setBaseLookupFailed] = useState(false);
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState<'pins' | 'draft' | 'submit' | 'preview' | Upload['kind'] | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<{ field: Upload['field']; message: LocalizedMessage } | null>(null);
  const [previews, setPreviews] = useState<Partial<Record<Upload['field'], UploadPreview>>>({});
  const previewUrls = useRef(new Map<Upload['field'], string>());
  const mounted = useRef(true);
  const [error, setError] = useState<LocalizedMessage | null>(null);
  const showError = (en: string, ta: string) => setError({ en, ta });
  const [feedback, setFeedback] = useState<'restored' | 'saved' | null>(null);
  const [areas, setAreas] = useState<Record<string, TechnicianServiceArea>>(
    () => Object.fromEntries((application?.serviceAreas ?? []).map(area => [area.pincode, area])),
  );
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const focusStep = useRef(true);
  const operation = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    technicianApi('/api/technician/application/draft', undefined, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      const parsed = technicianDraftSchema.safeParse(result.draft);
      if (!parsed.success || parsed.data.revision !== revision) return;
      setFields(parsed.data.fields);
      setPinInput(parsed.data.pinInput);
      setStep(parsed.data.fields.city.trim().length < 2 || parsed.data.fields.experienceYears === null ? 0 : Math.min(2, parsed.data.step));
      setFeedback('restored');
    }).catch(() => {
      if (!controller.signal.aborted) showError('Saved draft could not be loaded. Try refreshing if you have one.', 'சேமித்த வரைவை ஏற்ற முடியவில்லை. வரைவு இருந்தால் பக்கத்தைப் புதுப்பிக்கவும்.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [user.uid, revision]);

  useEffect(() => {
    mounted.current = true;
    const urls = previewUrls.current;
    return () => {
      mounted.current = false;
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  useEffect(() => {
    if (focusStep.current && stepHeading.current) {
      stepHeading.current.focus();
      focusStep.current = false;
    }
  }, [step, loading]);

  const busy = working !== null;
  const mainPin = fields.pincodes[0];
  const mainArea = mainPin ? areas[mainPin] : undefined;
  const suggestions = useMemo(() => mainArea && directory
    ? directory.suggestTechnicianAreas(mainArea, areaSearch) : [], [mainArea, directory, areaSearch]);
  const visibleAreas = [
    ...fields.pincodes.filter(pin => !suggestions.some(suggestion => suggestion.pin === pin)).map(pin => ({
      pin, locality: selectedLocalities[pin] || directory?.suggestedLocalities(pin)[0] || areas[pin]?.postOffices[0],
      district: areas[pin]?.district,
    })),
    ...suggestions,
  ];

  useEffect(() => {
    if (step !== 1 || !mainPin || mainArea) return;
    const controller = new AbortController();
    setBaseLookupFailed(false);
    technicianApi(`/api/technician/pincodes/${mainPin}`, undefined, controller.signal).then(({ area }) => {
      if (!controller.signal.aborted) setAreas(current => ({ ...current, [mainPin]: area }));
    }).catch(() => {
      if (!controller.signal.aborted) setBaseLookupFailed(true);
    });
    return () => controller.abort();
  }, [step, mainPin, mainArea]);

  useEffect(() => {
    if (step !== 1 || !mainPin || directory || directoryFailed) return;
    let active = true;
    import('../lib/technicianAreaSuggestions').then(value => {
      if (active) setDirectory(value);
    }).catch(() => {
      if (active) setDirectoryFailed(true);
    });
    return () => { active = false; };
  }, [step, mainPin, directory, directoryFailed]);
  const verified = technicianPhoneVerified(fields.phone, verifiedPhone);
  const accountPhone = verifiedPhone?.match(/^\+91([6-9]\d{9})$/)?.[1];
  const isAadhaar = fields.idType === 'Aadhaar (last 4 digits)';
  const stages = [
    say('Profile', 'சுயவிவரம்'),
    say('Areas', 'பகுதிகள்'),
    say('Documents', 'ஆவணங்கள்'),
  ];
  const headings = [
    say('Let’s get started', 'தொடங்கலாம்'),
    say('Where can you provide service?', 'எந்தப் பகுதிகளில் சேவை வழங்குவீர்கள்?'),
    say('Photos and ID', 'படங்களும் அடையாளமும்'),
  ];
  const signupTitle = application ? say('Edit application', 'விண்ணப்பத்தைத் திருத்தவும்') : say('Join as a technician', 'தொழில்நுட்ப நிபுணராக இணையுங்கள்');

  function change<K extends keyof Fields>(key: K, value: Fields[K]) {
    setFields(current => ({ ...current, [key]: value }));
    setError(null);
    setFeedback(null);
  }

  function goTo(next: number) {
    focusStep.current = next !== step;
    setStep(next);
    setError(null);
  }

  async function checkPins(pins: string[]) {
    if (pins.some(pin => !/^[1-9]\d{5}$/.test(pin)) || pins.length > 10) {
      showError('Use six-digit PIN codes. You can add up to 10.', 'ஆறு இலக்க அஞ்சல் குறியீடுகளைப் பயன்படுத்தவும். அதிகபட்சம் 10 சேர்க்கலாம்.');
      return false;
    }
    if (new Set(pins).size !== pins.length) {
      showError('That PIN is already in the list.', 'அந்த அஞ்சல் குறியீடு ஏற்கனவே பட்டியலில் உள்ளது.');
      return false;
    }
    try {
      const results = await Promise.all(pins.map(async pin => areas[pin] ??
        (await technicianApi(`/api/technician/pincodes/${pin}`)).area as TechnicianServiceArea));
      setAreas(current => ({ ...current, ...Object.fromEntries(results.map(area => [area.pincode, area])) }));
      const issue = serviceAreaIssue(results);
      if (issue) {
        showError(issue, 'உங்கள் முதன்மை மாவட்டம் அல்லது அதன் அண்டை மாவட்டங்களில் உள்ள அஞ்சல் குறியீடுகளை மட்டும் சேர்க்கவும்.');
        return false;
      }
      return true;
    } catch (failure) {
      showError(failure instanceof Error ? failure.message : 'Could not check these PIN codes. Try again.', 'அஞ்சல் குறியீடுகளைச் சரிபார்க்க முடியவில்லை. மீண்டும் முயலவும்.');
      return false;
    }
  }

  function addMainPin() {
    const pin = pinInput.trim() || mainPin;
    if (!pin || !/^[1-9]\d{5}$/.test(pin)) {
      showError('Enter your six-digit main PIN, then tap Add.', 'உங்கள் முதன்மை ஆறு இலக்க அஞ்சல் குறியீட்டை உள்ளிட்டு சேர் என்பதை அழுத்தவும்.');
      return;
    }
    void run('pins', async () => {
      const pins = [pin, ...fields.pincodes.slice(1).filter(value => value !== pin)];
      if (!await checkPins(pins)) return;
      change('pincodes', pins);
      setPinInput(pin);
      setAreaSearch('');
    });
  }

  function addExtraPins() {
    const incoming = extraPinInput.split(/[\s,;]+/).filter(Boolean);
    if (!incoming.length) {
      showError('Enter a PIN code, then tap Add.', 'அஞ்சல் குறியீட்டை உள்ளிட்டு சேர் என்பதை அழுத்தவும்.');
      return;
    }
    void run('pins', async () => {
      const pins = [...fields.pincodes, ...incoming];
      if (!await checkPins(pins)) return;
      change('pincodes', pins);
      setExtraPinInput('');
    });
  }

  async function run(action: NonNullable<typeof working>, callback: () => Promise<void>) {
    if (operation.current) return;
    operation.current = true;
    setWorking(action);
    setError(null);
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
        showError(failure instanceof Error ? failure.message : 'Could not save your draft. Try again.', 'வரைவைச் சேமிக்க முடியவில்லை. மீண்டும் முயலவும்.');
      }
    });
  }

  function selectFile(file: File | undefined, upload: Upload) {
    if (!file) return;
    void run(upload.kind, async () => {
      setUploadProgress(null);
      setUploadError(null);
      try {
        const prepared = await prepareTechnicianUpload(file, upload.kind);
        setUploadProgress(0);
        const id = await uploadTechnicianAsset(prepared, upload.kind, setUploadProgress);
        if (!mounted.current) return;
        rememberPreview(upload.field, id, prepared);
        change(upload.field, id);
      } catch (failure) {
        setUploadError({ field: upload.field, message: { en: failure instanceof Error ? failure.message : 'Upload failed. Choose the file again.', ta: 'பதிவேற்றம் தோல்வியடைந்தது. கோப்பை மீண்டும் தேர்ந்தெடுக்கவும்.' } });
      }
    });
  }

  function rememberPreview(field: Upload['field'], assetId: string, blob: Blob) {
    if (!mounted.current) return;
    const oldUrl = previewUrls.current.get(field);
    if (oldUrl) URL.revokeObjectURL(oldUrl);
    const url = URL.createObjectURL(blob);
    previewUrls.current.set(field, url);
    setPreviews(current => ({ ...current, [field]: { assetId, url, mime: blob.type } }));
  }

  function uploadCard(upload: Upload) {
    const name = upload.name[ta ? 1 : 0];
    const assetId = fields[upload.field];
    const identity = upload.kind.startsWith('identity-');
    const Icon = upload.icon;
    const preview = previews[upload.field];
    const isUploading = working === upload.kind;
    const takePhoto = assetId ? say('Retake', 'மீண்டும் எடு') : say('Take photo', 'படம் எடு');
    const pickFile = identity
      ? upload.kind === 'identity-front' ? say('Upload front', 'முன்பக்கம் பதிவேற்று') : say('Upload back', 'பின்பக்கம் பதிவேற்று')
      : say('Upload', 'பதிவேற்று');
    const fileButton = (label: string, camera: boolean) => <label className="technician-wizard-upload-button">
      <input type="file" accept={camera ? 'image/*' : identity ? 'image/*,application/pdf' : 'image/*'}
        capture={camera ? upload.kind === 'profile' ? 'user' : 'environment' : undefined}
        aria-label={`${label} – ${name}`} onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          selectFile(file, upload);
        }} />
      {camera ? <Icon size={19} aria-hidden="true" /> : <UploadSimple size={19} aria-hidden="true" />}{label}
    </label>;
    return <div className="technician-wizard-upload" key={upload.field}>
      <h3>{name}</h3>
      <p>{upload.help[ta ? 1 : 0]}</p>
      {preview?.assetId === assetId && (preview.mime === 'application/pdf'
        ? <a className="technician-document-preview-link" href={preview.url} target="_blank" rel="noreferrer">{say('Open PDF preview', 'PDF முன்னோட்டத்தைத் திற')}</a>
        : <img className="technician-document-preview" src={preview.url} alt={name} />)}
      <div className="technician-document-actions">
        {(!identity || assetId) && fileButton(takePhoto, true)}
        {fileButton(pickFile, false)}
      </div>
      {isUploading ? <div className="technician-upload-progress" role="status">
        <span>{uploadProgress === null ? say('Preparing photo…', 'படம் தயாராகிறது…') : say(`Uploading… ${uploadProgress}%`, `பதிவேற்றம்… ${uploadProgress}%`)}</span>
        <progress max={100} value={uploadProgress ?? undefined} aria-label={name} />
      </div> : assetId && <div className="technician-wizard-upload-status">
        <span><CheckCircle size={16} aria-hidden="true" />{say('Uploaded', 'பதிவேற்றப்பட்டது')}</span>
        {preview?.assetId !== assetId && <button type="button" onClick={() => void run('preview', async () => {
          try { rememberPreview(upload.field, assetId, await fetchTechnicianAsset(assetId)); }
          catch { showError('Could not open the preview.', 'முன்னோட்டத்தைத் திறக்க முடியவில்லை.'); }
        })}>{say('Preview', 'முன்னோட்டம்')}</button>}
      </div>}
      {uploadError?.field === upload.field && <p className="technician-postal-warning" role="alert">{uploadError.message[lang]}</p>}
    </div>;
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (step === 0) {
      if (fields.name.trim().length < 2 || !/^[6-9]\d{9}$/.test(fields.phone)) {
        showError('Enter your full name and a valid mobile number.', 'முழுப் பெயரையும் சரியான கைபேசி எண்ணையும் உள்ளிடவும்.');
        return;
      }
      if (fields.city.trim().length < 2 || fields.experienceYears === null) {
        showError('Enter your city or town and select your experience.', 'உங்கள் நகரம் அல்லது ஊரை உள்ளிட்டு அனுபவ ஆண்டுகளைத் தேர்ந்தெடுக்கவும்.');
        return;
      }
      goTo(1);
    } else if (step === 1) {
      if (pinInput.trim() && pinInput.trim() !== mainPin) {
        showError('Tap Add to confirm the new main PIN before continuing.', 'தொடரும் முன் புதிய முதன்மை அஞ்சல் குறியீட்டுக்கு சேர் என்பதை அழுத்தவும்.');
        return;
      }
      if (fields.pincodes.length < 3) {
        showError('Select at least 3 service areas, including your main PIN.', 'முதன்மை அஞ்சல் குறியீடு உட்பட குறைந்தது 3 சேவைப் பகுதிகளைத் தேர்ந்தெடுக்கவும்.');
        return;
      }
      void run('pins', async () => {
        if (!await checkPins(fields.pincodes)) return;
        goTo(2);
      });
    } else {
      if (!uploads.every(upload => fields[upload.field])) {
        showError('Add all four photos or documents before continuing.', 'தொடரும் முன் நான்கு படங்கள் அல்லது ஆவணங்களையும் சேர்க்கவும்.');
        return;
      }
      if (!fields.idType || fields.idName.trim().length < 2 || !(isAadhaar ? /^\d{4}$/ : /^[A-Z0-9 /-]{4,30}$/i).test(fields.idNumber.trim())) {
        if (isAadhaar) showError('Enter the name on your ID and the last four Aadhaar digits.', 'ஆவணத்தின் பெயரையும் ஆதாரின் கடைசி நான்கு இலக்கங்களையும் உள்ளிடவும்.');
        else showError('Choose an ID type and enter the name and number shown on it.', 'அடையாள ஆவண வகையைத் தேர்ந்தெடுத்து அதிலுள்ள பெயரையும் எண்ணையும் உள்ளிடவும்.');
        return;
      }
      const input = technicianApplicationSchema.safeParse({ ...fields, consent });
      if (!input.success) {
        showError('Check your details and tick the consent box.', 'விவரங்களைச் சரிபார்த்து ஒப்புதல் பெட்டியைத் தேர்ந்தெடுக்கவும்.');
        return;
      }
      void run('submit', async () => {
        try {
          const { application: saved } = await technicianApi('/api/technician/application', input.data);
          onSubmitted(saved);
        } catch (failure) {
          showError(failure instanceof Error ? failure.message : 'Could not submit your application. Try again.', 'விண்ணப்பத்தைச் சமர்ப்பிக்க முடியவில்லை. மீண்டும் முயலவும்.');
        }
      });
    }
  }

  if (loading) return <><h1>{signupTitle}</h1><p role="status">{say('Checking for a saved draft…', 'சேமித்த வரைவு உள்ளதா எனச் சரிபார்க்கப்படுகிறது…')}</p></>;
  return <form className="technician-wizard" onSubmit={submit} noValidate>
    <header className="technician-heading technician-wizard-heading">
      {step === 0 && !application
        ? <Link className="technician-signup-back" to="/account" aria-label={say('Back to My Account', 'எனது கணக்கிற்குத் திரும்பு')}><ArrowLeft size={22} aria-hidden="true" /></Link>
        : <button type="button" className="technician-signup-back" disabled={busy} aria-label={say('Back', 'பின் செல்')} onClick={() => step ? goTo(step - 1) : onCancel()}><ArrowLeft size={22} aria-hidden="true" /></button>}
      <h1>{step === 0 ? signupTitle : step === 1 ? say('Service areas', 'சேவைப் பகுதிகள்') : say('Verify Your Profile', 'சுயவிவரத்தைச் சரிபார்')}</h1>
    </header>
    <div className="technician-wizard-top">
      <ol className="technician-wizard-progress" aria-label={say('Registration progress', 'பதிவு முன்னேற்றம்')}>
        {stages.map((label, index) => <li key={index} aria-current={index === step ? 'step' : undefined} data-complete={index < step || undefined}>
          <span className="technician-wizard-step-dot" aria-hidden="true" /><span>{label}</span>
        </li>)}
      </ol>
      <button className="technician-wizard-secondary" type="button" disabled={busy} onClick={saveDraft}>
        {working === 'draft' ? say('Saving…', 'சேமிக்கிறது…') : say('Save and continue later', 'சேமித்து பின்னர் தொடரவும்')}
      </button>
    </div>
    {feedback && <p className="technician-notice" role="status">{feedback === 'saved'
      ? say('Draft saved. You can leave and continue after signing in again.', 'வரைவு சேமிக்கப்பட்டது. மீண்டும் உள்நுழைந்து தொடரலாம்.')
      : say('Your saved draft is ready to continue.', 'சேமித்த வரைவிலிருந்து தொடரலாம்.')}</p>}
    <fieldset disabled={busy} className="technician-card technician-wizard-panel">
      <h2 ref={stepHeading} tabIndex={-1}>{headings[step]}</h2>
      {step === 0 && <>
        <label>{say('Full name', 'முழுப் பெயர்')}<input required autoComplete="name" placeholder={say('Your name', 'உங்கள் பெயர்')} maxLength={100} value={fields.name} onChange={event => {
          const name = event.target.value;
          setFields(current => ({ ...current, name, idName: current.idName === current.name ? name : current.idName }));
          setError(null); setFeedback(null);
        }} /></label>
        <label>{say('Mobile number', 'கைபேசி எண்')}<span className="technician-phone-input"><span>+91</span><input required type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} value={fields.phone} onChange={event => change('phone', event.target.value.replace(/\D/g, '').slice(0, 10))} /></span></label>
        {verified ? <span className="technician-phone-badge is-verified"><CheckCircle size={17} aria-hidden="true" />{say('Phone verified', 'கைபேசி எண் சரிபார்க்கப்பட்டது')}</span>
          : <button className="technician-wizard-secondary technician-wizard-verify" type="button" onClick={accountPhone ? () => change('phone', accountPhone) : onOpenAuth}><ShieldCheck size={19} aria-hidden="true" />{accountPhone ? say('Use verified number', 'சரிபார்க்கப்பட்ட எண்ணைப் பயன்படுத்து') : say('Verify mobile number', 'எண்ணைச் சரிபார்க்கவும்')}</button>}
        <label>{say('City / Town', 'நகரம் / ஊர்')}<input required autoComplete="address-level2" maxLength={100} value={fields.city} onChange={event => change('city', event.target.value)} /></label>
        <label>{say('Experience', 'அனுபவம்')}<select lang={lang} required value={fields.experienceYears ?? ''} onChange={event => change('experienceYears', event.target.value === '' ? null : Number(event.target.value))}>
          <option value="" disabled>{say('Select years of experience', 'அனுபவ ஆண்டுகளைத் தேர்ந்தெடுக்கவும்')}</option>
          <option value={0}>{say('Just starting', 'புதிதாகத் தொடங்குகிறேன்')}</option>
          {Array.from({ length: 60 }, (_, index) => index + 1).map(year => <option key={year} value={year}>{ta ? `${year} ${year === 1 ? 'ஆண்டு' : 'ஆண்டுகள்'}` : year}</option>)}
        </select></label>
      </>}
      {step === 1 && <>
        <label htmlFor="technician-wizard-pin">{say('Your main PIN code', 'முதன்மை அஞ்சல் குறியீடு')}</label>
        <div className="technician-pin-entry">
          <input id="technician-wizard-pin" inputMode="numeric" maxLength={6} placeholder={mainPin || '605757'} value={pinInput} onChange={event => { setPinInput(event.target.value.replace(/\D/g, '').slice(0, 6)); setError(null); setFeedback(null); }} onKeyDown={event => {
            if (event.key === 'Enter') { event.preventDefault(); addMainPin(); }
          }} />
          <button type="button" onClick={addMainPin}>{working === 'pins' ? say('Checking…', 'சரிபார்க்கிறது…') : say('Add', 'சேர்')}</button>
        </div>
        <p>{say('Select PINs in your main district or a directly neighbouring district.', 'உங்கள் முதன்மை மாவட்டத்திலோ அதை ஒட்டிய மாவட்டத்திலோ உள்ள அஞ்சல் குறியீடுகளை மட்டும் தேர்ந்தெடுக்கவும்.')}</p>
        {mainArea && <p>{say('Main district', 'முதன்மை மாவட்டம்')} · <strong>{ta ? districtTamil[mainArea.district] || mainArea.district : mainArea.district}</strong></p>}
        {mainPin && <>
          {(baseLookupFailed || directoryFailed) && <p role="status">{say('Suggestions are unavailable. You can still add PINs manually.', 'பரிந்துரைகள் கிடைக்கவில்லை. அஞ்சல் குறியீடுகளை நீங்களே சேர்க்கலாம்.')}</p>}
          {!baseLookupFailed && !directoryFailed && (!mainArea || !directory) && <p role="status">{say('Finding nearby areas…', 'அருகிலுள்ள பகுதிகளைத் தேடுகிறது…')}</p>}
          {mainArea && directory && <label>{say('Search by village or town', 'கிராமம் அல்லது ஊரைத் தேடுங்கள்')}
            <input type="search" placeholder={say('Enter a locality name', 'பகுதியின் பெயரை உள்ளிடவும்')} value={areaSearch} maxLength={80} onChange={event => setAreaSearch(event.target.value)} />
          </label>}
          <h3>{say('Suggested nearby areas', 'அருகிலுள்ள பகுதிகள்')}</h3>
          <div className="technician-area-options">
            {visibleAreas.map(({ pin, locality, district }) => {
              const isMain = pin === mainPin;
              const isSelected = fields.pincodes.includes(pin);
              const detail = isMain
                ? say('Main area', 'முதன்மைப் பகுதி')
                : district ? (ta ? districtTamil[district] || district : district) : say('Selected area', 'தேர்ந்தெடுத்த பகுதி');
              return <label key={pin}>
                <input type="checkbox" checked={isSelected} disabled={isMain || (!isSelected && fields.pincodes.length >= 10)} onChange={() => {
                  if (isSelected) {
                    change('pincodes', fields.pincodes.filter(value => value !== pin));
                  } else {
                    if (locality) setSelectedLocalities(current => ({ ...current, [pin]: locality }));
                    change('pincodes', [...fields.pincodes, pin]);
                  }
                }} />
                <span><strong>{locality || pin}</strong><small>{locality && <>{pin} · </>}{detail}</small></span>
              </label>;
            })}
          </div>
          {mainArea && directory && !suggestions.length && <p role="status">{say('No more suggestions match. Try another name or add a PIN manually.', 'பொருத்தமான பரிந்துரைகள் இல்லை. வேறு பெயரைத் தேடவும் அல்லது அஞ்சல் குறியீட்டைச் சேர்க்கவும்.')}</p>}
          <details className="technician-area-manual">
            <summary>{say('Add another PIN manually', 'வேறு அஞ்சல் குறியீட்டைச் சேர்க்கவும்')}</summary>
            <label htmlFor="technician-wizard-extra-pin">{say('Additional PIN code', 'கூடுதல் அஞ்சல் குறியீடு')}</label>
            <div className="technician-pin-entry">
              <input id="technician-wizard-extra-pin" inputMode="numeric" maxLength={80} value={extraPinInput} onChange={event => setExtraPinInput(event.target.value)} onKeyDown={event => {
                if (event.key === 'Enter') { event.preventDefault(); addExtraPins(); }
              }} />
              <button type="button" disabled={fields.pincodes.length >= 10} onClick={addExtraPins}>{say('Add', 'சேர்')}</button>
            </div>
          </details>
        </>}
      </>}
      {step === 2 && <>
        <div className="technician-wizard-uploads">{uploads.slice(0, 2).map(uploadCard)}</div>
        <h3>{say('Identity document', 'அடையாள ஆவணம்')}</h3>
        <p>{say('Upload both sides as photos or PDFs up to 5 MB each. Only you and the reviewer can view them.', 'இரு பக்கங்களையும் தலா 5 MB வரையிலான படம் அல்லது PDF ஆகப் பதிவேற்றவும். நீங்களும் சரிபார்ப்பவரும் மட்டுமே அவற்றைப் பார்க்கலாம்.')}</p>
        <div className="technician-wizard-inputs">
          <label>{say('ID type', 'அடையாள ஆவண வகை')}<select lang={lang} value={fields.idType} onChange={event => {
            setFields(current => ({ ...current, idType: event.target.value as Fields['idType'], idNumber: '', idFrontAssetId: '', idBackAssetId: '' }));
            setError(null); setFeedback(null);
          }}><option value="" disabled>{say('Select ID type', 'ஆவண வகையைத் தேர்ந்தெடு')}</option>{technicianIdTypes.map(type => <option key={type} value={type}>{ta ? idTypesTamil[type] : type}</option>)}</select></label>
          <label>{isAadhaar ? say('Last 4 Aadhaar digits', 'ஆதாரின் கடைசி 4 இலக்கங்கள்') : say('ID number', 'அடையாள எண்')}
            <input required autoComplete="off" inputMode={isAadhaar ? 'numeric' : 'text'} maxLength={isAadhaar ? 4 : 30} value={fields.idNumber} onChange={event => change('idNumber', isAadhaar ? event.target.value.replace(/\D/g, '').slice(0, 4) : event.target.value.toUpperCase())} />
          </label>
          <label>{say('Name on ID', 'ஆவணத்தில் உள்ள பெயர்')}<input required autoComplete="off" maxLength={100} value={fields.idName} onChange={event => change('idName', event.target.value)} /></label>
        </div>
        {isAadhaar && <p className="technician-postal-warning">{say('Use masked copies that show only the last four Aadhaar digits.', 'கடைசி நான்கு ஆதார் இலக்கங்கள் மட்டும் தெரியும் மறைக்கப்பட்ட நகல்களைப் பயன்படுத்தவும்.')}</p>}
        <div className="technician-wizard-uploads">{uploads.slice(2).map(uploadCard)}</div>
        <label className="technician-wizard-consent"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
          <span>{say('My details are correct. I agree to identity and profile verification.', 'எனது விவரங்கள் சரியானவை. அடையாளம் மற்றும் சுயவிவரச் சரிபார்ப்புக்கு ஒப்புக்கொள்கிறேன்.')}</span>
        </label>
      </>}
      {error && <p className="technician-postal-warning" role="alert">{error[lang]}</p>}
    </fieldset>
    <div className={`technician-wizard-actions${step === 1 ? ' technician-wizard-area-actions' : ''}`}>
      {step === 1 && <p className="technician-area-count" role="status">{say(`${fields.pincodes.length} of 10 areas selected · minimum 3`, `10 பகுதிகளில் ${fields.pincodes.length} தேர்வு · குறைந்தது 3`)}</p>}
      {step > 0 && <button type="button" className="technician-wizard-secondary" disabled={busy} onClick={() => goTo(step - 1)}>{say('Back', 'பின் செல்')}</button>}
      {step === 0 && application && <button type="button" className="technician-wizard-secondary" disabled={busy} onClick={onCancel}>{say('Cancel', 'ரத்து செய்')}</button>}
      <button type="submit" className="technician-primary" disabled={busy || (step === 2 && !consent)}>
        {working === 'submit' ? say('Sending…', 'அனுப்புகிறது…') : step < 2 ? say('Continue', 'தொடரவும்') : application ? say('Send changes', 'மாற்றங்களை அனுப்பு') : say('Submit for approval', 'ஒப்புதலுக்கு அனுப்பவும்')}<ArrowRight size={20} aria-hidden="true" />
      </button>
    </div>
  </form>;
}
