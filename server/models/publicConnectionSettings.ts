import { getAdminFirestore } from '../middleware/auth';
import { settingsSchema, type NewConnectionSettings } from '../../src/lib/newConnectionCatalog';
import { ReadCache } from '../utils/readCache';

const cache = new ReadCache<NewConnectionSettings>(30_000, 1, 60_000);
export function clearPublicConnectionSettings() { cache.clear(); }
// Display/config bootstrap only. Checkout and catalog mutations use fresh reads.
export function readPublicConnectionSettings() {
  return cache.get('settings', async () => {
    const snapshot = await getAdminFirestore().doc('appSettings/newConnection').get();
    return settingsSchema.parse(snapshot.data() ?? {});
  });
}
