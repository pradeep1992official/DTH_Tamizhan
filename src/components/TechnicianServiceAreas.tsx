import { useEffect, useState } from 'react';
import { MapPin, WarningCircle } from '@phosphor-icons/react';
import { technicianApi } from '../lib/technicianApi';
import { serviceAreaIssue, type TechnicianServiceArea } from '../lib/technicianServiceAreas';

export function TechnicianServiceAreas({ pins }: { pins: string[] }) {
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
    {loading && <p role="status">Checking postal locations…</p>}
    {areas.map((area, index) => <div className="technician-postal-area" key={area.pincode}><MapPin size={17} aria-hidden="true" /><div><strong>{area.pincode}</strong><span>{area.district}{index === 0 ? ' · Base district' : ''}</span><small>{(expanded.has(area.pincode) ? area.postOffices : area.postOffices.slice(0, 3)).join(', ')}</small>{area.postOffices.length > 3 && <button type="button" className="technician-localities-toggle" aria-expanded={expanded.has(area.pincode)} aria-label={`${expanded.has(area.pincode) ? 'Show fewer' : 'Show all'} localities for PIN ${area.pincode}`} onClick={() => setExpanded(current => { const next = new Set(current); if (next.has(area.pincode)) next.delete(area.pincode); else next.add(area.pincode); return next; })}>{expanded.has(area.pincode) ? 'Show less' : `+${area.postOffices.length - 3} more`}</button>}</div></div>)}
    {issue && <p className="technician-postal-warning" role="alert"><WarningCircle size={19} aria-hidden="true" />{issue}</p>}
  </div>;
}
