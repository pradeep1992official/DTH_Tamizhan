import { settingsSchema, type CatalogData } from '../../src/lib/newConnectionCatalog';

export function packInformationFixture(): CatalogData {
  const brand = { id: 'airtel', name: 'Airtel DTH', slug: 'airtel', active: true, sortOrder: 0, logoUrl: '', description: 'Published Airtel connection packs.', supportsSD: true, supportsHD: true, serviceNote: '' };
  const pack = { id: 'pack-one', name: 'Tamil Family HD - FULL SET', brandId: 'airtel', active: true, sortOrder: 0, type: 'HD' as const, boxType: 'HD' as const, packageType: 'full_set' as const, language: 'Tamil', region: 'Tamil Nadu', pricingOptions: [{ validityDays: 30, validityMonths: 1, price: 2000 }, { validityDays: 90, validityMonths: 3, price: 2500 }], channelIds: ['one', 'hidden', 'one'], highlights: ['Check the listed equipment before booking.'], monthlyPrice: 2000, channelCount: 99, hdChannelCount: 99, payChannelCount: 99, freeChannelCount: 0, updatedAt: '2026-11-01T00:00:00Z', priceLastVerifiedAt: null };
  return { brands: [brand, { ...brand, id: 'hidden-brand', slug: 'hidden', active: false }],
    packs: [pack, { ...pack, id: 'second', name: 'Tamil Box Only', packageType: 'only_box' }, { ...pack, id: 'inactive', name: 'Inactive pack', active: false }, { ...pack, id: 'sample', name: 'SAMPLE demonstration pack' }, { ...pack, id: 'hidden-brand-pack', name: 'Hidden brand pack', brandId: 'hidden-brand' }],
    channels: [{ id: 'one', name: 'Tamil Channel HD', language: 'Tamil', genre: 'Entertainment', isHD: true, isPay: true, logoUrl: '', active: true, sortOrder: 0 }, { id: 'hidden', name: 'Hidden Channel', language: 'Tamil', genre: 'Entertainment', isHD: false, isPay: false, logoUrl: '', active: false, sortOrder: 0 }],
    equipment: [], settings: settingsSchema.parse({}) };
}
