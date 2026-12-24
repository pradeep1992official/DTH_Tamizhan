import type { PlanCatalogItem, RechargeOrder } from '../types';
import { getPackDuration } from './connectionExpiry';
import { rechargeDiscountPaise, type RewardsSettings } from './rewards';
import { parseTopUpAmount } from './topUpAmount';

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

export function rechargeRecommendations(plans: PlanCatalogItem[], previous: PreviousRecharge | undefined, rewards: RewardsSettings | null, preferredPackName = '') {
  const available = plans.filter(plan => Number.isFinite(plan.amount) && plan.amount > 0);
  const custom = previous && isCustomRecharge(previous);
  const duration = custom ? 1 : getPackDuration(previous?.packValidity || '') || getPackDuration(previous?.packName || '');
  const previousName = normalizeName(previous?.packName || preferredPackName);
  const recordedId = previous?.packId && previous.packId !== 'legacy-unavailable';
  const exact = !previous || custom ? undefined : available.find(plan => recordedId
    ? plan.id === previous.packId
    : plan.duration_months === duration && normalizeName(plan.plan_name) === previousName);
  const previousMonthly = !previous ? null : custom ? parseTopUpAmount(previous.amount) : previous.amount / (duration || 1);
  const quality = previousName.match(/\b(hd|sd)\b/)?.[1]?.toUpperCase();
  const related = (plan: PlanCatalogItem) => {
    const name = normalizeName(plan.plan_name);
    return !!name && (previousName === name || previousName.endsWith(` ${name}`));
  };
  const closest = (candidates: PlanCatalogItem[]) => [...candidates].sort((left, right) =>
    Number(related(right)) - Number(related(left)) ||
    Number(right.pack_type === quality) - Number(left.pack_type === quality) ||
    (previousMonthly === null
      ? Number(right.is_recommended) - Number(left.is_recommended) || monthlyPrice(left) - monthlyPrice(right)
      : Math.abs(monthlyPrice(left) - previousMonthly) - Math.abs(monthlyPrice(right) - previousMonthly)) ||
    Number(right.is_recommended) - Number(left.is_recommended) ||
    left.id.localeCompare(right.id))[0];
  const monthlyPlans = available.filter(plan => plan.duration_months === 1);
  const namedOptions = !previous && available.filter(related);
  const anchor = exact || closest(namedOptions && namedOptions.length ? namedOptions :
    ((!previous || custom) && monthlyPlans.length ? monthlyPlans : available));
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
  const payablePaise = (plan: PlanCatalogItem) => {
    const original = Math.round(plan.amount * 100);
    if (plan.duration_months !== 6 && plan.duration_months !== 12) return original;
    return rewards ? original - rechargeDiscountPaise(plan.duration_months, original, rewards) : null;
  };
  const monthlyBaseline = baseline ? payablePaise(baseline) : null;
  const options = [...byDuration.values()].sort((left, right) => left.duration_months - right.duration_months).map(plan => ({
    plan,
    payable: payablePaise(plan),
  }));
  const target = exact?.duration_months || duration;
  const sixMonth = options.find(({ plan }) => plan.duration_months === 6);
  const sixMonthSaves = sixMonth?.payable != null && monthlyBaseline != null && sixMonth.payable < 6 * monthlyBaseline;
  const preferences = custom ? (sixMonthSaves ? [6, 1] : [1]) : unavailable ? [duration || 1] :
    target === 1 ? [6, 3, 1] : target === 3 ? [6, 3] :
      target === 6 || target === 12 ? [12, 6] : [6, 3, 1];
  const recommended = preferences.map(months => options.find(({ plan, payable }) =>
    plan.duration_months === months && (unavailable || monthlyBaseline == null ||
      payable != null && payable <= months * monthlyBaseline))?.plan).find(Boolean) || exact || baseline || anchor;
  const annual = options.find(({ plan }) => plan.duration_months === 12);
  const annualPayable = annual?.payable;
  const bestValue = annualPayable != null && monthlyBaseline != null && annualPayable < 12 * monthlyBaseline &&
    options.every(option => option === annual || option.payable != null &&
      annualPayable * option.plan.duration_months < 12 * option.payable);

  return {
    unavailable,
    monthlyBaseline: monthlyBaseline == null ? null : monthlyBaseline / 100,
    previousPlanId: exact?.id,
    recommendedId: recommended?.id,
    options: options.map(({ plan, payable }) => ({
      plan,
      payable: payable == null ? null : payable / 100,
      bestValue: bestValue && plan === annual?.plan,
      savings: monthlyBaseline != null && payable != null && plan.duration_months > 1
        ? Math.max(0, monthlyBaseline * plan.duration_months - payable) / 100
        : 0,
    })),
  };
}
