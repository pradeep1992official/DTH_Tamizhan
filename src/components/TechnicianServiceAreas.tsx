import { useEffect, useState } from 'react';
import { MapPin, WarningCircle } from '@phosphor-icons/react';
import { technicianApi } from '../lib/technicianApi';
import { serviceAreaIssue, type TechnicianServiceArea } from '../lib/technicianServiceAreas';

export function TechnicianServiceAreas({ pins }: { pins: string[] }) {
  const [areas, setAreas] = useState<TechnicianServiceArea[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const key = pins.join(',');
  useEffect(() => {
    const controller = new AbortController(); setAreas([]); setError('');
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
    {areas.map((area, index) => <div className="technician-postal-area" key={area.pincode}><MapPin size={17} aria-hidden="true" /><div><strong>{area.pincode}</strong><span>{area.district}{index === 0 ? ' · Base district' : ''}</span><small>{area.postOffices.slice(0, 3).join(', ')}{area.postOffices.length > 3 ? ` +${area.postOffices.length - 3} more` : ''}</small></div></div>)}
    {issue && <p className="technician-postal-warning" role="alert"><WarningCircle size={19} aria-hidden="true" />{issue}</p>}
  </div>;
}
