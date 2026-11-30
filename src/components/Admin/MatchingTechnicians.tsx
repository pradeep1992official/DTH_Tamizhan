import { useState } from 'react';
import { Users, MapPin } from '@phosphor-icons/react';

type Match = { uid: string; name: string; phone: string; city: string; experienceYears: number };
export function MatchingTechnicians({ requestId, getAuthHeaders }: { requestId: string; getAuthHeaders: () => Promise<Record<string, string>> }) {
  const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [matches, setMatches] = useState<Match[]>([]); const [cursor, setCursor] = useState<string | null>(null);
  async function load(more = false) {
    setOpen(true); setBusy(true); setError('');
    try {
      const response = await fetch(`/api/admin/tickets/service-records/${encodeURIComponent(requestId)}/technicians${more && cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, { headers: await getAuthHeaders(), cache: 'no-store' });
      const data = await response.json(); if (!response.ok || !data.success) throw new Error(data.error || 'Please retry.');
      setMatches(old => more ? [...old, ...data.technicians] : data.technicians); setCursor(data.nextCursor);
    } catch (error) { setError(error instanceof Error ? error.message : 'Please retry.'); } finally { setBusy(false); }
  }
  return <div className="technician-matches"><button type="button" className="technician-match-button" disabled={busy} aria-expanded={open} onClick={() => open ? setOpen(false) : void load()}><Users size={16} aria-hidden="true" />{open ? 'Hide technicians' : 'Find technicians'}</button>{open && <div className="technician-postal-results">{busy && <p role="status">Finding technicians…</p>}{error && <p role="alert">{error}<button type="button" onClick={() => void load()}>Retry</button></p>}{!busy && !error && !matches.length && <p>No approved, active technicians cover this PIN code.</p>}{matches.map(match => <div className="technician-postal-area" key={match.uid}><MapPin size={16} aria-hidden="true" /><div><strong>{match.name}</strong><span>{match.city} · {match.experienceYears} years</span><a href={`tel:+91${match.phone}`}>{match.phone}</a></div></div>)}{cursor && <button type="button" disabled={busy} onClick={() => void load(true)}>Load more technicians</button>}</div>}</div>;
}
