import { z } from 'zod';
import type { EquipmentOffer, NewConnectionSettings } from './newConnectionCatalog';
const money = z.number().finite().min(0).max(10000000).refine(n => /^\d+(?:\.\d{1,2})?$/.test(String(n)), 'Use at most two decimal places');
export const priceBreakdownSchema = z.object({ hardware: money, installation: money, pack: money, perConnectionTotal: money, subtotal: money.optional(), discount: money.optional(), total: money, currency: z.literal('INR') });
export const bookingQuoteSchema = z.object({ priceBreakdown: priceBreakdownSchema, advanceMode: z.enum(['full', 'partial', 'none']), amountDueNow: money, balanceAtInstallation: money, walletApplied: money.optional() });
export type BookingQuote = z.infer<typeof bookingQuoteSchema>;
export function moneyUnits(value: number): number {
  money.parse(value); const [whole, fraction = ''] = String(value).split('.'); const units = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(units)) throw new Error('Invalid money amount'); return units;
}
// Each connection includes pack + box + installation. The instant discount is
// applied once to the booking, regardless of connection count.
export function calculateNewConnectionPrice(packPrice: number, offer: Pick<EquipmentOffer, 'hardwarePrice' | 'installationCharge'>, count: number, discountPaise = 0) {
  if (!Number.isInteger(count) || count < 1 || count > 3) throw new Error('Invalid connection count');
  if (!Number.isSafeInteger(discountPaise) || discountPaise < 0) throw new Error('Invalid discount');
  const hardware = moneyUnits(offer.hardwarePrice), installation = moneyUnits(offer.installationCharge), pack = moneyUnits(packPrice); const sum = hardware + installation + pack;
  const discount = Math.min(sum * count, Math.max(0, discountPaise));
  return priceBreakdownSchema.parse({ hardware: hardware / 100, installation: installation / 100, pack: pack / 100, perConnectionTotal: sum / 100, subtotal: sum * count / 100, discount: discount / 100, total: (sum * count - discount) / 100, currency: 'INR' });
}
export function advanceQuote(priceBreakdown: z.infer<typeof priceBreakdownSchema>, settings: Pick<NewConnectionSettings, 'advanceMode' | 'partialAmount'>): BookingQuote {
  const due = settings.advanceMode === 'none' ? 0 : settings.advanceMode === 'full' ? priceBreakdown.total : Math.min(settings.partialAmount, priceBreakdown.total);
  return { priceBreakdown, advanceMode: settings.advanceMode, amountDueNow: due, balanceAtInstallation: (moneyUnits(priceBreakdown.total) - moneyUnits(due)) / 100 };
}
export function sameBookingQuote(a: BookingQuote, b: BookingQuote) { return a.advanceMode === b.advanceMode && a.amountDueNow === b.amountDueNow && a.balanceAtInstallation === b.balanceAtInstallation && (Object.keys(a.priceBreakdown) as (keyof BookingQuote['priceBreakdown'])[]).every(k => a.priceBreakdown[k] === b.priceBreakdown[k]); }
export function applyBookingWallet(quote: BookingQuote, requestedPaise: number): BookingQuote {
  if (!Number.isSafeInteger(requestedPaise) || requestedPaise < 0 || requestedPaise > moneyUnits(quote.priceBreakdown.total)) throw new Error('INVALID_WALLET_AMOUNT');
  const due = Math.max(0, moneyUnits(quote.amountDueNow) - requestedPaise);
  return { ...quote, walletApplied: requestedPaise / 100, amountDueNow: due / 100, balanceAtInstallation: (moneyUnits(quote.priceBreakdown.total) - requestedPaise - due) / 100 };
}
