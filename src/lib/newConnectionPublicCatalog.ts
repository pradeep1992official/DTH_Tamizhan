import { z } from 'zod';
import config from '../../firebase-applet-config.json';
import { brandSchema, channelSchema, equipmentSchema, publicPackSchema, settingsSchema, type CatalogData } from './newConnectionCatalog';
import { visibleCatalog } from './newConnectionBrowse';

const TTL = 5 * 60 * 1000;
const KEY = `dth:new-connection:v3:${config.projectId}:${config.firestoreDatabaseId}`;
let memory: { expires: number; data: CatalogData } | null = null;
let pending: Promise<CatalogData> | null = null;
const schemas = { brands: brandSchema, packs: publicPackSchema, channels: channelSchema, equipment: equipmentSchema };
function validate(data: CatalogData): CatalogData {
  const result = { settings: settingsSchema.parse(data.settings) } as CatalogData;
  for (const kind of Object.keys(schemas) as (keyof typeof schemas)[]) {
    (result[kind] as unknown[]) = data[kind].filter(row => row.active === true).map(row => ({ ...schemas[kind].parse(row), id: z.string().min(1).parse(row.id) }));
  }
  return result;
}
function reportCounts(data: CatalogData) {
  if (!import.meta.env?.DEV) return;
  for (const item of visibleCatalog(data)) if (Object.entries(item.counts).some(([key, value]) => item.pack[key as keyof typeof item.counts] !== value)) console.warn(`[New connection] Pack ${item.pack.id}: stored channel counts differ from active, visible channels. Showing visible counts.`);
}
export async function loadPublicCatalog(): Promise<CatalogData> {
  if (memory && memory.expires > Date.now()) return memory.data;
  if (pending) return pending;
  try {
    const cached = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (cached?.expires > Date.now() && cached.expires <= Date.now() + TTL) { const data = validate(cached.data); memory = { expires: cached.expires, data }; reportCounts(data); return data; }
  } catch { /* Storage may be disabled, full or contain an older schema. */ }
  pending = (async () => {
    const response = await fetch('/api/new-connection/catalog');
    if (!response.ok) throw new Error('Catalog is unavailable');
    const payload = await response.json();
    if (payload.success !== true) throw new Error('Catalog is unavailable');
    const result = validate(payload.catalog);
    memory = { expires: Date.now() + TTL, data: result };
    try { sessionStorage.setItem(KEY, JSON.stringify(memory)); } catch { /* Memory cache remains available. */ }
    reportCounts(result); return result;
  })();
  try { return await pending; } finally { pending = null; }
}
