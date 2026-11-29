import type { BookingQuote } from '../../lib/newConnectionOrders';
import type { Language } from '../../types';
import { currency } from './Shared';
import { SealCheck } from '@phosphor-icons/react';
export function BookingSavings({ quote, lang, showOriginal = false }: { quote: BookingQuote | null; lang: Language; showOriginal?: boolean }) {
  if (!quote || (!quote.priceBreakdown.discount && !quote.walletApplied)) return null;
  return <dl className="connection-discount-breakdown" aria-live="polite">
    {showOriginal && <div><dt>{lang === 'en' ? 'Total price' : 'மொத்த விலை'}</dt><dd>{currency(quote.priceBreakdown.subtotal ?? quote.priceBreakdown.total + (quote.priceBreakdown.discount ?? 0), lang)}</dd></div>}
    {Boolean(quote.priceBreakdown.discount) && <div className="connection-discount-line"><dt><span className="connection-discount-label"><SealCheck size={20} weight="fill" aria-hidden="true" /><span>{lang === 'en' ? 'DTH Tamizhan Discount' : 'DTH Tamizhan தள்ளுபடி'}</span></span><small>{lang === 'en' ? 'Applied automatically' : 'தானாகப் பயன்படுத்தப்பட்டது'}</small></dt><dd>−{currency(quote.priceBreakdown.discount ?? 0, lang)}</dd></div>}
    <div className="connection-effective-price"><dt>{lang === 'en' ? 'Effective price' : 'தள்ளுபடிக்குப் பின் விலை'}</dt><dd>{currency(quote.priceBreakdown.total, lang)}</dd></div>
    {Boolean(quote.walletApplied) && <div><dt>{lang === 'en' ? 'Wallet rewards used' : 'பயன்படுத்திய வாலட் தொகை'}</dt><dd>−{currency(quote.walletApplied ?? 0, lang)}</dd></div>}
  </dl>;
}
