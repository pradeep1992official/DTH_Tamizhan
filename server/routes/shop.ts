import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { getStorage } from 'firebase-admin/storage';
import config from '../../firebase-applet-config.json';
import { getAdminFirestore, isCallerAdminAuthorized, verifyAuthToken } from '../middleware/auth';
import { adminLimiter, orderCreateLimiter } from '../middleware/rateLimiter';
import { canSignInToBook } from '../../src/lib/bookingSignIn';
import { razorpayClient, verifyPaymentSignature } from '../razorpay';
import { checkShopItems, defaultShopSettings, nextShopStatuses, readyToOpen, savedShopAddressSchema, shopOrderSchema, shopOrderUpdateSchema, shopProductSchema, shopSettingsSchema, shopStatuses, skuSchema, type SavedShopAddress, type ShopOrder, type ShopProduct, type ShopSettings } from '../../src/lib/shop';

export const shopRouter = Router();
const db = getAdminFirestore;
const products = () => db().collection('shop_products');
const orders = () => db().collection('shop_orders');
const checkouts = () => db().collection('shop_checkouts');
const checkoutId = z.string().regex(/^SHOP-[A-F0-9]{24}$/);
const paymentId = z.string().regex(/^pay_[a-zA-Z0-9]+$/);
const settingsRef = () => db().collection('shop_settings').doc('store');
const settings = (data: FirebaseFirestore.DocumentData | undefined): ShopSettings => data ? {...shopSettingsSchema.parse(Object.fromEntries(Object.entries(data).filter(([k]) => k !== 'revision'))), revision: Number(data.revision)} : defaultShopSettings;
const safeProduct = (data: FirebaseFirestore.DocumentData): ShopProduct => ({...shopProductSchema.parse(Object.fromEntries(Object.entries(data).filter(([k]) => k !== 'revision'))), revision: Number(data.revision)});
class ShopError extends Error { constructor(public status: number, msg: string) { super(msg); } }
function fail(res: Response, e: unknown) {
  if (e instanceof ShopError) res.status(e.status).json({error: e.message});
  else if (e instanceof z.ZodError) res.status(400).json({error: e.issues.map(x => x.message).join('; ')});
  else res.status(503).json({error:'Shop service is temporarily unavailable. Please try again.'});
}
shopRouter.use(['/api/shop','/api/admin/shop'], (_req,res,next) => {res.setHeader('Cache-Control','no-store'); next();});
shopRouter.get('/api/shop/catalog', async (_req,res) => {
  try {
    const s = settings((await settingsRef().get()).data());
    const rows = s.open ? (await products().where('active','==',true).limit(250).get()).docs.map(d => safeProduct(d.data())) : [];
    res.json({settings:s.open?s:{...defaultShopSettings,revision:s.revision}, products:rows});
  } catch(e) {fail(res,e);}
});
shopRouter.use(['/api/shop/orders','/api/shop/addresses'], async (req,res,next) => {
  const user = await verifyAuthToken(req);
  if(!user || !canSignInToBook(user.signInProvider)) {res.status(401).json({error:'Sign in to continue.'}); return;}
  res.locals.uid = user.uid; next();
});
const addressBook = (uid:string) => db().collection('shop_address_books').doc(uid);
shopRouter.get('/api/shop/addresses', async (_req,res) => {
  try {
    const snapshot = await addressBook(res.locals.uid).get();
    res.json({addresses:snapshot.data()?.addresses ?? []});
  } catch(e) {fail(res,e);}
});
shopRouter.post('/api/shop/addresses', adminLimiter, async (req,res) => {
  try {
    const address = savedShopAddressSchema.parse(req.body);
    const ref = addressBook(res.locals.uid);
    const result = await db().runTransaction(async tx => {
      const saved: SavedShopAddress[] = (await tx.get(ref)).data()?.addresses ?? [];
      const match = saved.find(({id: _id,...fields})=>JSON.stringify(savedShopAddressSchema.parse(fields))===JSON.stringify(address));
      if(match) return {addresses:saved,id:match.id};
      if(saved.length>=10) throw new ShopError(409,'Remove a saved address before adding another.');
      const id = randomBytes(32).toString('hex');
      const updated = [...saved,{...address,id}];
      tx.set(ref,{addresses:updated});
      return {addresses:updated,id};
    });
    res.status(201).json(result);
  } catch(e) {fail(res,e);}
});
shopRouter.put('/api/shop/addresses/:id', adminLimiter, async (req,res) => {
  try {
    const id = z.string().regex(/^[a-f0-9]{64}$/).parse(req.params.id);
    const address = savedShopAddressSchema.parse(req.body);
    const ref = addressBook(res.locals.uid);
    const addresses = await db().runTransaction(async tx => {
      const saved: SavedShopAddress[] = (await tx.get(ref)).data()?.addresses ?? [];
      if(!saved.some(entry=>entry.id===id)) throw new ShopError(404,'Saved address not found.');
      const updated = saved.map(entry=>entry.id===id ? {...address,id} : entry);
      tx.set(ref,{addresses:updated});
      return updated;
    });
    res.json({addresses});
  } catch(e) {fail(res,e);}
});
shopRouter.delete('/api/shop/addresses/:id', adminLimiter, async (req,res) => {
  try {
    const id = z.string().regex(/^[a-f0-9]{64}$/).parse(req.params.id);
    const ref = addressBook(res.locals.uid);
    const addresses = await db().runTransaction(async tx => {
      const saved: SavedShopAddress[] = (await tx.get(ref)).data()?.addresses ?? [];
      const updated = saved.filter(entry=>entry.id!==id);
      if(updated.length!==saved.length) tx.set(ref,{addresses:updated});
      return updated;
    });
    res.json({addresses});
  } catch(e) {fail(res,e);}
});
shopRouter.get('/api/shop/orders', async (_req,res) => {
  try { const rows = await orders().where('uid','==',res.locals.uid).limit(100).get();
    res.json({orders:rows.docs.map(d => { const {uid, policies, ...row} = d.data(); return row; }).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))});
  } catch(e) {fail(res,e);}
});
shopRouter.post('/api/shop/orders/checkout', orderCreateLimiter, async (req,res) => {
  try {
    const input = shopOrderSchema.parse(req.body);
    const uid: string = res.locals.uid;
    const id = 'SHOP-' + createHash('sha256').update(uid+':'+input.requestId).digest('hex').slice(0,24).toUpperCase();
    const ref = checkouts().doc(id);
    const fingerprint = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    const pending = await db().runTransaction(async tx => {
      const existing = (await tx.get(ref)).data();
      if(existing) {
        if(existing.fingerprint !== fingerprint) throw new ShopError(409,'Checkout details changed.');
        return existing;
      }
      const s = settings((await tx.get(settingsRef())).data());
      if(!s.open || !readyToOpen(s)) throw new ShopError(409,'Shop orders are not open yet.');
      if(s.revision !== input.policyRevision || s.shippingFee !== input.shippingFee) throw new ShopError(409,'Shipping or policies changed. Please reload and review.');
      const snaps = await tx.getAll(...input.items.map(i=>products().doc(i.sku)));
      let items: ShopOrder['items'];
      try {items = checkShopItems(input.items,snaps.filter(d=>d.exists).map(d=>safeProduct(d.data()!)));} catch(e) {throw new ShopError(409,(e as Error).message);}
      const total = items.reduce((sum,i)=>sum+i.price*i.quantity,s.shippingFee);
      const {name,phone,address,city,state,pincode} = input;
      const record: ShopOrder = {id,status:'requested',items,shippingFee:s.shippingFee,total,createdAt:new Date().toISOString(),revision:1,name,phone,address,city,state,pincode,carrier:'',tracking:'',paymentNote:'',refundNote:''};
      const checkout = {record,uid,fingerprint,providerOrderId:'',policies:{shipping:s.shipping,returns:s.returns,refunds:s.refunds,revision:s.revision}};
      tx.create(ref,checkout);
      return checkout;
    });
    let providerOrderId = pending.providerOrderId;
    if(!providerOrderId) {
      const gatewayOrder = await razorpayClient().orders.create({amount:pending.record.total,currency:'INR',receipt:id,notes:{purpose:'shop',checkout_id:id}});
      providerOrderId = await db().runTransaction(async tx => {
        const bound = (await tx.get(ref)).data()!.providerOrderId;
        if(bound) return bound;
        tx.update(ref,{providerOrderId:gatewayOrder.id});
        return gatewayOrder.id;
      });
    }
    res.json({id,order_id:providerOrderId,amount:pending.record.total,currency:'INR',key_id:process.env.RAZORPAY_KEY_ID});
  } catch(e) {fail(res,e);}
});

