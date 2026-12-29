import express from 'express';
import { afterEach,beforeEach,expect,it,vi } from 'vitest';
const dbMock=vi.hoisted(()=>({admin:vi.fn(),auth:vi.fn(),db:vi.fn(),createGatewayOrder:vi.fn(),fetchPayments:vi.fn()}));
vi.mock('../server/middleware/auth',()=>({isCallerAdminAuthorized:dbMock.admin,verifyAuthToken:dbMock.auth,getAdminFirestore:dbMock.db}));
vi.mock('../server/razorpay',()=>({razorpayClient:()=>({orders:{create:dbMock.createGatewayOrder,fetchPayments:dbMock.fetchPayments}})}));
import { shopRouter } from '../server/routes/shop';
import { defaultShopSettings } from '../src/lib/shop';
afterEach(()=>vi.unstubAllEnvs());
beforeEach(()=>{vi.clearAllMocks();dbMock.admin.mockResolvedValue({authorized:false});dbMock.auth.mockResolvedValue(null);});
async function call(path:string,method='GET',body?:unknown){
 const app=express();app.use(express.json());app.use(shopRouter);const server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));
 try{const res=await fetch('http://127.0.0.1:'+(server.address() as {port:number}).port+path,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {status:res.status,body:await res.json()};}
 finally{server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}
}
it('lets an already open shop save delivery settings while payments are disabled',async()=>{
 vi.stubEnv('RAZORPAY_RECHARGE_WEBHOOK_SECRET','');
 dbMock.admin.mockResolvedValue({authorized:true});
 const policy={en:'Approved policy',ta:'Approved policy'};
 const {revision,...data}={...defaultShopSettings,open:true,shipping:policy,returns:policy,refunds:policy,
  deliveryDaysMin:2,deliveryDaysMax:5,returnWindowDays:7,refundDaysMax:7};
 let stored={...data,revision};
 dbMock.db.mockReturnValue({
  collection:()=>({doc:()=>({})}),
  runTransaction:async (run:(transaction:unknown)=>unknown)=>run({
   get:async ()=>({data:()=>stored}),
   set:(_ref:unknown,value:typeof stored)=>{stored=value;},
  }),
 });
 expect((await call('/api/admin/shop/settings','PUT',{revision,data})).status).toBe(200);
 expect(stored.deliveryCoverage).toBe('tamil_nadu');
 stored={...stored,open:false};
 expect((await call('/api/admin/shop/settings','PUT',{revision:stored.revision,data})).status).toBe(400);
});
it('rejects unauthenticated requests and all shop administration routes before reading storage',async()=>{
 expect((await call('/api/shop/orders')).status).toBe(401);
 expect((await call('/api/shop/orders','POST',{})).status).toBe(401);
 expect((await call('/api/shop/addresses')).status).toBe(401);
 expect((await call('/api/shop/addresses','POST',{})).status).toBe(401);
 expect((await call('/api/admin/shop')).status).toBe(403);
 expect((await call('/api/admin/shop/products/TEST','PUT',{})).status).toBe(403);
 expect((await call('/api/admin/shop/orders/TEST','PUT',{})).status).toBe(403);
 expect(dbMock.db).not.toHaveBeenCalled();
});

it('saves, deduplicates and deletes delivery addresses within the signed-in account',async()=>{
 const books=new Map<string,unknown>();
 dbMock.db.mockReturnValue({
  collection:()=>({doc:(uid:string)=>({uid,get:()=>({data:()=>books.get(uid)})})}),
  runTransaction:(run:(transaction:unknown)=>unknown)=>run({
   get:(ref:{uid:string})=>({data:()=>books.get(ref.uid)}),
   set:(ref:{uid:string},data:unknown)=>books.set(ref.uid,data),
  }),
 });
 const address={name:'Customer',phone:'9876543210',address:'123 Example Street',city:'Chennai',state:'Tamil Nadu',pincode:'600001'};
 dbMock.auth.mockResolvedValue({uid:'first-shopper',signInProvider:'google.com'});
 const first=await call('/api/shop/addresses','POST',address);
 expect(first.status).toBe(201);
 const id=first.body.id;
 expect((await call('/api/shop/addresses','POST',address)).body.addresses).toEqual([{...address,id}]);
 dbMock.auth.mockResolvedValue({uid:'second-shopper',signInProvider:'google.com'});
 expect((await call('/api/shop/addresses')).body.addresses).toEqual([]);
 expect((await call('/api/shop/addresses/'+id,'PUT',{...address,city:'Madurai'})).status).toBe(404);
 expect((await call('/api/shop/addresses/'+id,'DELETE')).body.addresses).toEqual([]);
 dbMock.auth.mockResolvedValue({uid:'first-shopper',signInProvider:'google.com'});
 expect((await call('/api/shop/addresses')).body.addresses).toEqual([{...address,id}]);
 expect((await call('/api/shop/addresses/'+id,'PUT',{...address,city:'Madurai'})).body.addresses).toEqual([{...address,id,city:'Madurai'}]);
 expect((await call('/api/shop/addresses/'+id,'DELETE')).body.addresses).toEqual([]);
});
it('does not expose draft policy text or stock to guests while shop is closed',async()=>{
 const {revision,...fields}=defaultShopSettings;
 const data={...fields,revision:2,shipping:{en:'draft',ta:'draft'}};
 const get=vi.fn().mockResolvedValue({data:()=>data});
 const collection=vi.fn().mockReturnValue({doc:()=>({get})});
 dbMock.db.mockReturnValue({collection});
 const r=await call('/api/shop/catalog');
 expect(r.status).toBe(200);expect(r.body.settings.shipping.en).toBe('');expect(r.body.products).toEqual([]);
 expect(collection).toHaveBeenCalledTimes(1);
});

