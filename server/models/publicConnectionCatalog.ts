import { Timestamp } from 'firebase-admin/firestore';
import { z } from 'zod';
import { catalogCollections, catalogKinds, brandSchema, channelSchema, equipmentSchema, publicPackSchema, type CatalogData } from '../../src/lib/newConnectionCatalog';
import { queryRecords } from '../queries';
import { ReadCache } from '../utils/readCache';
import { readPublicConnectionSettings } from './publicConnectionSettings';

const cache = new ReadCache<CatalogData>(30_000, 1, 60_000);
export function clearPublicConnectionCatalog() { cache.clear(); }
function wire(value: any): any {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(wire);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, wire(item)]));
  return value;
}
const schemas = { brands: brandSchema, packs: publicPackSchema, channels: channelSchema, equipment: equipmentSchema };
export function readPublicConnectionCatalog(): Promise<CatalogData> {
  return cache.get('catalog', async () => {
    const result = { settings: await readPublicConnectionSettings() } as CatalogData;
    await Promise.all(catalogKinds.map(async kind => {
      const rows = await queryRecords<Record<string, unknown>>(catalogCollections[kind], [{ field: 'active', op: 'eq', value: true }]);
      // Explicit public schemas strip unrecognized fields; never return raw data.
      (result[kind] as unknown[]) = rows.map(row => ({ ...schemas[kind].parse(wire(row)), id: z.string().min(1).parse(row.id) }));
    }));
    return result;
  });
}
