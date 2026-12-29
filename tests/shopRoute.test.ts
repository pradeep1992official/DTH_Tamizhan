import express from 'express';
import { beforeEach,expect,it,vi } from 'vitest';
const dbMock=vi.hoisted(()=>({admin:vi.fn(),auth:vi.fn(),db:vi.fn(),createGatewayOrder:vi.fn(),fetchPayments:vi.fn()}));
vi.mock('../server/middleware/auth',()=>({isCallerAdminAuthorized:dbMock.admin,verifyAuthToken:dbMock.auth,getAdminFirestore:dbMock.db}));
vi.mock('../server/razorpay',()=>({razorpayClient:()=>({orders:{create:dbMock.createGatewayOrder,fetchPayments:dbMock.fetchPayments}})}));
import { shopRouter } from '../server/routes/shop';
import { defaultShopSettings } from '../src/lib/shop';
beforeEach(()=>{vi.clearAllMocks();dbMock.admin.mockResolvedValue({authorized:false});dbMock.auth.mockResolvedValue(null);});
async function call(path:string,method='GET',body?:unknown){
 const app=express();app.use(express.json());app.use(shopRouter);const server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));
 try{const res=await fetch('http://127.0.0.1:'+(server.address() as {port:number}).port+path,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {status:res.status,body:await res.json()};}
 finally{server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}
}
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

it('creates and reserves stock for a shop order only after capture, once per checkout',async()=>{
 const policy={en:'Policy',ta:'Policy'};
 const product={sku:'REMOTE',name:'Remote',nameTa:'',category:'Remotes',description:'',descriptionTa:'',
  compatibility:'',compatibilityTa:'',price:5000,stock:2,active:true,image:'',revision:1};
 const records=new Map<string,Record<string,unknown>>([
  ['shop_settings/store',{...defaultShopSettings,open:true,revision:1,shipping:policy,returns:policy,refunds:policy}],
  ['shop_products/REMOTE',product],
 ]);
 function snapshot(path:string){return {exists:records.has(path),data:()=>records.get(path),ref:path};}
 const tx={
  get:async (path:string)=>snapshot(path),
  getAll:async (...paths:string[])=>paths.map(snapshot),
  create:(path:string,value:Record<string,unknown>)=>{expect(records.has(path)).toBe(false);records.set(path,value);},
  update:(path:string,value:Record<string,unknown>)=>records.set(path,{...records.get(path),...value}),
 };
 dbMock.db.mockReturnValue({
  collection:(name:string)=>({doc:(id:string)=>({get:()=>snapshot(name+'/'+id),toString:()=>name+'/'+id})}),
  runTransaction:(run:(transaction:unknown)=>unknown)=>run({
   get:(ref:unknown)=>tx.get(String(ref)),
   getAll:(...refs:unknown[])=>tx.getAll(...refs.map(String)),
   create:(ref:unknown,value:Record<string,unknown>)=>tx.create(String(ref),value),
   update:(ref:unknown,value:Record<string,unknown>)=>tx.update(String(ref),value),
  }),
 });
 dbMock.auth.mockResolvedValue({uid:'shopper',signInProvider:'google.com'});
 dbMock.createGatewayOrder.mockResolvedValue({id:'order_shop123'});
 const checkout=await call('/api/shop/orders/checkout','POST',{
  requestId:'a90c89ea-c6a5-4cfc-96f0-00112df9d043',items:[{sku:'REMOTE',quantity:1,price:5000}],
  name:'Customer',phone:'9876543210',address:'123 Example Street',city:'Chennai',state:'Tamil Nadu',pincode:'600001',
  policyRevision:1,shippingFee:0,acceptPolicies:true,
 });
 expect(checkout.status).toBe(200);
 const id=checkout.body.id;
 const orderPath='shop_orders/'+id;
 const payment={id:'pay_shop123',order_id:'order_shop123',amount:5000,currency:'INR'};
 dbMock.fetchPayments.mockResolvedValue({items:[{...payment,status:'authorized'}]});
 expect((await call('/api/shop/orders/verify','POST',{id})).body).toEqual({pending:true});
 expect(records.has(orderPath)).toBe(false);
 expect(records.get('shop_products/REMOTE')?.stock).toBe(2);
 dbMock.fetchPayments.mockResolvedValue({items:[{...payment,status:'captured'}]});
 expect((await call('/api/shop/orders/verify','POST',{id})).body).toEqual({id});
 expect((await call('/api/shop/orders/verify','POST',{id})).body).toEqual({id});
 expect(records.get(orderPath)).toMatchObject({status:'confirmed',providerPaymentId:payment.id,total:5000});
 expect(records.get('shop_products/REMOTE')?.stock).toBe(1);
});