it('reserves stock before checkout and reuses the pending order instead of creating another',async()=>{
 vi.stubEnv('RAZORPAY_KEY_ID','rzp_test_fixture');vi.stubEnv('RAZORPAY_KEY_SECRET','fixture');vi.stubEnv('RAZORPAY_RECHARGE_WEBHOOK_SECRET','fixture');vi.stubEnv('SHOP_RAZORPAY_TEST_ENABLED','true');
 dbMock.auth.mockResolvedValue({uid:'fixture',signInProvider:'google.com'});
 const policy={en:'Approved',ta:'விதி'};
 const store={open:true,serviceablePins:['641001'],deliveryDaysMin:2,deliveryDaysMax:5,returnWindowDays:7,refundDaysMax:7,shippingFee:5000,shipping:policy,returns:policy,refunds:policy,revision:1};
 const product={sku:'REMOTE',name:'Remote',nameTa:'',category:'Remotes',description:'',descriptionTa:'',compatibility:'',compatibilityTa:'',price:25000,stock:3,active:true,image:'',revision:1};
 const rows=new Map<string,any>([['shop_settings/store',store],['shop_products/REMOTE',product]]);
 const ref=(path:string):any=>({path,id:path.split('/').pop()});
 const snap=(r:any)=>({exists:rows.has(r.path),id:r.id,ref:r,data:()=>rows.get(r.path)});
 const tx={get:async(r:any)=>snap(r),getAll:async(...refs:any[])=>refs.map(snap),update:(r:any,data:any)=>rows.set(r.path,{...rows.get(r.path),...data}),set:(r:any,data:any)=>rows.set(r.path,data),create:(r:any,data:any)=>{if(rows.has(r.path))throw Error('duplicate');rows.set(r.path,data);}};
 dbMock.db.mockReturnValue({collection:(c:string)=>({doc:(id:string)=>ref(c+'/'+id)}),runTransaction:(fn:any)=>fn(tx)});
 const input={requestId:'11111111-1111-4111-8111-111111111111',items:[{sku:'REMOTE',quantity:2,price:25000}],name:'Test Customer',phone:'9876543210',address:'Fixture address',city:'Coimbatore',state:'Tamil Nadu',pincode:'641001',policyRevision:1,shippingFee:5000,acceptPolicies:true};
 const rejected=await call('/api/shop/orders','POST',{...input,pincode:'605001'});expect(rejected.status).toBe(400);expect(rows.get('shop_products/REMOTE').stock).toBe(3);
 const first=await call('/api/shop/orders','POST',input);
 expect(first.status).toBe(201);
 expect(rows.get('shop_products/REMOTE').stock).toBe(1);
 const order=rows.get('shop_orders/'+first.body.id);expect(order.paymentState).toBe('pending');expect(order.reserved).toBe(true);expect(order.total).toBe(55000);
 const same=await call('/api/shop/orders','POST',input);expect(same.body.id).toBe(first.body.id);
 const retry=await call('/api/shop/orders','POST',{...input,requestId:'22222222-2222-4222-8222-222222222222'});
 expect(retry.body).toMatchObject({id:first.body.id,resume:true});
 expect(rows.get('shop_products/REMOTE').stock).toBe(1);
});
