import { useEffect, useState } from 'react';
import { Bell, BellSlash, CheckCircle } from '../lib/icons';
import { enableTechnicianPush, disableTechnicianPush, pushDevice } from '../lib/technicianPush';
import type { Language } from '../types';
export function TechnicianPush({ uid, lang, variant = 'jobs' }: { uid: string; lang: Language; variant?: 'jobs' | 'profile' }) {
  const [enabled, setEnabled] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  useEffect(() => {
    const registered = pushDevice()?.uid === uid && typeof Notification !== 'undefined' && Notification.permission === 'granted';
    setEnabled(registered);
    if (variant === 'jobs' && registered) void enableTechnicianPush().catch(() => {});
  }, [uid, variant]);
  return <details className={`technician-push${variant === 'profile' ? ' technician-profile-push' : ''}`} onKeyDown={event => {
    const disclosure = event.currentTarget;
    if (event.key !== 'Escape' || !disclosure.open) return;
    disclosure.open = false;
    disclosure.querySelector('summary')?.focus();
  }}>
    <summary><Bell size={20} aria-hidden="true" />{variant === 'profile'
      ? (lang === 'ta' ? 'பணி அறிவிப்புகள்' : 'Job notifications')
      : enabled
      ? (lang === 'ta' ? 'பணி அறிவிப்பு அமைப்புகள்' : 'Job alert settings')
      : (lang === 'ta' ? 'புதிய பணி அறிவிப்புகளை இயக்கவும்' : 'Enable new job alerts')}</summary>
    <div className="technician-card technician-push-panel">
      <div><strong>{lang === 'ta' ? 'புதிய பணி அறிவிப்புகள்' : 'New job alerts'}</strong><p className="text-xs text-muted">{lang === 'ta' ? 'உங்கள் சேவைப் பகுதிகளில் புதிய பணி வந்ததும் அறியுங்கள்.' : 'Get notified when a request opens in your service areas.'}</p></div>
      <button type="button" className="technician-primary inline-flex items-center gap-2" disabled={busy} onClick={async () => {
    setBusy(true); setError(''); try { if (enabled) await disableTechnicianPush(); else await enableTechnicianPush(); setEnabled(!enabled); } catch (e) { setError(e instanceof Error ? e.message : 'Please retry.'); } finally { setBusy(false); }
      }}>{enabled ? <BellSlash size={18} aria-hidden="true" /> : <Bell size={18} aria-hidden="true" />}{busy ? (lang === 'ta' ? 'காத்திருக்கவும்…' : 'Please wait…') : enabled ? (lang === 'ta' ? 'அறிவிப்புகளை நிறுத்துக' : 'Turn off alerts') : (lang === 'ta' ? 'அறிவிப்புகளை இயக்கு' : 'Enable alerts')}</button>
      {enabled && <span className="technician-phone-badge is-verified"><CheckCircle size={14} aria-hidden="true" />{lang === 'ta' ? 'இந்தச் சாதனத்தில் இயக்கப்பட்டது' : 'Enabled on this device'}</span>}
      {error && <p role="alert" className="technician-postal-warning">{lang === 'ta'
        ? (error.startsWith('Notifications are blocked')
          ? 'உலாவி அமைப்புகளில் அறிவிப்புகளை அனுமதிக்கவும்.'
          : error.startsWith('Use a supported browser')
            ? 'ஆதரிக்கப்படும் உலாவியைப் பயன்படுத்தவும். iPhone-இல் Safari வழியாகச் செயலியை நிறுவவும்.'
            : 'பணி அறிவிப்புகளை மாற்ற முடியவில்லை. மீண்டும் முயலவும்.')
        : error}</p>}
    </div>
  </details>;
}
