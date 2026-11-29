import { rechargeDiscountPaise } from '../lib/rewards';
import { useRewardsSettings } from '../lib/useRewards';
import type { Language } from '../types';
import { Tag, CheckCircle } from '@phosphor-icons/react';
const money = (amount: number, lang: Language) => new Intl.NumberFormat(lang === 'ta' ? 'ta-IN' : 'en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(amount);
export function RechargeDiscount({ months, amount, lang }: { months: number; amount: number; lang: Language }) {
  const { settings, ready } = useRewardsSettings();
  const discount = rechargeDiscountPaise(months, Math.round(amount * 100), settings) / 100;
  if (!ready || !discount) return null;
  return <p className="recharge-saving-note" role="status"><CheckCircle size={16} weight="fill" aria-hidden="true" /><span>{lang === 'ta' ? 'DTH Tamizhan தள்ளுபடி' : 'DTH Tamizhan Discount'} <strong>{money(discount, lang)}</strong></span></p>;
}
export function RechargePlanPrice({ months, amount, lang }: { months: number; amount: number; lang: Language }) {
  return <div className="recharge-plan-price">
    <span className="recharge-price-label">{lang === 'ta' ? 'பேக் விலை' : 'Pack price'}</span>
    <div className="recharge-price-main"><strong>{money(amount, lang)}</strong><span>/ {months} {lang === 'ta' ? 'மாதங்கள்' : months === 1 ? 'month' : 'months'}</span></div>
    <p className="recharge-price-monthly">≈ {money(amount / months, lang)} {lang === 'ta' ? '/ மாதம்' : '/ month'}</p>
  </div>;
}
export function RechargeDiscountOffers({ lang }: { lang: Language }) {
  const { settings, ready } = useRewardsSettings();
  if (!ready || !settings.enabled) return null;
  return <div className="recharge-offers" aria-label={lang === 'ta' ? 'ரீசார்ஜ் தள்ளுபடிகள்' : 'Recharge discounts'}>
    <span className="recharge-offers-icon"><Tag size={24} aria-hidden="true" /></span>
    <div className="recharge-offers-copy"><strong>{lang === 'ta' ? 'DTH Tamizhan தள்ளுபடி' : 'DTH Tamizhan Discount'}</strong><p>{lang === 'ta' ? 'அனைத்து பிராண்டுகளுக்கும் உடனடி தள்ளுபடி' : 'Instant discounts across all brands'}</p></div>
    <div className="recharge-offers-terms">{[[6, settings.rechargeSixMonthPaise], [12, settings.rechargeTwelveMonthPaise]].map(([months, paise]) => <div className="recharge-offer-term" key={months}><span>{months} {lang === 'ta' ? 'மாதங்கள்' : 'months'}</span><strong>{money(paise / 100, lang)} {lang === 'ta' ? 'தள்ளுபடி' : 'off'}</strong></div>)}</div>
  </div>;
}
