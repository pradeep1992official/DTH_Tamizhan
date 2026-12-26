import { getAdminFirestore } from '../middleware/auth';
import { defaultServiceBrands, serviceBrandsSchema } from '../../src/lib/serviceBrands';
import { ReadCache } from '../utils/readCache';
const displayCache = new ReadCache<Awaited<ReturnType<typeof readServiceBrands>>>(30_000, 1, 60_000);
// Public display only; validation continues to use the fresh reader below.
export function readPublicServiceBrands() { return displayCache.get('brands', readServiceBrands); }
export async function readServiceBrands() {
  const snapshot = await getAdminFirestore().collection('server_service_config').doc('brands').get();
  // Only missing config falls back; database or malformed-config errors fail closed.
  if (!snapshot.exists) return defaultServiceBrands;
  const values = snapshot.data()?.brands;
  return serviceBrandsSchema.parse(Array.isArray(values) ? values.map(value => ({ ...value, customerCarePhone: value.customerCarePhone ?? defaultServiceBrands.find(brand => brand.id === value.id)?.customerCarePhone ?? '' })) : values);
}
export async function saveServiceBrands(input: unknown, uid: string) {
  const brands = serviceBrandsSchema.parse(input);
  await getAdminFirestore().collection('server_service_config').doc('brands').set({ brands, updatedBy: uid, updatedAt: new Date().toISOString() });
  displayCache.clear();
  return brands;
}
