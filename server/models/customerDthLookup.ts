import { documentKey } from '../persistence';
import { getAdminFirestore } from '../middleware/auth';
import { lookupDth } from './dthLookup';
import type { DthLookupInput, DthLookupResponse, CustomerDthLookupResponse } from '../../src/lib/dthLookup';
import { lookupOperators } from '../../src/lib/dthLookup';

// Short-lived, per-account memory cache. No customer lookup profiles are written to disk.
const cache = new Map<string, { until: number; result: CustomerDthLookupResponse; response?: DthLookupResponse }>();
const pending = new Map<string, Promise<CustomerDthLookupResponse>>();
const providerPending = new Map<string, Promise<DthLookupResponse>>();
const providerResponses = new Map<string, { until: number; response: DthLookupResponse }>();
const generations = new Map<string, symbol>();
function lookupGeneration(key: string, replace = false) {
  let generation = generations.get(key);
  if (!generation || replace) {
    generation = Symbol();
    generations.delete(key);
    if (generations.size >= 2000) generations.delete(generations.keys().next().value!);
    generations.set(key, generation);
  }
  return generation;
}
export async function sharedProviderLookup(uid: string, input: DthLookupInput): Promise<DthLookupResponse> {
  const key = documentKey(`${uid}:${input.operator}:${input.subscriberId}`);
  const generation = lookupGeneration(key);
  const previous = cache.get(key);
  if (previous && previous.until > Date.now() && previous.response) return previous.response;
  for (const [id, entry] of providerResponses) if (entry.until <= Date.now()) providerResponses.delete(id);
  const recent = providerResponses.get(key);
  if (recent) return recent.response;
  let request = providerPending.get(key);
  if (!request) {
    request = Promise.resolve().then(() => lookupDth(input, 'auto', () => reserveBudget(uid)));
    providerPending.set(key, request);
  }
  try {
    const response = await request;
    if (generations.get(key) !== generation) {
      // A verified update owns both caches now; never restore the old response.
      const newer = providerResponses.get(key);
      return newer && newer.until > Date.now() ? newer.response : response;
    }
    if (providerResponses.size >= 1000) providerResponses.delete(providerResponses.keys().next().value!);
    providerResponses.set(key, { until: Date.now() + (response.success ? 5 * 60_000 : 60_000), response });
    return response;
  }
  finally { if (providerPending.get(key) === request) providerPending.delete(key); }
}
const allowedFields = ['name', 'balance', 'plan', 'monthly_amount', 'next_recharge_date', 'last_recharge_date', 'last_recharge_amount', 'switch_off_date', 'status'];
export class LookupLimitError extends Error {}
function publicDetails(response: DthLookupResponse) {
  return response.success && response.details ? Object.fromEntries(allowedFields.filter(field => response.details![field] !== undefined).map(field => [field, response.details![field]])) : null;
}
// A fresh successful admin check supersedes any older customer response, only for
// that authenticated account and the exact operator/subscriber combination.
export function rememberVerifiedCustomerLookup(uid: string, input: Pick<DthLookupInput, 'operator' | 'subscriberId'>, response: DthLookupResponse, expectedGeneration?: symbol) {
  if (!uid || !response.success || response.mode !== 'live' || !response.details) return;
  const key = documentKey(`${uid}:${input.operator}:${input.subscriberId}`);
  if (expectedGeneration && generations.get(key) !== expectedGeneration) return;
  if (!expectedGeneration) lookupGeneration(key, true);
  if (cache.size >= 1000) cache.delete(cache.keys().next().value!);
  cache.set(key, { until: Date.now() + 5 * 60_000, result: { success: true, details: publicDetails(response), cached: false, checkedAt: new Date().toISOString() } });
  if (providerResponses.size >= 1000) providerResponses.delete(providerResponses.keys().next().value!);
  providerResponses.set(key, { until: Date.now() + 5 * 60_000, response });
}
async function reserveBudget(uid: string) {
  const day = new Date().toISOString().slice(0, 10);
  const configured = Number(process.env.DTH_CUSTOMER_LOOKUP_DAILY_LIMIT || 100);
  const appLimit = Number.isSafeInteger(configured) && configured > 0 ? Math.min(configured, 500) : 100;
  const db = getAdminFirestore();
  const budgets = [[`user:${uid}`, uid.startsWith('checkout-guest:') ? 8 : 20], ['app', appLimit]].map(([scope, limit]) => ({
    ref: db.collection('server_runtime').doc(documentKey(`dth-lookup:${scope}:${day}`)), limit: Number(limit),
  }));
  await db.runTransaction(async tx => {
    // Read and validate both allowances before staging either increment. A
    // rejected application reservation or failed commit must spend neither.
    const snapshots = await Promise.all(budgets.map(budget => tx.get(budget.ref)));
    const counts = snapshots.map(snapshot => snapshot.data()?.count ?? 0);
    for (let index = 0; index < budgets.length; index++) {
      if (!Number.isSafeInteger(counts[index]) || counts[index] < 0) throw new Error('Lookup budget unavailable.');
      if (counts[index] >= budgets[index].limit) throw new LookupLimitError('Daily lookup limit reached. You can still enter your details manually.');
    }
    budgets.forEach((budget, index) => tx.set(budget.ref, { count: counts[index] + 1, day }));
  });
}
export async function customerDthLookup(uid: string, input: Pick<DthLookupInput, 'operator' | 'subscriberId'> & { detectOperator?: boolean }): Promise<CustomerDthLookupResponse> {
  const baseKey = documentKey(`${uid}:${input.operator}:${input.subscriberId}`);
  const key = input.detectOperator ? documentKey(`${uid}:${input.operator}:${input.subscriberId}:detect`) : baseKey;
  const now = Date.now();
  for (const [id, entry] of cache) if (entry.until <= now) cache.delete(id);
  const verified = cache.get(baseKey);
  const found = verified?.result.success ? verified : cache.get(key);
  if (found) return { ...found.result, cached: true };
  const running = pending.get(key);
  if (running) return running;
  const generation = lookupGeneration(baseKey);
  const job = (async () => {
    const providerInput = { operator: input.operator, subscriberId: input.subscriberId, mode: 'live' as const, consent: true };
    const response = await sharedProviderLookup(uid, providerInput);
    const details = publicDetails(response);
    const result: CustomerDthLookupResponse = {
      success: response.success, details, cached: false, checkedAt: new Date().toISOString(),
      ...(!response.success && { error: response.errorCode === 'account_not_found' ? 'No account was found. Check the selected operator and customer/subscriber ID, or continue manually.'
        : response.errorCode === 'invalid_input' ? 'Check the selected operator and customer/subscriber ID, or continue manually.'
        : response.errorCode === 'provider_unavailable' ? 'Account verification is unavailable from the lookup provider. This does not mean your customer ID is incorrect. You can continue manually.'
        : 'The details check is delayed. Please wait before trying again, or continue manually.' }),
    };
    if (input.detectOperator && !response.success && response.outcome === 'failed') {
      const operators = (Object.keys(lookupOperators) as DthLookupInput['operator'][]).filter(operator => operator !== input.operator);
      const checks = await Promise.allSettled(operators.map(async operator => {
        const existing = cache.get(documentKey(`${uid}:${operator}:${input.subscriberId}`));
        if (existing?.result.success && existing.until > Date.now()) return { operator, found: true, complete: true };
        const otherInput = { ...providerInput, operator };
        const otherGeneration = lookupGeneration(documentKey(`${uid}:${operator}:${input.subscriberId}`));
        const other = await sharedProviderLookup(uid, otherInput);
        const returnedId = (other.verifiedSubscriberId ?? other.details?.customer_id)?.replace(/[\s-]/g, '');
        const found = other.success && !!other.details && (!returnedId || returnedId === input.subscriberId);
        if (found) rememberVerifiedCustomerLookup(uid, otherInput, other, otherGeneration);
        return { operator, found, complete: found || (other.outcome === 'failed' && ['account_not_found', 'invalid_input'].includes(other.errorCode || '')) };
      }));
      result.operatorMatches = checks.flatMap(check => check.status === 'fulfilled' && check.value.found ? [{ operator: check.value.operator, name: lookupOperators[check.value.operator] }] : []);
      result.operatorCheckComplete = checks.every(check => check.status === 'fulfilled' && check.value.complete);
      if (result.operatorMatches.length) result.error = `The selected ${lookupOperators[input.operator]} account could not be verified. An account was found with ${result.operatorMatches.map(match => match.name).join(', ')}. Confirm the correct operator before continuing.`;
    }
    if (generations.get(baseKey) !== generation) {
      const newer = cache.get(baseKey);
      if (newer && newer.until > Date.now()) return { ...newer.result, cached: true };
      // The newer entry may have expired or been evicted, but this obsolete
      // request must still never repopulate either cache.
      return result;
    }
    if (response.success) rememberVerifiedCustomerLookup(uid, providerInput, response, generation);
    if (cache.size >= 1000) cache.delete(cache.keys().next().value!);
    // A slower failing request must not replace a newer successful admin check.
    const newer = cache.get(baseKey);
    if (!result.success && newer?.result.success && newer.until > Date.now()) return { ...newer.result, cached: true };
    cache.set(key, { until: Date.now() + (result.success ? 5 * 60_000 : 60_000), result, response });
    return result;
  })();
  pending.set(key, job);
  try { return await job; } finally { pending.delete(key); }
}
