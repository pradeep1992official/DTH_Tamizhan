import { createHash } from 'node:crypto';
import { applicationDefault } from 'firebase-admin/app';
import { z } from 'zod';
import { trafficPages, trafficSources } from '../../src/lib/siteTraffic';
import firebaseConfig from '../../firebase-applet-config.json';

const devices = ['Mobile', 'Desktop / tablet'] as const;
export const trafficEventSchema = z.object({
  visitor: z.string().uuid(),
  event: z.string().uuid(),
  page: z.enum(trafficPages),
  source: z.enum(trafficSources),
  device: z.enum(devices),
}).strict();
export type TrafficInput = z.infer<typeof trafficEventSchema>;
type TrafficEntry = Omit<TrafficInput, 'visitor'> & { visitor: string; at: string };
export const dayMs = 86400000;
const offset = 330 * 60000;
export const indiaDay = (date: Date) => new Date(date.getTime() + offset).toISOString().slice(0, 10);
const dateAt = (day: string) => new Date(day + 'T00:00:00+05:30').getTime();
export function trafficRanges(now: Date) {
  const today = indiaDay(now);
  const start = dateAt(today);
  const weekday = new Date(start + offset).getUTCDay();
  return { today, todayStart: start, weekStart: start - ((weekday + 6) % 7) * dayMs, monthStart: start - 29 * dayMs, now: now.getTime() };
}
export function summarizeTraffic(entries: TrafficEntry[], now: Date, incomplete = false) {
  const range = trafficRanges(now);
  const seen = new Set<string>();
  const valid = entries.filter(entry => {
    const time = Date.parse(entry.at);
    if (!Number.isFinite(time) || time < range.monthStart || time > range.now || seen.has(entry.event)) return false;
    seen.add(entry.event); return true;
  });
  const count = (rows: TrafficEntry[]) => ({ visitors: new Set(rows.map(row => row.visitor)).size, pageViews: rows.length });
  const after = (start: number) => valid.filter(row => Date.parse(row.at) >= start);
  const daily = Array.from({ length: 7 }, (_, index) => {
    const date = indiaDay(new Date(range.todayStart - (6 - index) * dayMs));
    return { date, ...count(valid.filter(row => indiaDay(new Date(row.at)) === date)) };
  });
  const last7 = after(range.todayStart - 6 * dayMs);
  const groups = <K extends 'page' | 'source' | 'device'>(key: K, labels: readonly TrafficEntry[K][]) =>
    labels.map(label => ({ label, ...count(last7.filter(row => row[key] === label)) })).sort((a, b) => b.pageViews - a.pageViews);
  // Attribute sources to each browser's earliest recorded page in the period, not repeated internal navigation.
  const attributed = new Set<string>();
  const first = [...last7].sort((a, b) => a.at.localeCompare(b.at)).filter(row => {
    if (attributed.has(row.visitor)) return false; attributed.add(row.visitor); return true;
  });
  return { today: count(after(range.todayStart)), week: count(after(range.weekStart)), last30: count(valid), daily,
    pages: groups('page', trafficPages), devices: groups('device', devices),
    sources: trafficSources.map(label => ({ label, visitors: first.filter(row => row.source === label).length })).sort((a, b) => b.visitors - a.visitors),
    asOf: now.toISOString(), incomplete };
}
const memory: TrafficEntry[] = [];
const limit = 20000;
export function recordTraffic(input: TrafficInput, now = new Date()) {
  const entry: TrafficEntry = { ...input, visitor: createHash('sha256').update(input.visitor).digest('hex'), at: now.toISOString() };
  if (process.env.NODE_ENV === 'production') console.log(JSON.stringify({ severity: 'INFO', dthTraffic: 'v1', ...entry }));
  else { memory.push(entry); if (memory.length > limit) memory.shift(); }
}
type Report = ReturnType<typeof summarizeTraffic>;
let cache: { at: number; value: Report } | undefined;
let pending: Promise<Report> | undefined;
async function queryTraffic(now: Date): Promise<Report> {
  if (process.env.NODE_ENV !== 'production') return summarizeTraffic(memory, now, memory.length === limit);
  const token = await applicationDefault().getAccessToken();
  const project = firebaseConfig.projectId;
  const filter = ['resource.type="cloud_run_revision"', 'resource.labels.service_name="dth-tamizhan"',
    `logName="projects/${project}/logs/run.googleapis.com%2Fstdout"`, 'jsonPayload.dthTraffic="v1"',
    `timestamp >= "${new Date(trafficRanges(now).monthStart).toISOString()}"`, `timestamp <= "${now.toISOString()}"`].join(' AND ');
  const entries: TrafficEntry[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 40; page++) {
    const response = await fetch('https://logging.googleapis.com/v2/entries:list', {
      method: 'POST', headers: { Authorization: `Bearer ${token.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ resourceNames: [`projects/${project}`], filter, orderBy: 'timestamp desc', pageSize: 500, pageToken }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error('Traffic report unavailable');
    const result = await response.json() as { entries?: { jsonPayload?: unknown }[]; nextPageToken?: string };
    for (const item of result.entries || []) {
      const payload = item.jsonPayload as Partial<TrafficEntry> | undefined;
      if (!payload || typeof payload.visitor !== 'string' || !/^[a-f0-9]{64}$/.test(payload.visitor) || typeof payload.at !== 'string') continue;
      if (!trafficEventSchema.omit({ visitor: true }).safeParse({ event: payload.event, page: payload.page, source: payload.source, device: payload.device }).success) continue;
      entries.push(payload as TrafficEntry);
    }
    pageToken = result.nextPageToken;
    if (!pageToken) break;
    if (entries.length >= limit) break;
  }
  return summarizeTraffic(entries, now, Boolean(pageToken));
}
export async function siteTrafficReport() {
  const now = new Date();
  if (cache && now.getTime() - cache.at < 60000 && indiaDay(new Date(cache.at)) === indiaDay(now)) return cache.value;
  if (!pending) pending = queryTraffic(now).then(value => { cache = { at: now.getTime(), value }; return value; }).finally(() => { pending = undefined; });
  return pending;
}
