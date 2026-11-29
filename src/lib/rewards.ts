import { z } from 'zod';
const amount = z.number().int().min(0).max(100000);
export const rewardsSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  rechargeSixMonthPaise: amount.default(3000),
  rechargeTwelveMonthPaise: amount.default(6000),
  connectionDiscountPaise: amount.default(10000),
  rechargeReferralPaise: amount.default(2000),
  connectionReferralPaise: amount.default(10000),
  monthlyReferralCapPaise: z.number().int().min(0).max(10000000).default(120000),
}).strict();
export type RewardsSettings = z.infer<typeof rewardsSettingsSchema>;
export const defaultRewardsSettings = rewardsSettingsSchema.parse({});
// Keep previously shared codes valid alongside the shorter word-and-number format.
export const referralCodePattern = /^(?:[A-Z]{4}[2-9]{4}|DT[A-F0-9]{12})$/i;
export function rechargeDiscountPaise(months: number, originalPaise: number, settings = defaultRewardsSettings) {
  return settings.enabled ? Math.min(originalPaise, months === 6 ? settings.rechargeSixMonthPaise : months === 12 ? settings.rechargeTwelveMonthPaise : 0) : 0;
}
export function referralMonth(now: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' }).format(now).slice(0, 7);
}
