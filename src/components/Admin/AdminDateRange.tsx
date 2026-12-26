export function AdminDateRange({ from, to, onFrom, onTo }: {
  from: string; to: string; onFrom: (value: string) => void; onTo: (value: string) => void;
}) {
  return <>
    <label className="text-sm">From (IST)<input type="date" className="block min-h-11 rounded border border-rule px-2" value={from} max={to || undefined} onChange={event => onFrom(event.target.value)} /></label>
    <label className="text-sm">To (IST)<input type="date" className="block min-h-11 rounded border border-rule px-2" value={to} min={from || undefined} onChange={event => onTo(event.target.value)} /></label>
  </>;
}
