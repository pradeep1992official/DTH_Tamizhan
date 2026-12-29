import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({db:vi.fn(),gateway:vi.fn()}));
vi.mock('../server/middleware/auth',()=>({getAdminFirestore:mocks.db}));
vi.mock('../server/razorpay',async(importOriginal)=>{
  const actual=await importOriginal<typeof import('../server/razorpay')>();return {...actual,razorpayClient:mocks.gateway};
});
import {assertShopProviderOrder,assertShopProviderPayment,shopPaymentMode,startShopCheckout,reconcileShopPayment,verifiedShopPaymentState,sumShopRefunds,verifyShopCheckout,type StoredShopOrder} from '../server/models/shopPayment';
import {createHmac} from 'node:crypto';

const id='SHOP-123456789012345678901234', uid='fixture-user';
const order:StoredShopOrder={id,uid,status:'requested',paymentState:'pending',paymentId:'',refundedPaise:0,testMode:true,providerOrderId:'',gatewayStarted:false,reserved:true,items:[{sku:'TEST',name:'Fixture',quantity:1,price:25000}],shippingFee:5000,total:30000,createdAt:new Date().toISOString(),revision:1,name:'Fixture',phone:'9876543210',address:'Fixture address',city:'Coimbatore',state:'Tamil Nadu',pincode:'641001',carrier:'',tracking:'',refundNote:'',paymentNote:''};
const gateway={id:'order_TEST123',receipt:id,currency:'INR',amount:30000,status:'paid',notes:{purpose:'shop_order',shopOrderId:id,uid}};
const payment={id:'pay_TEST123',order_id:gateway.id,currency:'INR',amount:30000,status:'captured',captured:true,amount_refunded:0};
function fakeDb(){
  const rows=new Map<string,any>([['shop_orders/'+id,{...order}]]);
  const ref=(key:string)=>({key,get:async()=>snapshot(key)});
  const snapshot=(key:string)=>({exists:rows.has(key),data:()=>rows.has(key)?{...rows.get(key)}:undefined});
  let queue=Promise.resolve<any>(null);
  const db={collection:(collection:string)=>({doc:(doc:string)=>ref(collection+'/'+doc)}),runTransaction:async(fn:(tx:any)=>Promise<any>)=>{
    const work=queue.then(()=>fn({get:async(r:any)=>snapshot(r.key),create:(r:any,value:any)=>{if(rows.has(r.key))throw Error('exists');rows.set(r.key,value);},update:(r:any,value:any)=>rows.set(r.key,{...rows.get(r.key),...value}),delete:(r:any)=>rows.delete(r.key)}));queue=work.catch(()=>null);return work;
  }};
  mocks.db.mockReturnValue(db);return rows;
}
beforeEach(()=>{
 vi.clearAllMocks();vi.stubEnv('RAZORPAY_KEY_ID','rzp_test_fixture');vi.stubEnv('RAZORPAY_KEY_SECRET','fixture-secret');
 vi.stubEnv('RAZORPAY_RECHARGE_WEBHOOK_SECRET','fixture-webhook');vi.stubEnv('SHOP_RAZORPAY_TEST_ENABLED','true');vi.stubEnv('SHOP_RAZORPAY_LIVE_ENABLED','false');
});
afterEach(()=>vi.unstubAllEnvs());
describe('shop prepaid gateway safeguards',()=>{
 it('requires a separate opt-in and webhook secret, and rejects a key-mode mismatch',()=>{
   expect(shopPaymentMode()).toBe('test');vi.stubEnv('SHOP_RAZORPAY_TEST_ENABLED','false');expect(shopPaymentMode()).toBe(null);
   vi.stubEnv('SHOP_RAZORPAY_LIVE_ENABLED','true');expect(shopPaymentMode()).toBe(null);
   vi.stubEnv('RAZORPAY_KEY_ID','rzp_live_fixture');expect(shopPaymentMode()).toBe('live');
   vi.stubEnv('RAZORPAY_RECHARGE_WEBHOOK_SECRET','');expect(shopPaymentMode()).toBe(null);
 });
 it('checks exact gateway order, amount, INR, purpose, owner and receipt',()=>{
   expect(()=>assertShopProviderOrder(gateway,order)).not.toThrow();
   for(const input of [{...gateway,amount:1},{...gateway,currency:'USD'},{...gateway,receipt:'wrong'},{...gateway,notes:{...gateway.notes,uid:'other'}},{...gateway,notes:{...gateway.notes,purpose:'new_connection'}}])expect(()=>assertShopProviderOrder(input,order)).toThrow();
   expect(()=>assertShopProviderPayment({...payment,order_id:'order_OTHER'},order,gateway.id)).toThrow();
   expect(()=>assertShopProviderPayment({...payment,amount:1},order,gateway.id)).toThrow();
 });
 it('requires both captured payment and paid order, and flags a late cancelled payment for refund',()=>{
   expect(verifiedShopPaymentState({...gateway,status:'attempted'},payment,order)).toBe('pending');
   expect(verifiedShopPaymentState(gateway,{...payment,status:'authorized',captured:false},order)).toBe('pending');
   expect(verifiedShopPaymentState(gateway,payment,order)).toBe('paid');
   expect(verifiedShopPaymentState(gateway,payment,{...order,status:'cancelled',reserved:false})).toBe('refund_required');
   expect(verifiedShopPaymentState(gateway,{...payment,amount_refunded:2000},order,{processed:2000,pending:0})).toBe('partially_refunded');
   expect(verifiedShopPaymentState(gateway,{...payment,status:'refunded',amount_refunded:30000},order,{processed:30000,pending:0})).toBe('refunded');
   expect(verifiedShopPaymentState(gateway,{...payment,amount_refunded:30000},order,{processed:0,pending:30000})).toBe('refund_pending');
   const refund={id:'rfnd_TEST',payment_id:payment.id,amount:2500,currency:'INR',status:'processed'};
   expect(sumShopRefunds([refund,refund,{...refund,id:'rfnd_pending',status:'pending',amount:500}],payment.id,order.total)).toEqual({processed:2500,pending:500});
   expect(()=>sumShopRefunds([{...refund,payment_id:'pay_OTHER'}],payment.id,order.total)).toThrow();
 });
 it('never creates a second gateway order while the first request is in flight',async()=>{
   const rows=fakeDb();let finish!:(v:any)=>void;
   const create=vi.fn(()=>new Promise(resolve=>{finish=resolve;}));
   mocks.gateway.mockReturnValue({orders:{create}});
   const first=startShopCheckout(id,uid);await vi.waitFor(()=>expect(create).toHaveBeenCalledTimes(1));
   const second=await startShopCheckout(id,uid);expect(second.pending).toBe(true);expect(second.checkout).toBeNull();
   finish({...gateway,status:'created'});const started=await first;expect(started.checkout?.orderId).toBe(gateway.id);
   expect(rows.get('shop_orders/'+id).providerOrderId).toBe(gateway.id);
   expect(create).toHaveBeenCalledOnce();
 });
 it('reconciles captured payment idempotently and does not reopen a paid order',async()=>{
   const rows=fakeDb();rows.set('shop_orders/'+id,{...order,providerOrderId:gateway.id,gatewayStarted:true});
   const create=vi.fn();mocks.gateway.mockReturnValue({orders:{create,fetch:vi.fn().mockResolvedValue(gateway),fetchPayments:vi.fn().mockResolvedValue({items:[payment]})},payments:{fetch:vi.fn().mockResolvedValue(payment)}});
   const signature=createHmac('sha256','fixture-secret').update(gateway.id+'|'+payment.id).digest('hex');
   await expect(verifyShopCheckout(id,uid,{razorpay_order_id:gateway.id,razorpay_payment_id:payment.id,razorpay_signature:'0'.repeat(64)})).rejects.toThrow('signature');
   const verified=await verifyShopCheckout(id,uid,{razorpay_order_id:gateway.id,razorpay_payment_id:payment.id,razorpay_signature:signature});
   expect(verified.paymentState).toBe('paid');expect(verified.paymentId).toBe(payment.id);
   expect((await reconcileShopPayment(id,uid)).order.revision).toBe(verified.revision);
   expect((await startShopCheckout(id,uid)).checkout).toBeNull();expect(create).not.toHaveBeenCalled();
   await expect(startShopCheckout(id,'someone-else')).rejects.toThrow('not found');
 });
 it('recovers a signed webhook after a gateway response was lost and prevents stock-released dispatch',async()=>{
   const rows=fakeDb();rows.set('shop_orders/'+id,{...order,status:'cancelled',reserved:false,gatewayStarted:true});
   mocks.gateway.mockReturnValue({orders:{fetch:vi.fn().mockResolvedValue(gateway),fetchPayments:vi.fn().mockResolvedValue({items:[payment]})}});
   const verified=await reconcileShopPayment(id,undefined,gateway.id);
   expect(verified.order.paymentState).toBe('refund_required');expect(verified.order.providerOrderId).toBe(gateway.id);expect(verified.order.reserved).toBe(false);
 });
});
