import React,{useEffect,useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {categories,defaultShopSettings,nextShopStatuses,shopMoney,shopProductSchema,shopSettingsSchema,type ShopOrder,type ShopProduct,type ShopSettings,type ShopStatus} from '../../lib/shop';
import {shopCall} from './ShopPage';

const blank:ShopProduct={sku:'',name:'',nameTa:'',category:'Remotes',description:'',descriptionTa:'',compatibility:'',compatibilityTa:'',price:0,stock:0,active:false,image:'',revision:0};
type Data={products:ShopProduct[];settings:ShopSettings;orders:ShopOrder[]};
const localDemoOrder = (): ShopOrder | null => import.meta.env.DEV && ['localhost','127.0.0.1','[::1]'].includes(window.location.hostname)
  ? {
    id:'DEMO-SHOP-001',status:'confirmed',paymentState:'paid',paymentId:'',refundedPaise:0,testMode:true,items:[{sku:'DEMO-REMOTE',name:'Sample DTH remote',quantity:1,price:39900}],
    shippingFee:8000,total:47900,createdAt:new Date().toISOString(),revision:1,
    name:'Sample Customer',phone:'',address:'Sample delivery address',city:'Chennai',state:'Tamil Nadu',pincode:'600001',
    carrier:'',tracking:'',paymentNote:'Demo payment confirmed. No money was collected.',refundNote:'',
  }
  : null;
export function AdminShop() {
  const [params,setParams]=useSearchParams();
  const status=params.get('status');
  const outOfStock=params.get('stock')==='out';
  const [data,setData]=useState<Data|null>(null),[tab,setTab]=useState(outOfStock?'products':'orders'),[product,setProduct]=useState<ShopProduct>(blank),[settings,setSettings]=useState<ShopSettings>(defaultShopSettings),[order,setOrder]=useState<ShopOrder|null>(null),[restock,setRestock]=useState(false);
  const [providerRef,setProviderRef]=useState('');
  const [pinEntry,setPinEntry]=useState('');
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[filter,setFilter]=useState('');
  const [showCancelled,setShowCancelled]=useState(false);
  const [demoOrder,setDemoOrder]=useState(localDemoOrder);
  const listedOrders = demoOrder && (!status || status===demoOrder.status || status==='ready'&&['confirmed','packed'].includes(demoOrder.status)) ? [demoOrder,...(data?.orders??[])] : data?.orders??[];
  const change=(p:Partial<ShopProduct>)=>setProduct(old=>({...old,...p}));
  async function load(){setBusy(true);setError('');try{const query=status?'?status='+encodeURIComponent(status):outOfStock?'?stock=out':'';const result=await shopCall<Data>('/api/admin/shop'+query);setData(result);setSettings(result.settings);setPinEntry(result.settings.serviceablePins.join(', '));return result;}catch(e){setError((e as Error).message);return null;}finally{setBusy(false);}}
  useEffect(()=>{
    if(status||outOfStock)setTab(status?'orders':'products');
    setData(null);setOrder(null);void load();
  },[status,outOfStock]);
  async function run(fn:()=>Promise<void>,success:string){if(busy)return;setBusy(true);setError('');setMessage('');try{await fn();setMessage(success);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  async function saveProduct(e:React.FormEvent){e.preventDefault();await run(async()=>{const {revision,...fields}=product;const clean=shopProductSchema.parse(fields);await shopCall('/api/admin/shop/products/'+encodeURIComponent(clean.sku),'PUT',{revision,data:clean});const fresh=await load();if(fresh)setProduct(fresh.products.find(p=>p.sku===clean.sku)||blank);},'Product saved.');}
  async function upload(file?:File){if(!file)return;await run(async()=>{if(file.size>2*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('Choose a PNG, JPEG or WebP photo up to 2 MB.');const dataUrl=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=reject;r.readAsDataURL(file);});const result=await shopCall<{url:string}>('/api/admin/shop/photo','POST',{contentType:file.type,base64:dataUrl.split(',')[1]});change({image:result.url});},'Photo uploaded. Save the product to use it.');}
  async function saveSettings(e:React.FormEvent){e.preventDefault();await run(async()=>{const {revision,...fields}=settings;await shopCall('/api/admin/shop/settings','PUT',{revision,data:shopSettingsSchema.parse({...fields,serviceablePins:[...new Set(pinEntry.split(/[\s,;]+/).filter(Boolean))]})});await load();},'Shop settings saved.');}
  async function saveOrder(e:React.FormEvent){e.preventDefault();if(!order)return;
    if(order.id===demoOrder?.id){
      setError('');
      if(order.status==='shipped'&&(!order.carrier.trim()||!order.tracking.trim())){
        setError('Enter a courier and tracking number to dispatch the demo order.');return;
      }
      setDemoOrder({...order});setRestock(false);setMessage('Demo order updated for this session.');return;
    }
    await run(async()=>{const {revision,status,carrier,tracking,paymentNote,refundNote}=order;await shopCall('/api/admin/shop/orders/'+order.id,'PUT',{revision,status,carrier,tracking,paymentNote,refundNote,restock});const updated=await load();setOrder(updated?.orders.find(o=>o.id===order.id)||null);setRestock(false);},'Order updated.');
  }
  async function checkPayment(){if(!order)return;await run(async()=>{const result=await shopCall<{order:ShopOrder;authorized?:boolean}>('/api/admin/shop/orders/'+order.id+'/check-payment','POST',providerRef.trim()?{providerOrderId:providerRef.trim()}:{});const updated=await load();setOrder(updated?.orders.find(o=>o.id===order.id)||result.order);setProviderRef('');if(result.authorized)throw new Error('Payment is still being confirmed. Do not dispatch or release stock.');},'Gateway payment and refund status checked.');}
  const visible=data?.products.filter(p=>(p.name+' '+p.sku+' '+p.category).toLowerCase().includes(filter.toLowerCase()))||[];
  const existingOrder=listedOrders.find(o=>o.id===order?.id);
  return <section className="shop-admin" aria-label="Shop management">
    <div className="shop-admin-tabs">{[['products','Products & stock'],['orders','Shop orders'],['policies','Shipping & policies']].map(([k,label])=><button key={k} aria-pressed={tab===k} disabled={busy} onClick={()=>{setTab(k);setMessage('');setError('');if(status||outOfStock)setParams({});}}>{label}</button>)}<button onClick={()=>void load()} disabled={busy}>Refresh data</button></div>
    {(status||outOfStock)&&<p>Showing {status==='ready'?'orders ready to dispatch':status?status+' orders':'out-of-stock products'}. <button type="button" disabled={busy} onClick={()=>setParams({})}>Clear filter</button></p>}
    {message&&<p role="status" className="shop-notice">{message}</p>}{error&&<p role="alert" className="shop-alert">{error}</p>}
    {data&&!data.settings.open&&<div className="shop-notice">
      <strong>Customers see “Shop coming soon”.</strong>
      <p>To publish active products, fill in the English and Tamil shipping, return and refund policies, check “Open shop for prepaid orders”, and save the shop settings.</p>
      {tab!=='policies'&&<button type="button" onClick={()=>{setTab('policies');setMessage('');setError('');}}>Go to Shipping &amp; policies</button>}
    </div>}
    {!data?<p role="status">{busy?'Loading shop…':'Shop data is unavailable. Refresh to retry.'}</p>:tab==='products'?<>
    <div id="shop-product-editor" className="shop-panel"><div className="shop-admin-row"><h3>{product.revision?'Edit '+product.sku:'Add product'}</h3><button type="button" onClick={()=>setProduct({...blank})}>New product</button></div>
    <form onSubmit={saveProduct}><div className="shop-admin-grid">
    <label>SKU (unique; cannot change after saving)<input value={product.sku} required disabled={product.revision>0} placeholder="e.g. REM-AIR-001" maxLength={40} onChange={e=>change({sku:e.target.value.toUpperCase()})}/></label>
    <label>Category<select value={product.category} onChange={e=>change({category:e.target.value as ShopProduct['category']})}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
    <label>Product name<input required value={product.name} onChange={e=>change({name:e.target.value})} maxLength={100}/></label><label>Product name in Tamil<input value={product.nameTa} onChange={e=>change({nameTa:e.target.value})} maxLength={100}/></label>
    <label>Price (₹)<input type="number" min="0.01" step="0.01" required value={product.price/100||''} onChange={e=>change({price:Math.round(Number(e.target.value)*100)})}/></label>
    <label>Available stock (quantity)<input type="number" min="0" max="100000" step="1" required value={product.stock} onChange={e=>change({stock:Number(e.target.value)})}/></label>
    <label>Compatibility / supported models<input value={product.compatibility} maxLength={200} onChange={e=>change({compatibility:e.target.value})}/></label><label>Compatibility in Tamil<input value={product.compatibilityTa} maxLength={200} onChange={e=>change({compatibilityTa:e.target.value})}/></label>
    <label>Product description<textarea rows={4} value={product.description} maxLength={2000} onChange={e=>change({description:e.target.value})}/></label><label>Description in Tamil<textarea rows={4} value={product.descriptionTa} maxLength={2000} onChange={e=>change({descriptionTa:e.target.value})}/></label>
    <label>Product photo (PNG/JPEG/WebP, max 2 MB)<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>{void upload(e.target.files?.[0]);e.target.value='';}}/></label>
    <div>{product.image&&<><img className="shop-admin-preview" src={product.image} alt="Product preview"/><button type="button" onClick={()=>change({image:''})}>Remove photo</button></>}</div>
    </div><label className="shop-check"><input type="checkbox" checked={product.active} onChange={e=>change({active:e.target.checked})}/> Visible in shop (uncheck to archive)</label><button className="shop-primary" disabled={busy}>Save product</button></form></div>
    <div className="shop-panel"><h3>Product inventory</h3><label>Search by SKU or product<input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Search inventory"/></label><p>{visible.length} listed · {data.products.filter(p=>p.active&&p.stock<=5).length} low stock (5 or fewer)</p><div className="shop-admin-list">{visible.map(p=><article key={p.sku}><div className="shop-admin-row"><div><strong>{p.name}</strong><p>{p.sku} · {p.category}</p><p>{shopMoney(p.price)} · {p.stock} in stock · {p.active?'Visible':'Archived'}</p></div><button onClick={()=>{setProduct(p);setMessage('');setError('');requestAnimationFrame(()=>document.getElementById('shop-product-editor')?.scrollIntoView({block:'start',behavior:'smooth'}));}}>Edit</button></div></article>)}</div></div>
    </>:tab==='orders'?<>
    <div className="shop-panel"><h3>Recent shop orders</h3><p>{data.orders.filter(o=>o.status==='requested').length} pending confirmation · Showing up to 100 latest orders. Review unpaid reservations and refunds before dispatch.</p><label className="shop-check"><input type="checkbox" checked={showCancelled} onChange={e=>setShowCancelled(e.target.checked)}/> Show cancelled orders</label><div className="shop-admin-list">{listedOrders.filter(o=>showCancelled||o.status!=='cancelled'||['refund_required','refund_pending','partially_refunded'].includes(o.paymentState)).map(o=><article key={o.id}><div className="shop-admin-row"><div><strong>{o.id}</strong><p>{o.name} · {shopMoney(o.total)} · {o.status==='shipped'?'Dispatched':o.status==='confirmed'||o.status==='packed'?'Ready to dispatch':o.status}</p><p>{o.items.map(i=>i.sku+' × '+i.quantity).join(', ')} · {o.paymentState||'unverified'}{o.testMode?' · TEST':''}</p></div><button type="button" aria-expanded={order?.id===o.id} aria-controls={order?.id===o.id?'shop-order-details':undefined} disabled={busy} onClick={()=>{setOrder(order?.id===o.id?null:{...o});setRestock(false);setProviderRef('');}}>{order?.id===o.id?'Close details':'Manage'}</button></div></article>)}</div></div>
    {order&&existingOrder&&<form id="shop-order-details" className="shop-panel" onSubmit={saveOrder}><div className="shop-admin-row"><h3>Manage {order.id}</h3><button type="button" disabled={busy} onClick={()=>{setOrder(null);setRestock(false);}}>Close details</button></div>{order.id===demoOrder?.id&&<p className="shop-notice">Local demo. You can try fulfilment steps without changing live orders or stock.</p>}<p>{order.name} · {order.phone}</p><p>{order.address}, {order.city}, {order.state} – {order.pincode}</p><p>{order.items.map(i=>i.name+' × '+i.quantity+' ('+shopMoney(i.price)+')').join(', ')}</p><p>Shipping {shopMoney(order.shippingFee)} · Total {shopMoney(order.total)}</p>{order.id!==demoOrder?.id&&<><p><strong>Verified payment status: {order.paymentState}{order.testMode?' · TEST':''}</strong></p>{order.paymentId&&<p>Razorpay payment reference: {order.paymentId}</p>}<p>Verified refund: {shopMoney(order.refundedPaise||0)}</p>
    <label>Recover Razorpay order reference (only if checkout creation was interrupted)<input placeholder="order_…" value={providerRef} onChange={e=>setProviderRef(e.target.value)} /></label><button type="button" onClick={()=>void checkPayment()} disabled={busy}>Check Razorpay payment / refund status</button>
    {order.paymentState==='refund_required'&&<p className="shop-notice">Refund required. Issue the eligible refund in Razorpay Dashboard, then check payment/refund status here. No refund is initiated by this form.</p>}</>}<div className="shop-admin-grid">
    <label>Update order status<select value={order.status} onChange={e=>{setOrder({...order,status:e.target.value as ShopStatus});setRestock(false);}}>
      <option value={existingOrder.status}>Keep current status</option>
      {nextShopStatuses(existingOrder.status).filter(v=>order.id===demoOrder?.id||!['confirmed','shipped','delivered'].includes(v)||existingOrder.paymentState==='paid'&&!existingOrder.testMode).map(v=><option key={v} value={v}>{v==='shipped'?'Dispatched':v.charAt(0).toUpperCase()+v.slice(1)}</option>)}
    </select></label>
    <label>Courier<input value={order.carrier} maxLength={100} onChange={e=>setOrder({...order,carrier:e.target.value})}/></label>
    <label>Tracking number<input value={order.tracking} maxLength={150} onChange={e=>setOrder({...order,tracking:e.target.value})}/></label>
    <label>Payment details (shown to customer)<textarea value={order.paymentNote} maxLength={500} rows={3} onChange={e=>setOrder({...order,paymentNote:e.target.value})}/></label>
    <label>Refund details (shown to customer; record only, no refund)<textarea value={order.refundNote} maxLength={500} rows={3} onChange={e=>setOrder({...order,refundNote:e.target.value})}/></label>
    </div>{order.status==='confirmed'&&existingOrder.status==='requested'&&<p className="shop-notice">Stock is reserved before payment. Confirm only once verified.</p>}{order.status==='cancelled'&&['confirmed','packed'].includes(existingOrder.status)&&<p className="shop-notice">Cancelling releases reserved stock; paid cancellations require a verified refund.</p>}{order.status==='returned'&&existingOrder.status!=='returned'&&<label className="shop-check"><input type="checkbox" checked={restock} onChange={e=>setRestock(e.target.checked)}/> Returned items physically received and fit to restock (all items)</label>}<button className="shop-primary" disabled={busy}>Save order update</button></form>}</>:<form className="shop-panel" onSubmit={saveSettings}><h3>Shipping and policies</h3><p>Enter your approved policies in both languages. The storefront stays closed until you choose to open it. Shop orders do not use recharge refund rules.</p>
    <label>Flat shipping fee (₹)<input type="number" min="0" step="0.01" value={settings.shippingFee/100} onChange={e=>setSettings({...settings,shippingFee:Math.round(Number(e.target.value)*100)})}/></label>
    <label>Delivery coverage<select value={settings.deliveryCoverage} onChange={e=>setSettings({...settings,deliveryCoverage:e.target.value==='custom'?'custom':'tamil_nadu'})}>
      <option value="tamil_nadu">All Tamil Nadu</option>
      <option value="custom">Custom PIN codes</option>
    </select></label>
    {settings.deliveryCoverage==='custom'&&<label>Serviceable delivery PIN codes or approved 3–6 digit prefixes<textarea rows={3} value={pinEntry} onChange={e=>setPinEntry(e.target.value)}/></label>}
    <div className="shop-admin-grid">{([['deliveryDaysMin','Estimated delivery, earliest (days)'],['deliveryDaysMax','Estimated delivery, latest (days)'],['returnWindowDays','Return request window (days; zero if none under your policy)'],['refundDaysMax','Refund processing target after approval (days)']] as const).map(([key,label])=><label key={key}>{label}<input type="number" min="0" max="90" step="1" value={settings[key]??''} onChange={e=>setSettings({...settings,[key]:e.target.value===''?null:Number(e.target.value)})}/></label>)}</div>
    {(['shipping','returns','refunds'] as const).map(k=><fieldset key={k}><legend>{k==='shipping'?'Shipping policy':k==='returns'?'Return policy':'Refund policy'}</legend><div className="shop-admin-grid"><label>English<textarea maxLength={12000} rows={7} value={settings[k].en} onChange={e=>setSettings({...settings,[k]:{...settings[k],en:e.target.value}})}/></label><label>Tamil<textarea maxLength={12000} rows={7} value={settings[k].ta} onChange={e=>setSettings({...settings,[k]:{...settings[k],ta:e.target.value}})}/></label></div></fieldset>)}
    <label className="shop-check"><input type="checkbox" checked={settings.open} onChange={e=>setSettings({...settings,open:e.target.checked})}/> Open shop for prepaid orders (publishes the policies above)</label><button className="shop-primary" disabled={busy}>Save shop settings</button></form>}
  </section>;
}
