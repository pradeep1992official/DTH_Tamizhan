import type { RechargeOrder } from '../types';

interface PaymentNotice {
  id: string; orderId?: string; customerName: string; customerPhone?: string; registeredMobile?: string;
  amount: number; currency?: string; operator: string; smartCardNumber?: string; packName?: string;
  packValidity?: string; status: string; providerStatus?: string; testMode?: boolean;
}
const operators: Record<string, string> = { airtel_dth: 'Airtel Digital TV', sun_direct: 'Sun Direct', tata_play: 'Tata Play', dish_tv: 'Dish TV', d2h: 'D2H' };
const clean = (value?: string) => value?.replace(/\s+/g, ' ').trim() || 'Not recorded';

export function whatsappRecipient(value?: string): string | null {
  const phone = (value || '').replace(/[\s()-]/g, '');
  if (/^[6-9]\d{9}$/.test(phone)) return `91${phone}`;
  if (/^\+[1-9]\d{7,14}$/.test(phone)) return phone.slice(1);
  return null;
}
function link(phone: string | undefined, lines: string[]) {
  const recipient = whatsappRecipient(phone);
  return recipient ? `https://wa.me/${recipient}?text=${encodeURIComponent(lines.join('\n'))}` : null;
}
export function paymentWhatsAppLink(payment: PaymentNotice) {
  if (payment.status !== 'paid' || payment.providerStatus !== 'captured') return null;
  return link(payment.customerPhone || payment.registeredMobile, [
    'DTH TAMIZHAN — Payment receipt',
    ...(payment.testMode ? ['TEST TRANSACTION — No real money collected. No real recharge confirmed.'] : []),
    `Hello ${clean(payment.customerName)},`,
    `Payment received: ${clean(payment.currency || 'INR')} ${payment.amount.toLocaleString('en-IN')}`,
    `Operator: ${clean(operators[payment.operator] || payment.operator)}`,
    `Subscriber ID: ${clean(payment.smartCardNumber)}`,
    `Pack: ${clean(payment.packName)}`,
    ...(payment.packValidity ? [`Validity: ${clean(payment.packValidity)}`] : []),
    `Payment ID: ${clean(payment.id)}`, `Order ID: ${clean(payment.orderId)}`,
    'Your recharge is awaiting manual processing. This confirms payment only.',
    'Sign in to DTH Tamizhan → Recharge History to download your receipt.',
  ]);
}
export function rechargeWhatsAppLink(order: RechargeOrder) {
  if (order.paymentStatus !== 'paid' || order.rechargeStatus !== 'completed') return null;
  const name = order.customerName?.replace(/\s+/g, ' ').trim();
  const operator = clean(order.operatorName || operators[order.operator] || order.operator);
  const subscriberSuffix = order.smartCardNumber?.replace(/\D/g, '').slice(-4);
  const account = subscriberSuffix?.length === 4 ? ` (ID ending in ${subscriberSuffix})` : '';
  const amount = order.amount.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  return link(order.registeredMobile, [
    name ? `Hi ${name},` : 'Hi there,',
    '',
    order.testMode
      ? 'Test order completed. No real recharge confirmed.'
      : `Your ₹${amount} ${operator} recharge${account} is complete! ✅`,
    '',
    'View your receipt (sign in): https://dthtamizhan.in/history',
    'Visit DTH Tamizhan: https://dthtamizhan.in/',
  ]);
}