async function finalizeShopPayment(id: string, orderId: string, payment: {id:string;order_id?:string;status:string;amount:number|string;currency:string}) {
  return db().runTransaction(async tx => {
    const pending = (await tx.get(checkouts().doc(id))).data();
    if(!pending || pending.providerOrderId !== orderId || payment.order_id !== orderId ||
      payment.currency !== 'INR' || Number(payment.amount) !== pending.record.total || payment.status !== 'captured') {
      throw new ShopError(409,'Shop payment has not been confirmed.');
    }
    const ref = orders().doc(id);
    const existing = (await tx.get(ref)).data();
    if(existing) {
      if(existing.providerPaymentId !== payment.id) throw new ShopError(409,'Payment reference mismatch.');
      return {id};
    }
    const items: ShopOrder['items'] = pending.record.items;
    const stock = await tx.getAll(...items.map(item=>products().doc(item.sku)));
    const hasStock = stock.every((snap,i)=>{
      const product = snap.data();
      return product?.active === true && product.stock >= items[i].quantity;
    });
    if(hasStock) stock.forEach((snap,i)=>{
      const product = snap.data()!;
      tx.update(snap.ref,{stock:product.stock-items[i].quantity,revision:product.revision+1});
    });
    tx.create(ref,{...pending.record,uid:pending.uid,policies:pending.policies,createdAt:new Date().toISOString(),
      status:hasStock?'confirmed':'requested',
      providerOrderId:orderId,providerPaymentId:payment.id,paymentNote:'Paid via Razorpay ('+payment.id+').'});
    return {id};
  });
}

