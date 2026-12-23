import type { DthOperatorId, PlanCatalogItem } from '../types';
import type { PageMetadata } from './pageMetadata';
import { catalogSlug, type NewConnectionSettings } from './newConnectionCatalog';
import { canonicalDistrict } from './technicianServiceAreas';
import { validateCatalogPack } from './catalog';
import { serviceTitle, searchDescription, shortSearchText } from './seoText';

export interface OperatorPage { id: DthOperatorId; slug: string; name: string; matches: string[] }
export const operatorPages: OperatorPage[] = [
  { id: 'tata_play', slug: 'tata-play', name: 'Tata Play', matches: ['tataplay', 'tatasky'] },
  { id: 'airtel_dth', slug: 'airtel-dth', name: 'Airtel DTH', matches: ['airtel'] },
  { id: 'sun_direct', slug: 'sun-direct', name: 'Sun Direct', matches: ['sundirect'] },
  { id: 'dish_tv', slug: 'dish-tv', name: 'Dish TV', matches: ['dishtv'] },
  { id: 'd2h', slug: 'd2h', name: 'd2h', matches: ['d2h'] },
];
export const operatorPagePath = (operator: OperatorPage) => '/operators/' + operator.slug;
export const findOperatorPage = (path: string) => operatorPages.find(operator => operatorPagePath(operator) === path);
export function matchesOperator(operator: OperatorPage, name: string) { const value = name.toLowerCase().replace(/[^a-z0-9]/g, ''); return operator.matches.some(key => value.includes(key)); }
export const rechargeOfferPaths = ['/offers/6-month-dth-recharge', '/offers/12-month-dth-recharge'];
export const offerMonths = (path: string): 6 | 12 | undefined => path === rechargeOfferPaths[0] ? 6 : path === rechargeOfferPaths[1] ? 12 : undefined;
export const isSearchLandingPath = (path: string) => path === '/areas' || path === '/service-request' || path === '/operators' || !!findOperatorPage(path) || !!offerMonths(path) || path === '/recharge-packs';

export interface PublishedServiceArea { name: string; path: string }
export function publishedServiceAreas(settings: Pick<NewConnectionSettings, 'serviceableDistricts'>): PublishedServiceArea[] {
  return [...new Set((settings.serviceableDistricts ?? []).map(canonicalDistrict).filter(Boolean))].sort().map(name => ({ name, path: '/areas/' + catalogSlug(name) }));
}
export function serviceAreaMetadata(area: PublishedServiceArea): PageMetadata {
  return { path: area.path, status: 200, noindex: false, title: serviceTitle('DTH Installation', area.name), description: searchDescription(`Check DTH installation guidance for ${area.name} district, compare connection packs and confirm service at your full address and pincode.`) };
}

export interface RechargePackOption { id: string; months: 1 | 3 | 6 | 12; price: number; channels?: number; hdChannels?: number; highlights: string[] }
export interface RechargePackInformation { path: string; operator: OperatorPage; name: string; type: string; options: RechargePackOption[] }
export function publishedRechargePacks(rows: PlanCatalogItem[]): RechargePackInformation[] {
  const groups = new Map<string, RechargePackInformation>();
  const conflicts = new Set<string>();
  for (const row of rows) {
    const operator = operatorPages.find(item => item.id === row.operator);
    if (!operator || !['HD', 'SD'].includes(row.pack_type) || !row.id || ['catalog_state', 'custom'].includes(row.id) || /\bSAMPLE\b/i.test(row.plan_name || '') || validateCatalogPack(row).length) continue;
    const family = catalogSlug(row.plan_family || row.plan_name);
    if (!family) continue;
    const path = `/recharge-packs/${operator.slug}/${family}-${row.pack_type.toLowerCase()}`;
    let pack = groups.get(path);
    if (!pack) { pack = { path, operator, name: row.plan_name, type: row.pack_type, options: [] }; groups.set(path, pack); }
    const previous = pack.options.find(option => option.months === row.duration_months);
    if (previous) {
      if (previous.price !== (row.amount ?? row.price) || previous.channels !== row.channel_count || previous.hdChannels !== row.hd_channel_count || JSON.stringify(previous.highlights) !== JSON.stringify(row.channel_list || [])) conflicts.add(path);
      continue;
    }
    pack.options.push({ id: row.id, months: row.duration_months, price: row.amount ?? row.price!, channels: row.channel_count, hdChannels: row.hd_channel_count, highlights: Array.isArray(row.channel_list) ? row.channel_list.filter(channel => typeof channel === 'string') : [] });
  }
  return [...groups.values()].filter(pack => !conflicts.has(pack.path)).map(pack => ({ ...pack, options: pack.options.sort((a, b) => a.months - b.months) })).sort((a, b) => a.operator.name.localeCompare(b.operator.name) || a.name.localeCompare(b.name));
}
export function searchLandingMetadata(path: string, recharge: boolean): PageMetadata {
  const operator = findOperatorPage(path); const months = offerMonths(path);
  const service = path === '/areas' ? 'DTH Service Areas' : path === '/service-request' ? 'DTH Service Request' : operator ? `${operator.name}${operator.name.includes('DTH') ? '' : ' DTH'} Packs` : months ? `${months}-Month DTH Recharge` : path === '/recharge-packs' ? 'DTH Recharge Pack Details' : 'DTH Operators & Packs';
  const description = operator ? `Compare ${operator.name} packs, check published prices and channels, and find connection or service-request help in Tamil Nadu.` : months ? `Compare ${months}-month DTH recharge plans and current discount availability. Check validity, price and the amount payable before recharging.` : path === '/recharge-packs' ? 'Compare published DTH recharge packs by operator, price, validity and channel information. Check the details before choosing a plan.' : 'Explore Tata Play, Airtel DTH, Sun Direct, Dish TV and d2h. Find published pack details, new connections and support options.';
  return { path, status: 200, noindex: (!!months || path === '/recharge-packs') && !recharge, title: serviceTitle(service), description: searchDescription(path === '/areas' ? 'Find the districts listed in our current installation service areas. Compare packs and confirm coverage for your address before booking.' : path === '/service-request' ? 'Raise a DTH service request for signal, installation, booking or payment issues. Review the help options and track replies in My Support Requests.' : description) };
}
export function rechargePackMetadata(pack: RechargePackInformation): PageMetadata {
  return { path: pack.path, status: 200, noindex: false, title: serviceTitle(`${pack.operator.name} ${pack.name}`, 'Tamil Nadu', pack.type), description: searchDescription(`Review ${shortSearchText(pack.operator.name + ' ' + pack.name, 50)} recharge prices and available durations. Check listed channels and the amount payable before recharging.`) };
}
