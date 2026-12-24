import type { PlanCatalogItem, RechargeOrder } from '../types';
import { getPackDuration } from './connectionExpiry';

export type PreviousRecharge = Pick<RechargeOrder,
  'orderId' | 'user_id' | 'operator' | 'operatorName' | 'smartCardNumber' | 'amount' | 'packId' | 'packName' | 'packValidity' | 'createdAt'>;

const normalizeName = (name: string) => name.toLowerCase()
  .replace(/\s*\([^)]*(?:months?|annual|quarterly|saver)[^)]*\)/g, '')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const planFamily = (plan: PlanCatalogItem) =>
  `${plan.pack_type}:${plan.plan_family || normalizeName(plan.plan_name)}`;
const monthlyPrice = (plan: PlanCatalogItem) => plan.amount / plan.duration_months;
export const isCustomRecharge = (previous: PreviousRecharge) =>
  previous.packId === 'custom' || /\bcustom\b|own amount|விருப்பத் தொகை/i.test(previous.packName);

export function rechargeRecommendations(plans: PlanCatalogItem[], previous: PreviousRecharge) {
  const available = plans.filter(plan => Number.isFinite(plan.amount) && plan.amount > 0);
  const custom = isCustomRecharge(previous);
  const duration = custom ? 1 : getPackDuration(previous.packValidity || '') || getPackDuration(previous.packName || '');
  const previousName = normalizeName(previous.packName || '');
  const recordedId = previous.packId && previous.packId !== 'legacy-unavailable';
  const exact = custom ? undefined : available.find(plan => recordedId
    ? plan.id === previous.packId
    : plan.duration_months === duration && normalizeName(plan.plan_name) === previousName);
  const previousMonthly = previous.amount / (duration || 1);
  const quality = previousName.match(/\b(hd|sd)\b/)?.[1]?.toUpperCase();
  const related = (plan: PlanCatalogItem) => {
    const name = normalizeName(plan.plan_name);
    return !!name && (previousName === name || previousName.endsWith(` ${name}`));
  };
  const closest = (candidates: PlanCatalogItem[]) => [...candidates].sort((left, right) =>
    Number(related(right)) - Number(related(left)) ||
    Number(right.pack_type === quality) - Number(left.pack_type === quality) ||
    Math.abs(monthlyPrice(left) - previousMonthly) - Math.abs(monthlyPrice(right) - previousMonthly) ||
    Number(right.is_recommended) - Number(left.is_recommended) ||
    left.id.localeCompare(right.id))[0];
  const monthlyPlans = available.filter(plan => plan.duration_months === 1);
  const anchor = exact || closest(custom && monthlyPlans.length ? monthlyPlans : available);
  const unavailable = !custom && Boolean(recordedId || duration) && !exact &&
    !available.some(plan => !recordedId && plan.duration_months === duration && related(plan));
  const family = anchor ? available.filter(plan => planFamily(plan) === planFamily(anchor)) : [];
  const byDuration = new Map<number, PlanCatalogItem>();
  for (const plan of family) {
    const picked = byDuration.get(plan.duration_months);
    if (!picked || plan.id === exact?.id || (picked.id !== exact?.id && plan.amount < picked.amount)) {
      byDuration.set(plan.duration_months, plan);
    }
  }
  const baseline = byDuration.get(1);
  const alternativeMonthly = baseline || closest(monthlyPlans);
  if (alternativeMonthly) byDuration.set(1, alternativeMonthly);
  const target = exact?.duration_months || duration;
  const preferences = custom ? [1] : unavailable ? [duration || 1] :
    target === 1 ? [6, 3, 1] : target === 3 ? [6, 3] :
      target === 6 || target === 12 ? [12, 6] : [6, 3, 1];
  const recommended = preferences.map(months => byDuration.get(months)).find(Boolean) || anchor;
  const annual = byDuration.get(12);
  const bestValue = annual && baseline && monthlyPrice(annual) < baseline.amount &&
    [...byDuration.values()].every(plan => plan === annual || monthlyPrice(annual) < monthlyPrice(plan));

  return {
    unavailable,
    previousPlanId: exact?.id,
    recommendedId: recommended?.id,
    options: [...byDuration.values()].sort((left, right) => left.duration_months - right.duration_months).map(plan => ({
      plan,
      bestValue: Boolean(bestValue && plan === annual),
      savings: baseline && plan.duration_months > 1
        ? Math.max(0, Math.round(baseline.amount * 100) * plan.duration_months - Math.round(plan.amount * 100)) / 100
        : 0,
    })),
  };
}
