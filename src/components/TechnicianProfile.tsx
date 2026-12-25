import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown, ChevronRight, Lifebuoy, LogOut, MapPin, PencilSimple, Phone, Translate, UserCircle } from '../lib/icons';
import { districtTamil } from '../lib/newConnectionBookingCopy';
import { fetchTechnicianAsset, technicianApi, uploadTechnicianAsset } from '../lib/technicianApi';
import type { TechnicianApplication } from '../lib/technicians';
import { BUSINESS_DETAILS } from '../lib/trustContent';
import type { Language } from '../types';
import { InstallApp } from './InstallApp';
import { TechnicianPush } from './TechnicianPush';

export function TechnicianProfile({ application, lang, onLanguageChange, onSignOut, onOpenAuth, onPhotoChange }: {
  application: Pick<TechnicianApplication, 'uid' | 'name' | 'phone' | 'phoneVerified' | 'pincodes' | 'serviceAreas' | 'photoAssetId'>;
  lang: Language;
  onLanguageChange: (language: Language) => void;
  onSignOut: () => void;
  onOpenAuth: () => void;
  onPhotoChange: (photoAssetId: string) => void;
}) {
  const say = (en: string, ta: string) => lang === 'ta' ? ta : en;
  const { uid, name, phone, phoneVerified, pincodes, serviceAreas, photoAssetId } = application;
  const supportPhone = BUSINESS_DETAILS.phone.replace(/[^+0-9]/g, '');
  const [photo, setPhoto] = useState<{ assetId: string; url: string } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const uploaded = useRef<{ file: File; assetId: string } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [validPreview, setValidPreview] = useState('');
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [photoSaved, setPhotoSaved] = useState(false);
  const photoUrl = photo?.assetId === photoAssetId ? photo?.url : undefined;

  useEffect(() => {
    if (!photoAssetId) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    void fetchTechnicianAsset(photoAssetId, controller.signal).then(blob => {
      if (controller.signal.aborted || !['image/jpeg', 'image/png'].includes(blob.type)) return;
      objectUrl = URL.createObjectURL(blob);
      setPhoto({ assetId: photoAssetId, url: objectUrl });
    }).catch(() => {
      // Keep the profile icon if the private photo is unavailable.
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photoAssetId]);

  useEffect(() => {
    if (!file) { setPreview(''); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function savePhoto() {
    if (!file || !preview || preview !== validPreview || savingPhoto) return;
    setSavingPhoto(true);
    setPhotoError('');
    try {
      if (uploaded.current?.file !== file) {
        uploaded.current = { file, assetId: await uploadTechnicianAsset(file, 'profile') };
      }
      const result = await technicianApi('/api/technician/profile/photo', { photoAssetId: uploaded.current.assetId });
      onPhotoChange(result.photoAssetId);
      uploaded.current = null;
      setFile(null);
      setPhotoSaved(true);
    } catch (error) {
      setPhotoError(say(error instanceof Error ? error.message : 'Could not save your photo. Please retry.', 'புகைப்படத்தைச் சேமிக்க முடியவில்லை. மீண்டும் முயலவும்.'));
    } finally {
      setSavingPhoto(false);
    }
  }

  return <section className="technician-page technician-profile-page">
    <h1>{say('My Technician Profile', 'எனது தொழில்நுட்ப நிபுணர் சுயவிவரம்')}</h1>
    <div className="technician-profile-layout">
      <header className="technician-profile-identity">
        <div className="technician-profile-identity-main">
          <div className="technician-profile-avatar">
            {photoUrl && <img src={photoUrl} alt="" onError={() => setPhoto(null)} />}
            <UserCircle size={48} weight="duotone" aria-hidden="true" />
          </div>
          <div>
            <h2>{name}</h2>
            <span className="technician-phone-badge is-verified technician-profile-active">{say('Approved & Active', 'அங்கீகரிக்கப்பட்டு செயல்பாட்டில் உள்ளது')}</span>
            <button type="button" className="technician-photo-change" disabled={savingPhoto} onClick={() => picker.current?.click()}>
              <PencilSimple size={16} aria-hidden="true" />{say('Change photo', 'புகைப்படத்தை மாற்றவும்')}
            </button>
          </div>
        </div>
        <input ref={picker} type="file" accept="image/jpeg,image/png" hidden onChange={event => {
          const selected = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (!selected) return;
          uploaded.current = null;
          setPhotoSaved(false);
          setValidPreview('');
          if (!['image/jpeg', 'image/png'].includes(selected.type) || selected.size > 2 * 1024 * 1024 || !selected.size) {
            setFile(null);
            setPhotoError(say('Choose a JPG or PNG photo up to 2 MB.', '2 MB வரையிலான JPG அல்லது PNG புகைப்படத்தைத் தேர்ந்தெடுக்கவும்.'));
            return;
          }
          setPhotoError('');
          setFile(selected);
        }} />
        {file && preview && <div className="technician-photo-editor">
          <img src={preview} alt={say('New profile photo preview', 'புதிய சுயவிவரப் புகைப்பட முன்னோட்டம்')} onLoad={() => setValidPreview(preview)} onError={() => {
            setFile(null);
            setPhotoError(say('This photo could not be opened. Choose another image.', 'இந்தப் புகைப்படத்தைத் திறக்க முடியவில்லை. வேறொரு படத்தைத் தேர்ந்தெடுக்கவும்.'));
          }} />
          <div className="technician-photo-editor-actions">
            <button type="button" disabled={savingPhoto || validPreview !== preview} onClick={() => void savePhoto()}>{savingPhoto ? say('Saving…', 'சேமிக்கப்படுகிறது…') : say('Save photo', 'புகைப்படத்தைச் சேமிக்கவும்')}</button>
            <button type="button" disabled={savingPhoto} onClick={() => { uploaded.current = null; setFile(null); setPhotoError(''); }}>{say('Cancel', 'ரத்து செய்யவும்')}</button>
          </div>
        </div>}
        {photoError && <p className="technician-photo-message" role="alert">{photoError}</p>}
        {photoSaved && <p className="technician-photo-message" role="status">{say('Profile photo updated.', 'சுயவிவரப் புகைப்படம் புதுப்பிக்கப்பட்டது.')}</p>}
      </header>
      <div className="technician-profile-settings">
        <div className="technician-profile-row">
          <Phone size={20} aria-hidden="true" />
          <div className="technician-profile-row-text">
            <strong>{phoneVerified ? say('Verified mobile number', 'சரிபார்க்கப்பட்ட கைபேசி எண்') : say('Mobile number', 'கைபேசி எண்')}</strong>
            <span className="technician-profile-phone">+91 {phone}</span>
          </div>
          {!phoneVerified && <button className="technician-text-button" type="button" onClick={onOpenAuth}>{say('Verify', 'சரிபார்க்கவும்')}</button>}
        </div>
        <details className="technician-profile-areas">
          <summary className="technician-profile-row">
            <MapPin size={20} aria-hidden="true" />
            <strong>{say('Service areas', 'சேவைப் பகுதிகள்')} ({pincodes.length})</strong>
            <ChevronDown size={16} className="technician-profile-chevron" aria-hidden="true" />
          </summary>
          <ul className="technician-profile-pins">
            {pincodes.map(pin => {
              const district = serviceAreas?.find(area => area.pincode === pin)?.district;
              return <li key={pin}><strong>{pin}</strong>{district && <span>{lang === 'ta' ? districtTamil[district] || district : district}</span>}</li>;
            })}
          </ul>
        </details>
        <TechnicianPush uid={uid} lang={lang} variant="profile" />
        <div className="technician-profile-row">
          <Translate size={20} aria-hidden="true" />
          <strong id="technician-profile-language">{say('Language', 'மொழி')}</strong>
          <div className="technician-profile-languages" role="group" aria-labelledby="technician-profile-language">
            <button type="button" lang="ta" aria-pressed={lang === 'ta'} onClick={() => onLanguageChange('ta')}>தமிழ்</button>
            <button type="button" lang="en" aria-label="English" aria-pressed={lang === 'en'} onClick={() => onLanguageChange('en')}>EN</button>
          </div>
        </div>
        <div className="technician-profile-install"><InstallApp lang={lang} /></div>
        <a className="technician-profile-row technician-profile-support" href={`tel:${supportPhone}`}>
          <Lifebuoy size={20} aria-hidden="true" />
          <strong>{say('Contact support', 'ஆதரவைத் தொடர்புகொள்ளவும்')}</strong>
          <ChevronRight className="technician-profile-chevron" size={16} aria-hidden="true" />
        </a>
      </div>
      <div className="technician-profile-actions">
        <Link className="technician-primary" to="/technician/jobs">{say('Go to My Jobs', 'எனது பணிகளுக்குச் செல்லவும்')}<ArrowRight size={19} aria-hidden="true" /></Link>
        <button type="button" onClick={onSignOut}><LogOut size={18} aria-hidden="true" />{say('Log out', 'வெளியேறவும்')}</button>
      </div>
    </div>
  </section>;
}
