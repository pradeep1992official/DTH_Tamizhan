import { z } from 'zod';

export const lookupOperators = {
  airtel_dth: 'Airtel DTH', tata_play: 'Tata Play', dish_tv: 'Dish TV',
  sun_direct: 'Sun Direct', videocon_d2h: 'd2h',
} as const;
export const dthLookupInput = z.object({
  mode: z.enum(['demo', 'live']),
  operator: z.enum(['airtel_dth', 'tata_play', 'dish_tv', 'sun_direct', 'videocon_d2h']),
  subscriberId: z.string().trim().regex(/^\d{9,13}$/),
  consent: z.boolean().default(false),
}).strict();
export type DthLookupInput = z.infer<typeof dthLookupInput>;
export type DthLookupProvider = 'way2api' | 'planapi' | 'datayuge';
export const adminDthLookupInput = dthLookupInput.extend({ mode: z.literal('live'), provider: z.enum(['auto', 'way2api', 'planapi', 'datayuge']).default('auto') });
export const lookupProviderNames: Record<DthLookupProvider, string> = { way2api: 'Way2API', planapi: 'EzyTM / PlanAPI', datayuge: 'DataYuge' };
export interface LookupProviderStatus { id: DthLookupProvider; configured: boolean; ready: boolean; note: string }
export interface DthLookupResponse {
  success: boolean;
  mode: 'demo' | 'live';
  outcome: 'found' | 'pending' | 'failed';
  charged: boolean | null;
  reference: string | null;
  error?: string;
  errorCode?: 'account_not_found' | 'invalid_input' | 'provider_unavailable';
  details: Record<string, string> | null;
  /** Provider-echoed request identifier; not included in guest responses. */
  verifiedSubscriberId?: string;
  provider?: DthLookupProvider;
  fallbackSafe?: boolean;
  attempts?: { provider: DthLookupProvider; outcome: 'found' | 'pending' | 'failed'; charged: boolean | null }[];
}

export const customerLookupInput = dthLookupInput.pick({ operator: true, subscriberId: true }).extend({ consent: z.literal(true), detectOperator: z.boolean().default(false) }).strict();
export interface CustomerDthLookupResponse {
  success: boolean;
  details: Record<string, string> | null;
  error?: string;
  cached?: boolean;
  checkedAt?: string;
  operatorMatches?: { operator: DthLookupInput['operator']; name: string }[];
  operatorCheckComplete?: boolean;
}
export function lookupOperatorId(operator: string, _subscriberId: string): DthLookupInput['operator'] | null {
  const resolved = operator;
  if (resolved === 'd2h' || resolved === 'videocon_d2h') return 'videocon_d2h';
  return Object.hasOwn(lookupOperators, resolved) ? resolved as DthLookupInput['operator'] : null;
}

export function normalizeLookupDate(value?: string): string | undefined {
  if (!value) return undefined;
  const text = value.trim();
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|[T\s])/);
  if (iso) {
    const date = new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])));
    return date.toISOString().slice(0, 10);
  }
  const dmy = text.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  if (dmy) {
    const date = new Date(Date.UTC(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1])));
    return date.toISOString().slice(0, 10);
  }
  const date = new Date(text);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : undefined;
}

// Only these customer-facing fields can be displayed by an explicit recharge check.
// Never forward raw provider payloads, phone numbers, account IDs or references.
export const rechargeLookupLabels = {
  name: ['Customer name', 'வாடிக்கையாளர் பெயர்'],
  last_recharge_date: ['Last recharge date', 'கடைசி ரீசார்ஜ் தேதி'],
  next_recharge_date: ['Next recharge date', 'அடுத்த ரீசார்ஜ் தேதி'],
  balance: ['Balance (INR)', 'இருப்பு (ரூபாய்)'],
  plan: ['Current pack', 'தற்போதைய பேக்'],
  monthly_amount: ['Monthly amount (INR)', 'மாதக் கட்டணம் (ரூபாய்)'],
  last_recharge_amount: ['Last recharge amount (INR)', 'கடைசி ரீசார்ஜ் தொகை'],
  switch_off_date: ['Switch-off date', 'சேவை முடியும் தேதி'],
  status: ['Account status', 'கணக்கு நிலை'],
} as const;
export type RechargeLookupDetails = Partial<Record<keyof typeof rechargeLookupLabels, string>>;
export function rechargeLookupDetails(raw: unknown): RechargeLookupDetails {
  if (!raw || typeof raw !== 'object') return {};
  const input = raw as Record<string, unknown>;
  return Object.fromEntries(Object.keys(rechargeLookupLabels).flatMap(key => {
    const value = input[key];
    if (typeof value !== 'string' && typeof value !== 'number') return [];
    if (typeof value === 'number' && !Number.isFinite(value)) return [];
    const text = String(value).trim();
    if (!text || text.length > 160 || /^(?:n\/?a|null|undefined|not available|unavailable|-)$/i.test(text)) return [];
    return [[key, text]];
  }));
}