export async function reconcileShopPayment(id: unknown, orderId: string, capturedPaymentId: unknown) {
  const payment = await razorpayClient().payments.fetch(paymentId.parse(capturedPaymentId));
  return finalizeShopPayment(checkoutId.parse(id),orderId,payment);
}

shopRouter.post('/api/shop/orders/verify', orderCreateLimiter, async (req,res) => {
  try {
    const input = z.object({id:checkoutId,paymentId:paymentId.optional(),signature:z.string().regex(/^[a-f0-9]{64}$/i).optional()}).strict().parse(req.body);
    const pending = (await checkouts().doc(input.id).get()).data();
    if(!pending || pending.uid !== res.locals.uid || !pending.providerOrderId) throw new ShopError(404,'Checkout not found.');
    if(input.paymentId || input.signature) {
      const secret = process.env.RAZORPAY_KEY_SECRET;
      if(!secret || !input.paymentId || !input.signature || !verifyPaymentSignature(pending.providerOrderId,input.paymentId,input.signature,secret)) {
        throw new ShopError(400,'Payment could not be verified.');
      }
      res.json(await reconcileShopPayment(input.id,pending.providerOrderId,input.paymentId));
      return;
    }
    const payments = await razorpayClient().orders.fetchPayments(pending.providerOrderId);
    const captured = payments.items.find(payment=>payment.status==='captured');
    if(!captured) {
      res.json({pending:payments.items.some(payment=>payment.status==='authorized')});
      return;
    }
    res.json(await finalizeShopPayment(input.id,pending.providerOrderId,captured));
  }catch(e){fail(res,e);}
});
shopRouter.use('/api/admin/shop', adminLimiter, async (req,res,next) => {
  try {if(!(await isCallerAdminAuthorized(req,new Set())).authorized){res.status(403).json({error:'Administrator access required.'});return;} next();}
  catch {res.status(503).json({error:'Administrator access could not be checked.'});}
});
shopRouter.get('/api/admin/shop', async (req,res) => {
  try {
    const status = z.enum([...shopStatuses,'ready']).optional().parse(req.query.status);
    const productRows = req.query.stock==='out' ? products().where('active','==',true).where('stock','==',0) : products();
    const orderRows = status==='ready' ? orders().where('status','in',['confirmed','packed'])
      : status ? orders().where('status','==',status) : orders().orderBy('createdAt','desc');
    const [s,p,o] = await Promise.all([settingsRef().get(),productRows.limit(250).get(),orderRows.limit(100).get()]);
    res.json({settings:settings(s.data()),products:p.docs.map(d=>safeProduct(d.data())),orders:o.docs.map(d=>{const {uid,policies,...row}=d.data();return row;}).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))});
  }catch(e){fail(res,e);}
});
shopRouter.put('/api/admin/shop/settings', async (req,res)=>{
  try{
    const {revision, data} = z.object({revision:z.number().int().min(0),data:shopSettingsSchema}).strict().parse(req.body);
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
shopRouter.put('/api/admin/shop/orders/:id',async(req,res)=>{
  try{
    if(!/^SHOP-[A-F0-9]{24}$/.test(req.params.id))throw new ShopError(400,'Invalid order.');
    const data=shopOrderUpdateSchema.parse(req.body);
    await db().runTransaction(async tx=>{
      const ref=orders().doc(req.params.id),snap=await tx.get(ref);
      if(!snap.exists)throw new ShopError(404,'Order not found.');
      const o=snap.data() as ShopOrder;
      if(o.revision!==data.revision)throw new ShopError(409,'Order changed. Reload before saving.');
      if(o.status!==data.status&&!nextShopStatuses(o.status).includes(data.status))throw new ShopError(409,'Invalid order status change.');
      if(data.status==='shipped'&&(!data.carrier||!data.tracking))throw new ShopError(400,'Enter courier and tracking number before dispatching.');
      const reserve=o.status==='requested'&&data.status==='confirmed';
      const restock=((o.status==='confirmed'||o.status==='packed')&&data.status==='cancelled') || (data.status==='returned'&&o.status!=='returned'&&data.restock);
      if(data.restock&&!(data.status==='returned'&&o.status!=='returned'))throw new ShopError(400,'Restock only when accepting a returned item.');
      if(reserve||restock){
        const snaps=await tx.getAll(...o.items.map(i=>products().doc(i.sku)));
        for (let n=0;n<o.items.length;n++){
          const i=o.items[n],p=snaps[n].data();
          if(!p||reserve&&(!p.active||p.stock<i.quantity))throw new ShopError(409,'Insufficient stock for '+i.sku);
          const quantity=Number(p.stock)+(reserve?-i.quantity:i.quantity);
          if(quantity<0||quantity>100000)throw new ShopError(409,'Stock out of range.');
          tx.update(snaps[n].ref,{stock:quantity,revision:Number(p.revision)+1});
        }
      }
      const {restock: _restock,revision,...update}=data;
      tx.update(ref,{...update,revision:revision+1,updatedAt:new Date().toISOString()});
    });
    res.json({success:true});
  }catch(e){fail(res,e);}
});
