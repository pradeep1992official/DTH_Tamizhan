import { useEffect, useState } from 'react';
import { Bell, BellSlash, CheckCircle } from '@phosphor-icons/react';
import { enableTechnicianPush, disableTechnicianPush, pushDevice } from '../lib/technicianPush';
import type { Language } from '../types';
export function TechnicianPush({ uid, lang }: { uid: string; lang: Language }) {
  const [enabled, setEnabled] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  useEffect(() => {
    setEnabled(pushDevice()?.uid === uid && typeof Notification !== 'undefined' && Notification.permission === 'granted');
    if (pushDevice()?.uid === uid && typeof Notification !== 'undefined' && Notification.permission === 'granted') void enableTechnicianPush().catch(() => {});
  }, [uid]);
  return <div className="technician-card technician-push"><div className="flex items-center gap-2"><Bell size={21} aria-hidden="true" /><div><strong>{lang === 'ta' ? 'புதிய பணி அறிவிப்புகள்' : 'New job alerts'}</strong><p className="text-xs text-muted">{lang === 'ta' ? 'உங்கள் சேவைப் பகுதிகளில் புதிய பணி வந்ததும் அறியுங்கள்.' : 'Get notified when a request opens in your service areas.'}</p></div></div><button type="button" className="technician-primary inline-flex items-center gap-2" disabled={busy} onClick={async () => {
    setBusy(true); setError(''); try { if (enabled) await disableTechnicianPush(); else await enableTechnicianPush(); setEnabled(!enabled); } catch (e) { setError(e instanceof Error ? e.message : 'Please retry.'); } finally { setBusy(false); }
  }}>{enabled ? <BellSlash size={18} aria-hidden="true" /> : <Bell size={18} aria-hidden="true" />}{busy ? 'Please wait…' : enabled ? (lang === 'ta' ? 'அறிவிப்புகளை நிறுத்துக' : 'Turn off alerts') : (lang === 'ta' ? 'அறிவிப்புகளை இயக்கு' : 'Enable alerts')}</button>{enabled && <span className="technician-phone-badge is-verified"><CheckCircle size={14} aria-hidden="true" />{lang === 'ta' ? 'இந்தச் சாதனத்தில் இயக்கப்பட்டது' : 'Enabled on this device'}</span>}{error && <p role="alert" className="technician-postal-warning">{error}</p>}</div>;
}
