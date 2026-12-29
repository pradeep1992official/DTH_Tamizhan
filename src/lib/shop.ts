import { z } from 'zod';
import { tamilNaduShopPins } from './tamilNaduShopPins';

export const skuSchema = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{0,39}$/);
export const categories = ['Remotes', 'Cables & connectors', 'LNBs', 'Set-top boxes', 'Dish accessories', 'Other'] as const;
const text = (max: number) => z.string().trim().max(max);
const money = z.number().int().min(0).max(100000000);
export const shopProductSchema = z.object({
  sku: skuSchema, name: text(100).min(1), nameTa: text(100), category: z.enum(categories),
  description: text(2000), descriptionTa: text(2000), compatibility: text(200), compatibilityTa: text(200),
  price: money.positive(), stock: z.number().int().min(0).max(100000), active: z.boolean(),
  image: z.string().max(700).refine(s => !s || /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/o\/shop-products%2F[^?]+\?alt=media&token=[a-f0-9-]+$/i.test(s), 'Upload a product photo.'),
}).strict();
export type ShopProduct = z.infer<typeof shopProductSchema> & { revision: number };
const policy = z.object({ en: text(12000), ta: text(12000) }).strict();
export const shopSettingsSchema = z.object({
  open: z.boolean(), shippingFee: money, shipping: policy, returns: policy, refunds: policy,
  serviceablePins: z.array(z.string().trim().regex(/^[1-9][0-9]{2,5}$/)).max(500).default([]),
  deliveryCoverage: z.enum(['tamil_nadu','custom']).default('tamil_nadu'),
  deliveryDaysMin: z.number().int().min(0).max(90).nullable().default(null),
  deliveryDaysMax: z.number().int().min(0).max(90).nullable().default(null),
  returnWindowDays: z.number().int().min(0).max(90).nullable().default(null),
  refundDaysMax: z.number().int().min(0).max(90).nullable().default(null),
}).strict();
export type ShopSettings = z.infer<typeof shopSettingsSchema> & { revision: number };
export const defaultShopSettings: ShopSettings = {
  open: false, shippingFee: 0, serviceablePins: [], deliveryCoverage:'tamil_nadu', deliveryDaysMin:null, deliveryDaysMax:null, returnWindowDays:null, refundDaysMax:null, shipping: { en: '', ta: '' }, returns: { en: '', ta: '' }, refunds: { en: '', ta: '' }, revision: 0,
};
export function readyToOpen(s: Omit<ShopSettings,'revision'>) {
  return [s.shipping, s.returns, s.refunds].every(p => p.en.length > 0 && p.ta.length > 0)
    && (s.deliveryCoverage==='tamil_nadu'||s.serviceablePins.length>0) && s.deliveryDaysMin!==null && s.deliveryDaysMax!==null
    && s.deliveryDaysMin<=s.deliveryDaysMax && s.returnWindowDays!==null && s.refundDaysMax!==null;
}
export function isShopPinServiceable(pin: string, prefixes: string[], coverage: ShopSettings['deliveryCoverage']='custom') {
  if(coverage==='tamil_nadu') return tamilNaduShopPins.has(pin);
  return /^[1-9][0-9]{5}$/.test(pin) && prefixes.some(prefix=>/^[1-9][0-9]{2,5}$/.test(prefix)&&pin.startsWith(prefix));
}
export const shopAddressSchema = z.object({
  name: text(100).min(1), phone: z.string().trim().regex(/^[6-9][0-9]{9}$/), address: text(500).min(10), city: text(80).min(1), state: text(80).min(1), pincode: z.string().trim().regex(/^[1-9][0-9]{5}$/),
}).strict();
export type ShopAddress = z.infer<typeof shopAddressSchema>;
export const savedShopAddressSchema = shopAddressSchema.extend({ label: text(40).optional() });
export type SavedShopAddress = z.infer<typeof savedShopAddressSchema> & { id: string };
export const shopOrderSchema = shopAddressSchema.extend({
  requestId: z.string().uuid(), items: z.array(z.object({ sku: skuSchema, quantity: z.number().int().min(1).max(20), price: money.positive() }).strict()).min(1).max(20),
  policyRevision: z.number().int().positive(), shippingFee: money, acceptPolicies: z.literal(true),
}).strict().refine(o => new Set(o.items.map(i => i.sku)).size === o.items.length, 'Duplicate product.');
export const shopStatuses = ['requested','confirmed','packed','shipped','delivered','cancelled','returned'] as const;
export type ShopStatus = typeof shopStatuses[number];
export function nextShopStatuses(s: ShopStatus): ShopStatus[] {
  const transitions: Record<ShopStatus,ShopStatus[]> = {
    requested:['confirmed','cancelled'],
    confirmed:['shipped','cancelled'],
    packed:['shipped','cancelled'],
    shipped:['delivered','returned'],
    delivered:['returned'],
    cancelled:[],
    returned:[],
  };
  return transitions[s];
}
export type ShopPaymentState = 'pending' | 'paid' | 'refund_required' | 'refund_pending' | 'partially_refunded' | 'refunded';
export type ShopOrder = {
  id: string; status: ShopStatus; paymentState: ShopPaymentState; paymentId: string; refundedPaise: number; testMode: boolean; items: { sku: string; name: string; quantity: number; price: number }[];
  shippingFee: number; total: number; createdAt: string; revision: number;
  name: string; phone: string; address: string; city: string; state: string; pincode: string;
  carrier: string; tracking: string; refundNote: string; paymentNote: string;
};
export const shopOrderUpdateSchema = z.object({
  revision: z.number().int().positive(), status: z.enum(shopStatuses), carrier: text(100), tracking: text(150),
  paymentNote: text(500), refundNote: text(500), restock: z.boolean(),
}).strict();
export const shopMoney = (paise: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(paise / 100);
export function checkShopItems(items: z.infer<typeof shopOrderSchema>['items'], products: ShopProduct[]) {
  return items.map(i => {
    const p = products.find(p => p.sku === i.sku);
    if (!p || !p.active || p.stock < i.quantity) throw new Error('An item is unavailable or has insufficient stock.');
    if (p.price !== i.price) throw new Error('A product price changed. Review your cart again.');
    return { sku: p.sku, name: p.name, quantity: i.quantity, price: p.price };
  });
}
