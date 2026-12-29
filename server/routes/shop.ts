import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { randomUUID, createHash } from 'node:crypto';
import { getStorage } from 'firebase-admin/storage';
import config from '../../firebase-applet-config.json';
import { getAdminFirestore, isCallerAdminAuthorized, verifyAuthToken } from '../middleware/auth';
import { adminLimiter, orderCreateLimiter } from '../middleware/rateLimiter';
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
shopRouter.use('/api/shop/orders', async (req,res,next) => {
  const user = await verifyAuthToken(req);
  if(!user || !canSignInToBook(user.signInProvider)) {res.status(401).json({error:'Sign in to continue.'}); return;}
  res.locals.uid = user.uid; next();
});
shopRouter.get('/api/shop/orders', async (_req,res) => {
  try { const rows = await orders().where('uid','==',res.locals.uid).limit(100).get();
    res.json({orders:rows.docs.map(d => { const {uid, policies, ...row} = d.data(); return row; }).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))});
  } catch(e) {fail(res,e);}
});
shopRouter.post('/api/shop/orders', orderCreateLimiter, async (req,res) => {
  try {
    const input = shopOrderSchema.parse(req.body);
    const uid: string = res.locals.uid;
    const id = 'SHOP-' + createHash('sha256').update(uid+':'+input.requestId).digest('hex').slice(0,24).toUpperCase();
    const ref = orders().doc(id);
    const result = await db().runTransaction(async tx => {
      const existing = await tx.get(ref);
      if(existing.exists) return {id,status:existing.data()!.status};
      const s = settings((await tx.get(settingsRef())).data());
      if(!s.open || !readyToOpen(s)) throw new ShopError(409,'Shop orders are not open yet.');
      if(s.revision !== input.policyRevision || s.shippingFee !== input.shippingFee) throw new ShopError(409,'Shipping or policies changed. Please reload and review.');
      const snaps = await tx.getAll(...input.items.map(i=>products().doc(i.sku)));
      let items: ShopOrder['items'];
      try {items = checkShopItems(input.items,snaps.filter(d=>d.exists).map(d=>safeProduct(d.data()!)));} catch(e) {throw new ShopError(409,(e as Error).message);}
      const total = items.reduce((sum,i)=>sum+i.price*i.quantity,s.shippingFee);
      const {name,phone,address,city,state,pincode} = input;
      const record: ShopOrder = {id,status:'requested',items,shippingFee:s.shippingFee,total,createdAt:new Date().toISOString(),revision:1,name,phone,address,city,state,pincode,carrier:'',tracking:'',paymentNote:'',refundNote:''};
      tx.create(ref,{...record,uid,policies:{shipping:s.shipping,returns:s.returns,refunds:s.refunds,revision:s.revision}});
      return {id,status:record.status};
    });
    res.status(201).json(result);
  } catch(e) {fail(res,e);}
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
      if(data.status==='shipped'&&(!data.carrier||!data.tracking))throw new ShopError(400,'Enter courier and tracking number before marking shipped.');
      const reserve=o.status==='requested'&&data.status==='confirmed';
      const restock=(o.status==='confirmed'&&data.status==='cancelled') || (data.status==='returned'&&o.status!=='returned'&&data.restock);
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
