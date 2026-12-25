import { useEffect, useState } from 'react';
import { MapPin, WarningCircle } from '../lib/icons';
import { technicianApi } from '../lib/technicianApi';
import { serviceAreaIssue, type TechnicianServiceArea } from '../lib/technicianServiceAreas';
import { districtTamil } from '../lib/newConnectionBookingCopy';
import type { Language } from '../types';

export function TechnicianServiceAreas({ pins, lang = 'en' }: { pins: string[]; lang?: Language }) {
  const [areas, setAreas] = useState<TechnicianServiceArea[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const key = pins.join(',');
  useEffect(() => {
    const controller = new AbortController(); setAreas([]); setError(''); setExpanded(new Set());
    if (!key) { setLoading(false); return; }
    setLoading(true);
    void Promise.all(key.split(',').map(pin => technicianApi(`/api/technician/pincodes/${encodeURIComponent(pin)}`, undefined, controller.signal).then(result => result.area as TechnicianServiceArea)))
      .then(result => { if (!controller.signal.aborted) setAreas(result); })
      .catch(error => { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'PIN code lookup failed.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [key]);
  const issue = error || serviceAreaIssue(areas);
  return <div className="technician-postal-results">
    {loading && <p role="status">{lang === 'ta' ? 'அஞ்சல் பகுதிகள் சரிபார்க்கப்படுகின்றன…' : 'Checking postal locations…'}</p>}
    {areas.map((area, index) => {
      const isExpanded = expanded.has(area.pincode);
      const district = lang === 'ta' ? districtTamil[area.district] || area.district : area.district;
      const base = lang === 'ta' ? 'முதன்மை மாவட்டம்' : 'Base district';
      return <div className="technician-postal-area" key={area.pincode}><MapPin size={17} aria-hidden="true" /><div>
        <strong>{area.pincode}</strong><span>{district}{index === 0 && ` · ${base}`}</span>
        <small>{(isExpanded ? area.postOffices : area.postOffices.slice(0, 3)).join(', ')}</small>
        {area.postOffices.length > 3 && <button type="button" className="technician-localities-toggle" aria-expanded={isExpanded}
          aria-label={lang === 'ta' ? `${area.pincode} பகுதிகள் ${isExpanded ? 'குறைத்துக் காட்டு' : 'அனைத்தையும் காட்டு'}` : `${isExpanded ? 'Show fewer' : 'Show all'} localities for PIN ${area.pincode}`}
          onClick={() => setExpanded(current => { const next = new Set(current); if (next.has(area.pincode)) next.delete(area.pincode); else next.add(area.pincode); return next; })}>
          {lang === 'ta' ? (isExpanded ? 'குறைத்துக் காட்டு' : `மேலும் ${area.postOffices.length - 3}`) : (isExpanded ? 'Show less' : `+${area.postOffices.length - 3} more`)}
        </button>}
      </div></div>;
    })}
    {issue && <p className="technician-postal-warning" role="alert"><WarningCircle size={19} aria-hidden="true" />{lang === 'ta'
      ? (error ? 'அஞ்சல் பகுதிகளைச் சரிபார்க்க முடியவில்லை. மீண்டும் முயலவும்.' : 'அஞ்சல் குறியீடுகள் முதன்மை மாவட்டத்திலோ அதன் அண்டை மாவட்டங்களிலோ உள்ளனவா எனச் சரிபார்க்கவும்.')
      : issue}</p>}
  </div>;
}
