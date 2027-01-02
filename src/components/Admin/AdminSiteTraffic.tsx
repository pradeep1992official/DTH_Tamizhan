import { useEffect, useState } from 'react';
type Count = { visitors: number; pageViews: number };
type Report = { today: Count; week: Count; last30: Count; daily: ({date: string} & Count)[]; pages: ({label: string} & Count)[]; devices: ({label: string} & Count)[]; sources: {label: string; visitors: number}[]; asOf: string; incomplete: boolean };
const number = (value: number) => value.toLocaleString('en-IN');
export function AdminSiteTraffic({ getAuthHeaders }: { getAuthHeaders: () => Promise<Record<string, string>> }) {
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true); setError(false);
      try {
        const response = await fetch('/api/admin/site-traffic', { headers: await getAuthHeaders(), cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Visitors unavailable');
        const value = await response.json();
        if (!controller.signal.aborted) setReport(value);
      } catch { if (!controller.signal.aborted) { setReport(null); setError(true); } }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load();
    return () => controller.abort();
  }, [getAuthHeaders, version]);
  const max = Math.max(1, ...(report?.daily.map(row => row.visitors) || []));
  return <section className="admin-traffic" aria-labelledby="traffic-heading" aria-busy={loading}>
    <div className="admin-overview-toolbar"><h3 id="traffic-heading">Website traffic</h3><button className="admin-quiet" type="button" disabled={loading} onClick={() => setVersion(v => v + 1)}>Refresh traffic</button></div>
    <p className="admin-traffic-note">Estimated unique browsers that allowed analytics, not signed-in accounts. India time (IST). Admin and technician pages excluded. Data begins when tracking is enabled; reporting may lag by a few minutes.</p>
    {loading && <p role="status">Loading traffic metrics…</p>}
    {error && <p role="alert">Traffic metrics unavailable. Refresh to retry.</p>}
    {!loading && report && <>
      {report.incomplete && <p role="alert">Traffic is above the reporting limit. Counts are lower bounds.</p>}
      <div className="admin-overview-grid">{([['Today', report.today], ['This week (Mon–Sun)', report.week], ['Last 30 days', report.last30]] as const).map(([label, count]) => <div className="admin-overview-card" key={label}><strong>{label}</strong><strong className="admin-traffic-value">{number(count.visitors)}</strong><span>Unique visitors · {number(count.pageViews)} page views</span></div>)}</div>
      <div className="admin-traffic-details">
        <div className="admin-overview-card"><strong>Visitors by day (last 7 days)</strong>{report.daily.map(row => <div className="admin-traffic-row" key={row.date}><span>{row.date.slice(5).split('-').reverse().join('/')}</span><progress max={max} value={row.visitors} aria-label={row.date + ' visitors'} /><b>{number(row.visitors)}</b><span>{number(row.pageViews)} views</span></div>)}</div>
        <div className="admin-overview-card"><strong>Traffic sources (last 7 days)</strong>{report.sources.filter(row => row.visitors > 0).map(row => <div className="admin-traffic-list" key={row.label}><span>{row.label}</span><b>{number(row.visitors)}</b></div>)}{!report.sources.some(row=>row.visitors) && <span>No recorded traffic yet.</span>}</div>
        <div className="admin-overview-card"><strong>Most viewed sections (last 7 days)</strong>{report.pages.map(row => <div className="admin-traffic-list" key={row.label}><span>{row.label}</span><b>{number(row.pageViews)}</b></div>)}</div>
        <div className="admin-overview-card"><strong>Device type (last 7 days, page views)</strong>{report.devices.map(row => <div className="admin-traffic-list" key={row.label}><span>{row.label}</span><b>{number(row.pageViews)}</b></div>)}</div>
      </div>
      <p className="admin-traffic-note">Updated {new Date(report.asOf).toLocaleString('en-IN', {timeZone:'Asia/Kolkata'})} IST</p>
    </>}
  </section>;
}
