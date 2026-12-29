import { Router, type Response } from 'express';
import { z } from 'zod';
import { randomUUID, createHash } from 'node:crypto';
import { getStorage } from 'firebase-admin/storage';
import config from '../../firebase-applet-config.json';
import { getAdminFirestore, isCallerAdminAuthorized, verifyAuthToken } from '../middleware/auth';
import { adminLimiter, orderCreateLimiter } from '../middleware/rateLimiter';
import { ShopPaymentError, readShopOrder, reconcileShopPayment, shopCheckoutLock, shopPaymentMode, startShopCheckout, verifyShopCheckout, type StoredShopOrder } from '../models/shopPayment';
import { canSignInToBook } from '../../src/lib/bookingSignIn';
import { checkShopItems, defaultShopSettings, nextShopStatuses, readyToOpen, shopOrderSchema, shopOrderUpdateSchema, shopProductSchema, shopSettingsSchema, skuSchema, type ShopOrder, type ShopProduct, type ShopSettings } from '../../src/lib/shop';

export const shopRouter = Router();
const db = getAdminFirestore;
const products = () => db().collection('shop_products');
const orders = () => db().collection('shop_orders');
const settingsRef = () => db().collection('shop_settings').doc('store');
const settings = (data: FirebaseFirestore.DocumentData | undefined): ShopSettings => data ? {...shopSettingsSchema.parse(Object.fromEntries(Object.entries(data).filter(([k]) => k !== 'revision'))), revision: Number(data.revision)} : defaultShopSettings;
const safeProduct = (data: FirebaseFirestore.DocumentData): ShopProduct => ({...shopProductSchema.parse(Object.fromEntries(Object.entries(data).filter(([k]) => k !== 'revision'))), revision: Number(data.revision)});
class ShopError extends Error { constructor(public status: number, msg: string) { super(msg); } }
function fail(res: Response, e: unknown) {
  if (e instanceof ShopError || e instanceof ShopPaymentError) res.status(e.status).json({error: e.message});
  else if (e instanceof z.ZodError) res.status(400).json({error: e.issues.map(x => x.message).join('; ')});
  else res.status(503).json({error:'Shop service is temporarily unavailable. Please try again.'});
}
shopRouter.use(['/api/shop','/api/admin/shop'], (_req,res,next) => {res.setHeader('Cache-Control','no-store'); next();});
shopRouter.get('/api/shop/catalog', async (_req,res) => {
  try {
    const s = settings((await settingsRef().get()).data());
    const rows = s.open ? (await products().where('active','==',true).limit(250).get()).docs.map(d => safeProduct(d.data())) : [];
    res.json({settings:s.open?s:{...defaultShopSettings,revision:s.revision}, products:rows, paymentAvailable: Boolean(shopPaymentMode()), testMode:shopPaymentMode()==='test'});
  } catch(e) {fail(res,e);}
});
shopRouter.use('/api/shop/orders', async (req,res,next) => {
  const user = await verifyAuthToken(req);
  if(!user || !canSignInToBook(user.signInProvider)) {res.status(401).json({error:'Sign in to continue.'}); return;}
  res.locals.uid = user.uid; next();
});
shopRouter.get('/api/shop/orders', async (_req,res) => {
  try {
    const uid:string=res.locals.uid;
    const [rows,lock]=await Promise.all([orders().where('uid','==',uid).limit(100).get(),shopCheckoutLock(uid).get()]);
    const result=rows.docs.map(d=>publicOrder(d.data() as StoredShopOrder));
    const activeId=lock.data()?.orderId;
    if(typeof activeId==='string'&&!result.some(o=>o.id===activeId)){const active=await readShopOrder(activeId,uid);result.push(publicOrder(active));}
    res.json({orders:result.sort((a,b)=>b.createdAt.localeCompare(a.createdAt))});
  } catch(e) {fail(res,e);}
});
shopRouter.post('/api/shop/orders', orderCreateLimiter, async (req,res) => {
  try {
    const input = shopOrderSchema.parse(req.body);
    const mode=shopPaymentMode();if(!mode)throw new ShopError(503,'Shop payments are not available yet. Please try again later.');
    const uid: string = res.locals.uid;
    const id = 'SHOP-' + createHash('sha256').update(uid+':'+input.requestId).digest('hex').slice(0,24).toUpperCase();
    const ref = orders().doc(id);
    const result = await db().runTransaction(async tx => {
      const existing = await tx.get(ref);
      if(existing.exists) return {id,status:existing.data()!.status};
      const lock=shopCheckoutLock(uid), locked=await tx.get(lock);
      if(locked.exists){
        const active=await tx.get(orders().doc(locked.data()!.orderId));
        if(active.exists&&active.data()?.uid===uid&&active.data()?.status==='requested'&&active.data()?.paymentState==='pending') return {id:active.id,status:'requested',resume:true};
      }
      const s = settings((await tx.get(settingsRef())).data());
      if(!s.open || !readyToOpen(s)) throw new ShopError(409,'Shop orders are not open yet.');
      if(s.revision !== input.policyRevision || s.shippingFee !== input.shippingFee) throw new ShopError(409,'Shipping or policies changed. Please reload and review.');
      const snaps = await tx.getAll(...input.items.map(i=>products().doc(i.sku)));
      let items: ShopOrder['items'];
      try {items = checkShopItems(input.items,snaps.filter(d=>d.exists).map(d=>safeProduct(d.data()!)));} catch(e) {throw new ShopError(409,(e as Error).message);}
      const total = items.reduce((sum,i)=>sum+i.price*i.quantity,s.shippingFee);
      const {name,phone,address,city,state,pincode} = input;
      const record: ShopOrder = {id,status:'requested',paymentState:'pending',paymentId:'',refundedPaise:0,testMode:mode==='test',items,shippingFee:s.shippingFee,total,createdAt:new Date().toISOString(),revision:1,name,phone,address,city,state,pincode,carrier:'',tracking:'',paymentNote:'',refundNote:''};
      if(total<=0||!Number.isSafeInteger(total)||total>100000000)throw new ShopError(400,'Order total exceeds the permitted checkout amount.');
      // Reserve all units atomically before a gateway order can be created.
      for(let i=0;i<snaps.length;i++){const prod=safeProduct(snaps[i].data()!);tx.update(snaps[i].ref,{stock:prod.stock-items[i].quantity,revision:prod.revision+1});}
      tx.set(lock,{orderId:id});
      tx.create(ref,{...record,uid,reserved:true,providerOrderId:'',gatewayStarted:false,policies:{shipping:s.shipping,returns:s.returns,refunds:s.refunds,revision:s.revision}});
      return {id,status:record.status};
    });
    res.status(201).json(result);
  } catch(e) {fail(res,e);}
});
function publicOrder(o:StoredShopOrder){
  const {uid,providerOrderId,gatewayStarted,reserved,...rest}=o;
  // Whitelist financial and customer-visible fields, not the internal policy snapshot.
  const {id,status,paymentState,paymentId,refundedPaise,testMode,items,shippingFee,total,createdAt,revision,name,phone,address,city,state,pincode,carrier,tracking,paymentNote,refundNote}=rest;
  return {id,status,paymentState,paymentId,refundedPaise,testMode,items,shippingFee,total,createdAt,revision,name,phone,address,city,state,pincode,carrier,tracking,paymentNote,refundNote};
}
shopRouter.post('/api/shop/orders/:id/checkout',orderCreateLimiter,async(req,res)=>{
  try{z.object({}).strict().parse(req.body);const result=await startShopCheckout(req.params.id,res.locals.uid);res.json({...result,order:publicOrder(result.order)});}
  catch(e){fail(res,e);}
});
shopRouter.post('/api/shop/orders/:id/verify',orderCreateLimiter,async(req,res)=>{
  try{
    const input=z.object({razorpay_order_id:z.string().regex(/^order_[A-Za-z0-9]+$/),razorpay_payment_id:z.string().regex(/^pay_[A-Za-z0-9]+$/),razorpay_signature:z.string().regex(/^[a-f0-9]{64}$/i)}).strict().parse(req.body);
    res.json({order:publicOrder(await verifyShopCheckout(req.params.id,res.locals.uid,input))});
  }catch(e){fail(res,e);}
});
shopRouter.post('/api/shop/orders/:id/check-payment',orderCreateLimiter,async(req,res)=>{
  try{z.object({}).strict().parse(req.body);const result=await reconcileShopPayment(req.params.id,res.locals.uid);res.json({order:publicOrder(result.order),authorized:result.authorized});}
  catch(e){fail(res,e);}
});
shopRouter.use('/api/admin/shop', adminLimiter, async (req,res,next) => {
  try {if(!(await isCallerAdminAuthorized(req,new Set())).authorized){res.status(403).json({error:'Administrator access required.'});return;} next();}
  catch {res.status(503).json({error:'Administrator access could not be checked.'});}
});
shopRouter.get('/api/admin/shop', async (_req,res) => {
  try {
    const [s,p,o] = await Promise.all([settingsRef().get(),products().limit(250).get(),orders().orderBy('createdAt','desc').limit(100).get()]);
    res.json({settings:settings(s.data()),products:p.docs.map(d=>safeProduct(d.data())),orders:o.docs.map(d=>{const {uid,policies,...row}=d.data();return row;})});
  }catch(e){fail(res,e);}
});
shopRouter.put('/api/admin/shop/settings', async (req,res)=>{
  try{
    const {revision, data} = z.object({revision:z.number().int().min(0),data:shopSettingsSchema}).strict().parse(req.body);
    if(data.open && !shopPaymentMode())throw new ShopError(400,'Razorpay shop payments are not configured. Keep the shop closed until test and payment setup is complete.');
    if(data.open && !readyToOpen(data))throw new ShopError(400,'Save English and Tamil shipping, return and refund policies before opening the shop.');
    await db().runTransaction(async tx=>{
      const old=settings((await tx.get(settingsRef())).data());
      if(old.revision!==revision)throw new ShopError(409,'Settings changed. Reload first.');
      tx.set(settingsRef(),{...data,revision:revision+1});
    });
    res.json({success:true});
  }catch(e){fail(res,e);}
});
shopRouter.put('/api/admin/shop/products/:sku',async(req,res)=>{
  try{
    const sku=skuSchema.parse(req.params.sku);
    const {revision,data}=z.object({revision:z.number().int().min(0),data:shopProductSchema}).strict().parse(req.body);
    if(data.sku!==sku)throw new ShopError(400,'SKU cannot change. Create a new product instead.');
    await db().runTransaction(async tx=>{
      const ref=products().doc(sku);const old=await tx.get(ref);
      if((old.exists?Number(old.data()!.revision):0)!==revision)throw new ShopError(409,'Product or stock changed. Reload before saving.');
      tx.set(ref,{...data,revision:revision+1});
    });
    res.json({success:true});
  }catch(e){fail(res,e);}
});
shopRouter.post('/api/admin/shop/photo',async(req,res)=>{
  try{
    const {contentType,base64}=z.object({contentType:z.enum(['image/png','image/jpeg','image/webp']),base64:z.string().min(1).max(2800000)}).strict().parse(req.body);
    const bytes=Buffer.from(base64,'base64');
    const valid= contentType==='image/png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):contentType==='image/jpeg'?bytes[0]===255&&bytes[1]===216:bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
    if(!valid||bytes.length>2*1024*1024)throw new ShopError(400,'Upload a PNG, JPEG or WebP photo up to 2 MB.');
    const bucket=getStorage().bucket(config.storageBucket), path='shop-products/'+randomUUID(),token=randomUUID();
    await bucket.file(path).save(bytes,{resumable:false,contentType,metadata:{cacheControl:'public,max-age=86400',metadata:{firebaseStorageDownloadTokens:token}}});
    res.json({url:'https://firebasestorage.googleapis.com/v0/b/'+bucket.name+'/o/'+encodeURIComponent(path)+'?alt=media&token='+token});
  }catch(e){fail(res,e);}
});
shopRouter.post('/api/admin/shop/orders/:id/check-payment',async(req,res)=>{
  try{
    const input=z.object({providerOrderId:z.string().regex(/^order_[A-Za-z0-9]+$/).optional()}).strict().parse(req.body);
    const result=await reconcileShopPayment(req.params.id,undefined,input.providerOrderId);
    res.json({order:publicOrder(result.order),authorized:result.authorized});
  }catch(e){fail(res,e);}
});
shopRouter.put('/api/admin/shop/orders/:id',async(req,res)=>{
  try{
    if(!/^SHOP-[A-F0-9]{24}$/.test(req.params.id))throw new ShopError(400,'Invalid order.');
    const data=shopOrderUpdateSchema.parse(req.body);
    const before=await readShopOrder(req.params.id);
    // Never release an in-flight reservation or approve fulfilment on stale financial status.
    if(data.status!==before.status&&(data.status==='cancelled'||data.status==='confirmed'||data.status==='shipped')){
      if(before.gatewayStarted&&!before.providerOrderId)throw new ShopError(409,'Payment creation is unresolved. Reconcile the Razorpay order first.');
      const checked=await reconcileShopPayment(req.params.id);
      if(checked.authorized&&checked.order.paymentState==='pending')throw new ShopError(409,'Payment is being confirmed. Wait before cancelling or dispatching.');
      if(checked.order.paymentState==='pending'&&before.providerOrderId&&data.status==='cancelled'&&Date.now()-Date.parse(before.createdAt)<30*60000)throw new ShopError(409,'Wait 30 minutes before releasing an unpaid checkout.');
    }
    await db().runTransaction(async tx=>{
      const ref=orders().doc(req.params.id),snap=await tx.get(ref);
      if(!snap.exists)throw new ShopError(404,'Order not found.');
      const o=snap.data() as StoredShopOrder;
      if(o.revision!==data.revision)throw new ShopError(409,'Order changed. Reload before saving.');
      if(data.status==='cancelled'&&o.gatewayStarted&&!o.providerOrderId)throw new ShopError(409,'Payment creation is unresolved. Reconcile first.');
      if(o.status!==data.status&&!nextShopStatuses(o.status).includes(data.status))throw new ShopError(409,'Invalid order status change.');
      if(data.status==='shipped'&&(!data.carrier||!data.tracking))throw new ShopError(400,'Enter courier and tracking number before marking shipped.');
      if(data.status!==o.status&&['confirmed','shipped','delivered'].includes(data.status)&&(o.paymentState!=='paid'||!o.reserved||o.testMode))throw new ShopError(409,'Only verified live prepaid orders with reserved stock can be fulfilled.');
      const restock=(['requested','confirmed'].includes(o.status)&&data.status==='cancelled'&&o.reserved) || (data.status==='returned'&&o.status!=='returned'&&data.restock);
      if(data.restock&&!(data.status==='returned'&&o.status!=='returned'))throw new ShopError(400,'Restock only when accepting a returned item.');
      const lock=shopCheckoutLock(o.uid),lockSnap=await tx.get(lock);
      if(restock){
        const snaps=await tx.getAll(...o.items.map(i=>products().doc(i.sku)));
        for (let n=0;n<o.items.length;n++){
          const i=o.items[n],p=snaps[n].data();
          if(!p)throw new ShopError(409,'Product missing for '+i.sku);
          const quantity=Number(p.stock)+i.quantity;
          if(quantity<0||quantity>100000)throw new ShopError(409,'Stock out of range.');
          tx.update(snaps[n].ref,{stock:quantity,revision:Number(p.revision)+1});
        }
      }
      const {restock: _restock,revision,...update}=data;
      const terminal=data.status==='cancelled'||data.status==='returned';
      const paymentState=terminal&&o.paymentState==='paid'?'refund_required':o.paymentState;
      if(terminal&&lockSnap.data()?.orderId===o.id)tx.delete(lock);
      tx.update(ref,{...update,paymentState,reserved:restock?false:o.reserved,revision:revision+1,updatedAt:new Date().toISOString()});
    });
    res.json({success:true});
  }catch(e){fail(res,e);}
});
