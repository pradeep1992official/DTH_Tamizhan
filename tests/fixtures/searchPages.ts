import type { PlanCatalogItem } from '../../src/types';
import { defaultRewardsSettings } from '../../src/lib/rewards';

export function rechargeInformationFixture(): PlanCatalogItem[] {
  const base: PlanCatalogItem = { id: 'airtel-one', operator: 'airtel_dth', plan_family: 'tamil-family', plan_name: 'Tamil Family HD', pack_type: 'HD', duration_months: 1, amount: 300, is_recommended: true, channel_count: 10, hd_channel_count: 2, channel_list: ['Tamil Channel HD', 'News Channel'] };
  return [base, { ...base, id: 'airtel-six', duration_months: 6, amount: 1800 }, { ...base, id: 'airtel-twelve', duration_months: 12, amount: 3500 },
    { ...base, id: 'tata-six', operator: 'tata_play', plan_family: 'tamil-choice', plan_name: 'Tamil Choice HD', duration_months: 6, amount: 2000 },
    { ...base, id: 'invalid', amount: -100 }, { ...base, id: 'sample', plan_name: 'SAMPLE demonstration' }];
}
export const informationRewardsFixture = () => ({ ...defaultRewardsSettings, rechargeSixMonthPaise: 7500, rechargeTwelveMonthPaise: 12500 });
