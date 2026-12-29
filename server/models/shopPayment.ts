import { createHash } from 'node:crypto';
import { getAdminFirestore } from '../middleware/auth';
import { razorpayClient, verifyPaymentSignature } from '../razorpay';
import type { ShopOrder, ShopPaymentState } from '../../src/lib/shop';

const hash = (s:string) => createHash('sha256').update(s).digest('hex');
const db = getAdminFirestore;
export const shopOrderRef = (id:string) => db().collection('shop_orders').doc(id);
export const shopCheckoutLock = (uid:string) => db().collection('shop_checkout_locks').doc(hash(uid));
export class ShopPaymentError extends Error { constructor(public status:number, message:string){super(message);} }
export type StoredShopOrder = ShopOrder & { uid:string; providerOrderId:string; gatewayStarted:boolean; reserved:boolean; testMode:boolean; legacyProvider?:boolean; };
export type ShopCheckout = { orderId:string; amount:number; currency:'INR'; keyId:string; testMode:boolean };
export function shopPaymentMode(): 'test'|'live'|null {
  const key=process.env.RAZORPAY_KEY_ID||'';
  if(!process.env.RAZORPAY_KEY_SECRET||!process.env.RAZORPAY_RECHARGE_WEBHOOK_SECRET) return null;
  if(key.startsWith('rzp_live_')&&process.env.SHOP_RAZORPAY_LIVE_ENABLED==='true') return 'live';
  if(key.startsWith('rzp_test_')&&process.env.SHOP_RAZORPAY_TEST_ENABLED==='true') return 'test';
  return null;
}
function clientFor(order:StoredShopOrder) {
  const key=process.env.RAZORPAY_KEY_ID||'';
  if(!/^rzp_(test|live)_/.test(key)||key.startsWith('rzp_test_')!==order.testMode||!process.env.RAZORPAY_KEY_SECRET)throw new ShopPaymentError(503,'Payment verification is unavailable. Do not pay again.');
  return razorpayClient();
}
export async function readShopOrder(id:string,uid?:string):Promise<StoredShopOrder>{
  if(!/^SHOP-[A-F0-9]{24}$/.test(id))throw new ShopPaymentError(400,'Invalid shop order.');
  const s=await shopOrderRef(id).get();
  if(!s.exists || uid!==undefined&&s.data()?.uid!==uid)throw new ShopPaymentError(404,'Shop order not found.');
  return s.data() as StoredShopOrder;
}
export function assertShopProviderOrder(gateway:any,order:StoredShopOrder){
  if(!/^order_[A-Za-z0-9]+$/.test(gateway.id||'')||order.providerOrderId&&gateway.id!==order.providerOrderId||gateway.receipt!==order.id||gateway.currency!=='INR'||Number(gateway.amount)!==order.total||(order.legacyProvider ? gateway.notes?.purpose!=='shop'||gateway.notes?.checkout_id!==order.id : gateway.notes?.purpose!=='shop_order'||gateway.notes?.shopOrderId!==order.id||gateway.notes?.uid!==order.uid))throw new ShopPaymentError(409,'Payment order mismatch. Contact support.');
}
export function assertShopProviderPayment(p:any,order:StoredShopOrder,providerOrderId:string){
  if(!/^pay_[A-Za-z0-9]+$/.test(p.id||'')||p.order_id!==providerOrderId||p.currency!=='INR'||Number(p.amount)!==order.total)throw new ShopPaymentError(409,'Payment amount or reference mismatch. Contact support.');
}
export function sumShopRefunds(refunds:{id:string;payment_id:string;amount:number|string;currency:string;status:string}[],paymentId:string,total:number) {
  let processed=0,pending=0;const seen=new Set<string>();
  for(const r of refunds){
    const amount=Number(r.amount);
    if(!/^rfnd_[A-Za-z0-9]+$/.test(r.id)||r.payment_id!==paymentId||r.currency!=='INR'||!Number.isSafeInteger(amount)||amount<=0)throw new ShopPaymentError(409,'Refund record mismatch.');
    if(seen.has(r.id))continue;seen.add(r.id);
    if(r.status==='processed')processed+=amount;else if(r.status==='pending')pending+=amount;
  }
  if(processed+pending>total)throw new ShopPaymentError(409,'Refund amount mismatch.');
  return {processed,pending};
}
export function verifiedShopPaymentState(gateway:any,p:any,order:StoredShopOrder,refunds={processed:0,pending:0}):ShopPaymentState {
  assertShopProviderOrder(gateway,order);assertShopProviderPayment(p,order,gateway.id);
  const refunded=refunds.processed;
  if(refunded>=order.total&&gateway.status==='paid'&&['captured','refunded'].includes(p.status))return 'refunded';
  if(refunds.pending>0&&gateway.status==='paid'&&['captured','refunded'].includes(p.status))return 'refund_pending';
  if(refunded>0&&gateway.status==='paid'&&['captured','refunded'].includes(p.status))return 'partially_refunded';
  if((Number(p.amount_refunded||0)>0||p.status==='refunded')&&gateway.status==='paid')return 'refund_pending';
  if(gateway.status==='paid'&&p.status==='captured'&&p.captured===true)return order.status==='cancelled'||order.status==='returned'||!order.reserved?'refund_required':'paid';
  return 'pending';
}
function publicCheckout(order:StoredShopOrder):ShopCheckout{
  return {orderId:order.providerOrderId,amount:order.total,currency:'INR',keyId:process.env.RAZORPAY_KEY_ID!,testMode:order.testMode};
}
export async function reconcileShopPayment(id:string,uid?:string,providerHint?:string):Promise<{order:StoredShopOrder;authorized:boolean}>{
  let order=await readShopOrder(id,uid);
  const providerId=order.providerOrderId||providerHint;
  if(!providerId)return {order,authorized:order.gatewayStarted};
  const client=clientFor(order),gateway=await client.orders.fetch(providerId);
  assertShopProviderOrder(gateway,order);
  if(!order.paymentState||typeof order.reserved!=='boolean')throw new ShopPaymentError(409,'Historical order requires manual reconciliation.');
  if(!order.gatewayStarted)throw new ShopPaymentError(409,'Unrecognized payment order.');
  const payments=await client.orders.fetchPayments(providerId);
  const p=payments.items.find(p=>p.status==='captured'||p.status==='refunded')??payments.items.find(p=>p.status==='authorized');
  let refundTotals={processed:0,pending:0};
  if(p&&(Number(p.amount_refunded||0)>0||p.status==='refunded'||['refund_required','refund_pending','partially_refunded','refunded'].includes(order.paymentState))){
    const all:any[]=[];
    for(let skip=0;skip<1000;skip+=100){const page=await client.payments.fetchMultipleRefund(p.id,{count:100,skip});all.push(...page.items);if(page.items.length<100)break;if(skip===900)throw new ShopPaymentError(503,'Refund history is too large to verify automatically.');}
    refundTotals=sumShopRefunds(all,p.id,order.total);
  }
  const observed=p?verifiedShopPaymentState(gateway,p,order,refundTotals):'pending';
  const authorized=p?.status==='authorized'||gateway.status==='paid'&&observed==='pending';
  order=await db().runTransaction(async tx=>{
    const ref=shopOrderRef(id),s=await tx.get(ref),current=s.data() as StoredShopOrder;
    if(!current||current.uid!==order.uid||current.providerOrderId&&current.providerOrderId!==providerId)throw new ShopPaymentError(409,'Payment reference mismatch.');
    const status=p?verifiedShopPaymentState(gateway,p,current,refundTotals):'pending';
    const next:ShopPaymentState=current.paymentState==='refunded'?'refunded':current.paymentState==='partially_refunded'&&status==='paid'?'partially_refunded':status==='pending'?current.paymentState:status;
    if(current.paymentId&&p&&status!=='pending'&&current.paymentId!==p.id)throw new ShopPaymentError(409,'Different captured payment detected. Contact support.');
    const lock=shopCheckoutLock(current.uid),lockSnap=await tx.get(lock);
    const refClaim=p&&status!=='pending'?db().collection('shop_payment_refs').doc(hash(p.id)):null;
    const claim=refClaim?await tx.get(refClaim):null;
    if(claim?.exists&&claim.data()?.orderId!==id)throw new ShopPaymentError(409,'Payment reference is already used.');
    if(refClaim&&!claim?.exists)tx.create(refClaim,{orderId:id,at:new Date().toISOString()});
    const paymentId=p&&status!=='pending'?p.id:current.paymentId;
    const refundedPaise=p&&status!=='pending'?Math.max(current.refundedPaise||0,refundTotals.processed):current.refundedPaise;
    const patch={providerOrderId:providerId,paymentState:next,paymentId,refundedPaise};
    if(current.providerOrderId!==providerId||current.paymentState!==next||current.paymentId!==paymentId||current.refundedPaise!==refundedPaise) {
      tx.update(ref,{...patch,revision:current.revision+1,updatedAt:new Date().toISOString()});
      if(next!=='pending'&&lockSnap.data()?.orderId===id)tx.delete(lock);
      return {...current,...patch,revision:current.revision+1};
    }
    return current;
  });
  return {order,authorized};
}
export async function startShopCheckout(id:string,uid:string):Promise<{order:StoredShopOrder;checkout:ShopCheckout|null;pending?:boolean}>{
  let order=await readShopOrder(id,uid);
  if(order.paymentState!=='pending'||order.status!=='requested'||!order.reserved)return {order,checkout:null};
  const mode=shopPaymentMode();
  if(!mode||order.testMode!==(mode==='test'))throw new ShopPaymentError(503,'Shop checkout is not available. Your order is saved.');
  if(order.providerOrderId){
    const checked=await reconcileShopPayment(id,uid);order=checked.order;
    if(order.paymentState!=='pending'||order.status!=='requested'||!order.reserved||checked.authorized)return {order,checkout:null,pending:checked.authorized};
    return {order,checkout:publicCheckout(order)};
  }
  const claim=await db().runTransaction(async tx=>{
    const ref=shopOrderRef(id),s=await tx.get(ref),current=s.data() as StoredShopOrder;
    if(current.uid!==uid||current.paymentState!=='pending'||current.status!=='requested'||!current.reserved) return false;
    if(current.gatewayStarted||current.providerOrderId)return false;
    tx.update(ref,{gatewayStarted:true,gatewayStartedAt:new Date().toISOString(),revision:current.revision+1});return true;
  });
  if(!claim)return {order:await readShopOrder(id,uid),checkout:null,pending:true};
  // Do not retry create after an ambiguous network failure. A webhook or an administrator can reconcile the receipt.
  const gateway=await clientFor(order).orders.create({amount:order.total,currency:'INR',receipt:order.id,notes:{purpose:'shop_order',shopOrderId:order.id,uid:order.uid},partial_payment:false});
  assertShopProviderOrder(gateway,order);
  order=await db().runTransaction(async tx=>{
    const ref=shopOrderRef(id),s=await tx.get(ref),current=s.data() as StoredShopOrder;
    if(current.providerOrderId&&current.providerOrderId!==gateway.id)throw new ShopPaymentError(409,'Payment reference mismatch.');
    tx.update(ref,{providerOrderId:gateway.id,revision:current.revision+1});return {...current,providerOrderId:gateway.id,revision:current.revision+1};
  });
  return {order,checkout:order.status==='requested'&&order.paymentState==='pending'&&order.reserved?publicCheckout(order):null};
}
export async function verifyShopCheckout(id:string,uid:string,input:{razorpay_order_id:string;razorpay_payment_id:string;razorpay_signature:string}){
  const order=await readShopOrder(id,uid);
  if(input.razorpay_order_id!==order.providerOrderId||!verifyPaymentSignature(order.providerOrderId,input.razorpay_payment_id,input.razorpay_signature,process.env.RAZORPAY_KEY_SECRET||''))throw new ShopPaymentError(400,'Payment signature is invalid. Check payment status.');
  // Do not rely on the browser callback. Fetch authoritative order and payment status.
  const payment=await clientFor(order).payments.fetch(input.razorpay_payment_id);
  assertShopProviderPayment(payment,order,order.providerOrderId);
  return (await reconcileShopPayment(id,uid)).order;
}
export async function handleShopRazorpayEvent(gateway:any){
  const id=gateway?.notes?.shopOrderId;
  if(typeof id!=='string'||gateway?.notes?.purpose!=='shop_order')throw new ShopPaymentError(400,'Invalid shop payment event.');
  await reconcileShopPayment(id,undefined,gateway.id);
}
