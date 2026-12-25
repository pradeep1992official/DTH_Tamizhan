import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown, ChevronRight, Lifebuoy, LogOut, MapPin, Phone, Translate, UserCircle } from '../lib/icons';
import { districtTamil } from '../lib/newConnectionBookingCopy';
import { fetchTechnicianAsset } from '../lib/technicianApi';
import type { TechnicianApplication } from '../lib/technicians';
import { BUSINESS_DETAILS } from '../lib/trustContent';
import type { Language } from '../types';
import { InstallApp } from './InstallApp';
import { TechnicianPush } from './TechnicianPush';

export function TechnicianProfile({ application, lang, onLanguageChange, onSignOut, onOpenAuth }: {
  application: Pick<TechnicianApplication, 'uid' | 'name' | 'phone' | 'phoneVerified' | 'pincodes' | 'serviceAreas' | 'photoAssetId'>;
  lang: Language;
  onLanguageChange: (language: Language) => void;
  onSignOut: () => void;
  onOpenAuth: () => void;
}) {
  const say = (en: string, ta: string) => lang === 'ta' ? ta : en;
  const { uid, name, phone, phoneVerified, pincodes, serviceAreas, photoAssetId } = application;
  const supportPhone = BUSINESS_DETAILS.phone.replace(/[^+0-9]/g, '');
  const [photo, setPhoto] = useState<{ assetId: string; url: string } | null>(null);
  const photoUrl = photo?.assetId === photoAssetId ? photo?.url : undefined;

  useEffect(() => {
    if (!photoAssetId) return;
    const desktop = window.matchMedia('(min-width: 740px)');
    const controller = new AbortController();
    let requested = false;
    let objectUrl: string | undefined;
    const loadPhoto = () => {
      if (!desktop.matches || requested) return;
      requested = true;
      void fetchTechnicianAsset(photoAssetId, controller.signal).then(blob => {
        if (controller.signal.aborted || !['image/jpeg', 'image/png'].includes(blob.type)) return;
        objectUrl = URL.createObjectURL(blob);
        setPhoto({ assetId: photoAssetId, url: objectUrl });
      }).catch(() => {
        // Keep the profile icon if the private photo is unavailable.
      });
    };
    loadPhoto();
    desktop.addEventListener('change', loadPhoto);
    return () => {
      desktop.removeEventListener('change', loadPhoto);
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photoAssetId]);

  return <section className="technician-page technician-profile-page">
    <h1>{say('My Technician Profile', 'எனது தொழில்நுட்ப நிபுணர் சுயவிவரம்')}</h1>
    <div className="technician-profile-layout">
      <header className="technician-profile-identity">
        <div className="technician-profile-avatar">
          {photoUrl && <img src={photoUrl} alt="" onError={() => setPhoto(null)} />}
          <UserCircle size={48} weight="duotone" aria-hidden="true" />
        </div>
        <div>
          <h2>{name}</h2>
          <span className="technician-phone-badge is-verified technician-profile-active">{say('Approved & Active', 'அங்கீகரிக்கப்பட்டு செயல்பாட்டில் உள்ளது')}</span>
        </div>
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
