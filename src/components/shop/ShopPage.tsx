import React, {useEffect,useState,useRef} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {ShoppingBag,ShoppingCart,Search,Package,ChevronRight,Truck,ShieldCheck,ArrowLeft,Minus,Plus} from '../../lib/icons';
import type {Language,UserProfile} from '../../types';
import {getAuthHeaders} from '../../lib/apiAuth';
import {loadCheckout} from '../RazorpayCheckout';
import {categories,shopMoney,shopOrderSchema,type ShopOrder,type ShopProduct,type ShopSettings} from '../../lib/shop';
import './shop.css';

const categoryTa=['ரிமோட்டுகள்','கேபிள்கள் & கனெக்டர்கள்','LNB','செட் டாப் பாக்ஸ்','டிஷ் பாகங்கள்','பிற பொருட்கள்'];
const statusTa: Record<string,string>={requested:'கோரிக்கை அனுப்பப்பட்டது',confirmed:'உறுதி செய்யப்பட்டது',shipped:'அனுப்பப்பட்டது',delivered:'வழங்கப்பட்டது',cancelled:'ரத்து செய்யப்பட்டது',returned:'திரும்பப் பெறப்பட்டது'};
type Cart=Record<string,number>;
const cartKey='dth-shop-cart-v1';
function initialCart():Cart {try {const raw=JSON.parse(localStorage.getItem(cartKey)||'{}');return Object.fromEntries(Object.entries(raw).filter(([sku,q])=>/^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(sku)&&Number.isInteger(q)&&Number(q)>0&&Number(q)<=20)) as Cart;}catch{return {};}}
export async function shopCall<T>(path:string,method='GET',body?:unknown):Promise<T>{
  const headers=await getAuthHeaders({'Content-Type':'application/json'});
  const r=await fetch(path,{method,headers,cache:'no-store',signal:AbortSignal.timeout(30000),...(body===undefined?{}:{body:JSON.stringify(body)})});
  const p=await r.json(); if(!r.ok)throw new Error(p.error||'Unable to load. Please try again.'); return p;
}
export function ShopPage({currentLang,user,onOpenAuth}:{currentLang:Language;user:UserProfile|null;onOpenAuth:()=>void}) {
  const ta=currentLang==='ta', t=(en:string,tamil:string)=>ta?tamil:en, location=useLocation(), navigate=useNavigate();
  const [catalog,setCatalog]=useState<{products:ShopProduct[];settings:ShopSettings;paymentAvailable:boolean;testMode:boolean}|null>(null);
  const [cart,setCart]=useState<Cart>(initialCart),[search,setSearch]=useState(''),[category,setCategory]=useState('all'),[selected,setSelected]=useState('');
  const [error,setError]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
  const [orders,setOrders]=useState<ShopOrder[]>([]),[orderShown,setOrderShown]=useState('');
  const [address,setAddress]=useState({name:'',phone:'',address:'',city:'',state:'Tamil Nadu',pincode:''});
  const currentUid=useRef(user?.uid);currentUid.current=user?.uid;
  const [accept,setAccept]=useState(false);const requestId=useRef('');const locked=useRef(false);const [paymentMessage,setPaymentMessage]=useState('');const submittedBody=useRef('');
  const resetError=()=>setError('');
  async function load(){setLoading(true);resetError();try{setCatalog(await shopCall('/api/shop/catalog'));setAccept(false);}catch(e){setError((e as Error).message);}finally{setLoading(false);}}
  useEffect(()=>{void load()},[]);
  const isOrders=location.pathname==='/shop/orders',isCart=location.pathname==='/shop/cart',isPolicy=location.pathname.startsWith('/shop/policies');
  async function loadOrders(){if(!user)return;const uid=user.uid;try{const result=await shopCall<{orders:ShopOrder[]}>('/api/shop/orders');if(currentUid.current===uid)setOrders(result.orders);}catch(e){if(currentUid.current===uid)setError((e as Error).message);}}
  useEffect(()=>{if(isOrders&&user){setOrders([]);resetError();void loadOrders();}else setOrders([])},[isOrders,user?.uid]);
  useEffect(()=>{setOrderShown('');setPaymentMessage('');setAddress({name:'',phone:'',address:'',city:'',state:'Tamil Nadu',pincode:''});setAccept(false);},[user?.uid]);
  const paymentLabel=(state:ShopOrder['paymentState'])=>({pending:t('Payment pending','கட்டணம் நிலுவையில்'),paid:t('Payment confirmed','கட்டணம் உறுதி செய்யப்பட்டது'),refund_required:t('Refund required','பணத்திருப்பல் தேவை'),refund_pending:t('Refund processing','பணத்திருப்பல் செயல்பாட்டில்'),partially_refunded:t('Partially refunded','பகுதி பணத்திருப்பல்'),refunded:t('Refunded','பணம் திருப்பப்பட்டது')})[state]||t('Payment unverified','கட்டணம் சரிபார்க்கப்படவில்லை');
  async function checkPayment(id:string){
    if(locked.current)return;locked.current=true;setBusy(true);resetError();
    try{const result=await shopCall<{order:ShopOrder;authorized?:boolean}>('/api/shop/orders/'+id+'/check-payment','POST',{});setPaymentMessage(paymentLabel(result.order.paymentState)+(result.authorized?' · '+t('Do not pay again.','மீண்டும் பணம் செலுத்த வேண்டாம்.'):''));await loadOrders();}
    catch(e){setError((e as Error).message+' '+t('Check payment status before retrying.','மீண்டும் முயற்சிக்கும் முன் கட்டண நிலையைச் சரிபார்க்கவும்.'));}
    finally{locked.current=false;setBusy(false);}
  }
  async function payOrder(id:string){
    if(locked.current)return;locked.current=true;setBusy(true);resetError();setPaymentMessage('');
    const release=()=>{locked.current=false;setBusy(false);};
    try{
      await loadCheckout();
      const result=await shopCall<{order:ShopOrder;checkout:{orderId:string;keyId:string;amount:number;currency:string;testMode:boolean}|null;pending?:boolean}>('/api/shop/orders/'+id+'/checkout','POST',{});
      if(!result.checkout){setPaymentMessage(result.pending?t('Payment confirmation is pending. Do not create another order; check payment status.','கட்டணம் சரிபார்க்கப்படுகிறது. மற்றொரு ஆர்டர் செய்ய வேண்டாம்.'):paymentLabel(result.order.paymentState));await loadOrders();release();return;}
      const c=result.checkout;let callbackStarted=false;
      const checkout=new window.Razorpay!({key:c.keyId,order_id:c.orderId,amount:c.amount,currency:c.currency,name:'DTH Tamizhan Shop',description:result.order.id,theme:{color:'#64182F'},prefill:{name:result.order.name,contact:result.order.phone,email:user?.email||''},handler:async(payment:{razorpay_order_id:string;razorpay_payment_id:string;razorpay_signature:string})=>{
        if(callbackStarted)return;callbackStarted=true;
        try{const verification=await shopCall<{order:ShopOrder}>('/api/shop/orders/'+id+'/verify','POST',payment);
          setPaymentMessage(verification.order.paymentState==='paid'?t('Payment confirmed. We will prepare your order.','கட்டணம் உறுதி செய்யப்பட்டது. உங்கள் ஆர்டர் தயார் செய்யப்படும்.'):t('Payment status is pending. Do not pay again; check status.','கட்டணம் சரிபார்க்கப்படுகிறது. மீண்டும் செலுத்த வேண்டாம்.'));
        }catch(e){setError(t('Payment verification pending. Do not pay again; check payment status.','கட்டணம் சரிபார்க்கப்படுகிறது. மீண்டும் செலுத்த வேண்டாம்.'));}
        finally{await loadOrders();release();}
      },modal:{backdropclose:false,ondismiss:()=>{if(!callbackStarted){setPaymentMessage(t('Checkout closed. Check payment status before retrying.','கட்டணப் பக்கம் மூடப்பட்டது. மீண்டும் முயற்சிக்கும் முன் கட்டண நிலையைச் சரிபார்க்கவும்.'));release();void loadOrders();}}}});
      checkout.on('payment.failed',()=>{setPaymentMessage(t('Payment was not confirmed. Check status before retrying.','கட்டணம் உறுதி செய்யப்படவில்லை. கட்டண நிலையைச் சரிபார்க்கவும்.'));});checkout.open();
    }catch(e){setError((e as Error).message+' '+t('Your order is saved. Check payment status before retrying.','உங்கள் ஆர்டர் சேமிக்கப்பட்டுள்ளது. கட்டண நிலையைச் சரிபார்க்கவும்.'));release();}
  }
  useEffect(()=>{try{localStorage.setItem(cartKey,JSON.stringify(cart))}catch{}},[cart]);
  const all=catalog?.products||[], s=catalog?.settings;
  const name=(p:ShopProduct)=>ta&&p.nameTa?p.nameTa:p.name;
  const rows=Object.entries(cart).map(([sku,quantity])=>({sku,quantity,p:all.find(p=>p.sku===sku)}));
  const count=Object.values(cart).reduce((a,b)=>a+b,0);
  const subtotal=rows.reduce((sum,r)=>sum+(r.p?.price||0)*r.quantity,0);
  const invalid=rows.some(r=>!r.p||r.quantity>r.p.stock);
  const filtered=all.filter(p=>(category==='all'||p.category===category)&&[p.name,p.nameTa,p.sku,p.compatibility,p.compatibilityTa].join(' ').toLowerCase().includes(search.toLowerCase().trim()));
  function qty(sku:string,n:number){setError('');setCart(prev=>{const next={...prev};if(n<=0)delete next[sku];else next[sku]=Math.min(n,20);return next;});setAccept(false);}
  async function submit(e:React.FormEvent){e.preventDefault();if(!user){onOpenAuth();return;}if(!s||invalid||!rows.length||busy||locked.current||!catalog?.paymentAvailable)return;
    locked.current=true;setBusy(true);resetError();try{
      const payload={items:rows.map(r=>({sku:r.sku,quantity:r.quantity,price:r.p!.price})),...address,policyRevision:s.revision,shippingFee:s.shippingFee,acceptPolicies:accept};
      const serialized=JSON.stringify(payload);
      if(serialized!==submittedBody.current){requestId.current=crypto.randomUUID();submittedBody.current=serialized;}
      const input=shopOrderSchema.parse({...payload,requestId:requestId.current});
      const result=await shopCall<{id:string;resume?:boolean}>('/api/shop/orders','POST',input);
      setOrderShown(result.id);if(!result.resume)setCart({});setAccept(false);requestId.current='';submittedBody.current='';navigate('/shop/orders');
      locked.current=false;setBusy(false);
      if(result.resume){setPaymentMessage(t('An unpaid order already exists. Review its details and continue payment for that order.','ஏற்கனவே செலுத்தப்படாத ஆர்டர் உள்ளது. அந்த ஆர்டரின் விவரங்களைப் பார்த்து கட்டணம் செலுத்துங்கள்.'));}
      else setTimeout(()=>void payOrder(result.id),0);return;
    }catch(e){setError((e as Error).message)}finally{locked.current=false;setBusy(false);}
  }
  const policyLinks=<div className="shop-policy-links">{([['shipping','Shipping policy','டெலிவரி கொள்கை'],['returns','Return policy','திருப்பிக் கொடுக்கும் கொள்கை'],['refunds','Refund policy','பணத்திருப்பல் கொள்கை']] as const).map(([id,en,tm])=><Link key={id} to={'/shop/policies/'+id}>{t(en,tm)}</Link>)}</div>;
  return <section className="shop-screen">
    <nav className="shop-nav" aria-label={t('Shop navigation','கடை வழிசெலுத்தல்')}><Link to="/shop" className="shop-brand"><ShoppingBag size={23}/>{t('DTH Shop','DTH கடை')}</Link><div><Link to="/shop/orders">{t('My orders','என் ஆர்டர்கள்')}</Link><Link className="shop-cart-link" to="/shop/cart"><ShoppingCart size={20}/>{t('Cart','கூடை')} <span>{count}</span></Link></div></nav>
    {paymentMessage&&<div role="status" className="shop-notice">{paymentMessage}</div>}
    {error&&<div role="alert" className="shop-alert">{error} <button onClick={()=>void load()}>{t('Reload shop','மீண்டும் ஏற்றவும்')}</button></div>}
    {isOrders?<><h1>{t('My shop orders','என் கடை ஆர்டர்கள்')}</h1>{orderShown&&<div role="status" className="shop-notice">{t('Order saved. Complete or check your Razorpay payment below.','ஆர்டர் சேமிக்கப்பட்டது. கட்டணம் செலுத்துங்கள் அல்லது கட்டண நிலையைச் சரிபார்க்கவும்.')}<br/><strong>{orderShown}</strong></div>}{!user?<button className="shop-primary" onClick={onOpenAuth}>{t('Sign in to see orders','ஆர்டர்களைப் பார்க்க உள்நுழையவும்')}</button>:orders.length?<div className="shop-order-list">{orders.map(o=><article key={o.id} className="shop-panel"><strong>{o.id}</strong><span className="shop-status">{ta?statusTa[o.status]:o.status}</span><p>{o.items.map(i=>i.name+' × '+i.quantity).join(', ')}</p><p>{shopMoney(o.total)} · {new Date(o.createdAt).toLocaleDateString('en-IN')}</p><p><strong>{paymentLabel(o.paymentState)}</strong>{o.testMode?' · '+t('TEST – no real payment','சோதனை கட்டணம்'):''}</p>{o.paymentId&&<p>{t('Payment reference','கட்டண எண்')}: {o.paymentId}</p>}{o.refundedPaise>0&&<p>{t('Verified refund','உறுதி செய்யப்பட்ட பணத்திருப்பல்')}: {shopMoney(o.refundedPaise)}</p>}<div className="shop-order-actions">{o.paymentState==='pending'&&o.status==='requested'&&<button className="shop-primary" disabled={busy} onClick={()=>void payOrder(o.id)}>{t('Pay','செலுத்தவும்')} {shopMoney(o.total)}</button>}<button className="shop-text-button" disabled={busy} onClick={()=>void checkPayment(o.id)}>{t('Check payment / refund status','கட்டணம் / பணத்திருப்பல் நிலை')}</button></div>{o.tracking&&<p>{o.carrier} · {o.tracking}</p>}{o.paymentNote&&<p>{o.paymentNote}</p>}{o.refundNote&&<p>{o.refundNote}</p>}</article>)}</div>:<p>{t('No shop orders yet.','இன்னும் கடை ஆர்டர்கள் இல்லை.')}</p>}</>:
    loading?<p role="status">{t('Loading shop…','கடை ஏற்றப்படுகிறது…')}</p>:!s?<p>{t('Please try again shortly.','சிறிது நேரம் கழித்து முயற்சிக்கவும்.')}</p>:
    isPolicy?<><Link to="/shop"><ArrowLeft size={18}/>{t('Back to shop','கடைக்குத் திரும்பவும்')}</Link>{(['shipping','returns','refunds'] as const).filter(k=>location.pathname==='/shop/policies'||location.pathname.endsWith('/'+k)).map(k=><article className="shop-panel" key={k}><h1>{({shipping:t('Shipping policy','டெலிவரி கொள்கை'),returns:t('Return policy','திருப்பிக் கொடுக்கும் கொள்கை'),refunds:t('Refund policy','பணத்திருப்பல் கொள்கை')})[k]}</h1><p className="shop-policy-text">{(ta?s[k].ta:s[k].en)||t('Policy not published yet.','கொள்கை இன்னும் வெளியிடப்படவில்லை.')}</p></article>)}{policyLinks}</>:
    !s.open?<div className="shop-hero"><Package size={46}/><h1>{t('Shop coming soon','விரைவில் கடை திறக்கப்படும்')}</h1><p>{t('DTH accessories and equipment, all in one place.','DTH உபகரணங்கள் மற்றும் பாகங்கள் ஒரே இடத்தில்.')}</p><Link to="/">{t('Back to DTH Tamizhan','முகப்புக்குத் திரும்பவும்')} <ChevronRight size={17}/></Link></div>:
    isCart?<><Link className="shop-back" to="/shop"><ArrowLeft size={18}/>{t('Continue shopping','தொடர்ந்து வாங்கவும்')}</Link><h1>{t('Your cart','உங்கள் கூடை')}</h1>
    {!rows.length?<div className="shop-panel"><ShoppingCart size={40}/><p>{t('Your cart is empty.','உங்கள் கூடை காலியாக உள்ளது.')}</p><Link className="shop-primary" to="/shop">{t('Browse products','பொருட்களைப் பாருங்கள்')}</Link></div>:<div className="shop-checkout-grid"><div className="shop-panel">{rows.map(r=><div className="shop-cart-row" key={r.sku}><div className="shop-thumb">{r.p?.image?<img src={r.p.image} alt={name(r.p)}/>:<Package size={28}/>}</div><div><strong>{r.p?name(r.p):r.sku}</strong><p>{r.p?shopMoney(r.p.price):t('Unavailable','கிடைக்கவில்லை')}</p>{(!r.p||r.quantity>r.p.stock)&&<span className="shop-error">{t('Not enough stock','போதிய இருப்பு இல்லை')}</span>}<div className="shop-stepper"><button aria-label={t('Decrease quantity','அளவைக் குறைக்க')} onClick={()=>qty(r.sku,r.quantity-1)}><Minus size={16}/></button><span>{r.quantity}</span><button aria-label={t('Increase quantity','அளவை அதிகரிக்க')} disabled={!r.p||r.quantity>=Math.min(r.p.stock,20)} onClick={()=>qty(r.sku,r.quantity+1)}><Plus size={16}/></button><button className="shop-text-button" onClick={()=>qty(r.sku,0)}>{t('Remove','நீக்கு')}</button></div></div><strong>{r.p?shopMoney(r.p.price*r.quantity):''}</strong></div>)}</div>
    <form className="shop-panel shop-checkout" onSubmit={submit}><h2>{t('Delivery details','டெலிவரி விவரங்கள்')}</h2>{!user?<button type="button" className="shop-primary" onClick={onOpenAuth}>{t('Sign in to order','ஆர்டர் செய்ய உள்நுழையவும்')}</button>:<>
    {([['name','Full name','முழு பெயர்'],['phone','Mobile number','மொபைல் எண்'],['address','Complete address','முழு முகவரி'],['city','City','நகரம்'],['state','State','மாநிலம்'],['pincode','PIN code','அஞ்சல் குறியீடு']] as const).map(([key,en,tm])=><label key={key}>{t(en,tm)}<input value={address[key]} onChange={e=>setAddress({...address,[key]:e.target.value})} required inputMode={key==='phone'||key==='pincode'?'numeric':'text'} maxLength={key==='phone'?10:key==='pincode'?6:key==='address'?500:100}/></label>)}</>}
    <dl><div><dt>{t('Items','பொருட்கள்')}</dt><dd>{shopMoney(subtotal)}</dd></div><div><dt>{t('Shipping','டெலிவரி')}</dt><dd>{shopMoney(s.shippingFee)}</dd></div><div><dt>{t('Total','மொத்தம்')}</dt><dd>{shopMoney(subtotal+s.shippingFee)}</dd></div></dl>
    {policyLinks}<label className="shop-check"><input type="checkbox" checked={accept} onChange={e=>setAccept(e.target.checked)}/>{t('I have reviewed the shipping, return and refund policies.','டெலிவரி, திருப்புதல், பணத்திருப்பல் கொள்கைகளைப் படித்தேன்.')}</label>
    <p className="shop-notice">{catalog?.testMode?t('TEST MODE – no real money will be collected.','சோதனை கட்டணம் – உண்மையான பணம் பெறப்படாது.'):t('Secure prepaid payment through Razorpay. No cash on delivery.','Razorpay வழியாக பாதுகாப்பான முன்பணம். டெலிவரியில் பணம் பெறப்படாது.')}</p><button className="shop-primary" disabled={!user||!accept||invalid||busy||!catalog?.paymentAvailable}>{busy?t('Opening checkout…','கட்டணப் பக்கம் திறக்கப்படுகிறது…'):t('Pay','செலுத்தவும்')+' '+shopMoney(subtotal+s.shippingFee)}</button>{!catalog?.paymentAvailable&&<p role="status">{t('Online payments are temporarily unavailable. Please try again later.','இணையக் கட்டணம் தற்காலிகமாக கிடைக்கவில்லை.')}</p>}</form></div>}</>:
    <><div className="shop-hero"><div><span className="shop-eyebrow">{t('DTH TAMIZHAN SHOP','DTH தமிழன் கடை')}</span><h1>{t('Everything your DTH needs','உங்கள் DTH-க்கு தேவையான அனைத்தும்')}</h1><p>{t('Find the right remote, cable or equipment for your connection.','உங்கள் இணைப்புக்கான சரியான ரிமோட், கேபிள் அல்லது உபகரணத்தைத் தேர்வு செய்யுங்கள்.')}</p><Link to="/help">{t('Need help choosing?','தேர்வு செய்ய உதவி வேண்டுமா?')} <ChevronRight size={16}/></Link></div><ShoppingBag className="shop-hero-icon" size={80} weight="duotone"/></div>
    <div className="shop-tools"><label className="shop-search"><Search size={20}/><input aria-label={t('Search products','பொருட்களைத் தேடுங்கள்')} placeholder={t('Search remotes, cables, SKU…','ரிமோட், கேபிள்…')} value={search} onChange={e=>setSearch(e.target.value)}/></label><div className="shop-chips" aria-label={t('Product categories','பொருள் வகைகள்')}><button aria-pressed={category==='all'} onClick={()=>setCategory('all')}>{t('All products','அனைத்தும்')}</button>{categories.map((c,i)=><button key={c} aria-pressed={category===c} onClick={()=>setCategory(c)}>{ta?categoryTa[i]:c}</button>)}</div></div>
    <div className="shop-section-title"><h2>{t('Shop products','கடைப் பொருட்கள்')}</h2><span>{filtered.length} {t('items','பொருட்கள்')}</span></div>
    {!filtered.length?<div className="shop-panel shop-empty"><Package size={48}/><h3>{t('No products to show','பொருட்கள் இல்லை')}</h3><p>{t('Try a different search or check back later.','வேறு தேடலை முயற்சி செய்யுங்கள் அல்லது பின்னர் பார்க்கவும்.')}</p></div>:<div className="shop-products">{filtered.map(p=><article className="shop-card" key={p.sku}><button type="button" className="shop-image" aria-label={name(p)} onClick={()=>setSelected(selected===p.sku?'':p.sku)}>{p.image?<img src={p.image} alt={name(p)} loading="lazy"/>:<Package size={48}/>}</button><div className="shop-card-body"><span className="shop-category">{ta?categoryTa[categories.indexOf(p.category)]:p.category}</span><h3>{name(p)}</h3><p className="shop-compat">{ta?p.compatibilityTa||p.compatibility:p.compatibility}</p><div className="shop-price">{shopMoney(p.price)}<span className={p.stock?'shop-stock':'shop-error'}>{p.stock?t('In stock','இருப்பில் உள்ளது'):t('Out of stock','இருப்பு இல்லை')}</span></div><button className="shop-text-button" onClick={()=>setSelected(selected===p.sku?'':p.sku)} aria-expanded={selected===p.sku}>{t('Product details','பொருள் விவரங்கள்')} <ChevronRight size={14}/></button>{selected===p.sku&&<p className="shop-description">{ta?p.descriptionTa||p.description:p.description}<br/>SKU: {p.sku}</p>}<button className="shop-primary" disabled={!p.stock||(cart[p.sku]||0)>=Math.min(p.stock,20)} onClick={()=>qty(p.sku,(cart[p.sku]||0)+1)}>{cart[p.sku]?t('In cart','கூடையில்')+' · '+cart[p.sku]:t('Add to cart','கூடையில் சேர்')} <Plus size={17}/></button></div></article>)}</div>}
    {count>0&&<Link className="shop-cart-dock" to="/shop/cart"><ShoppingCart size={22}/><span>{count} {t('items in cart','பொருட்கள் கூடையில்')}</span><strong>{t('View cart','கூடையைப் பாருங்கள்')} →</strong></Link>}
    <div className="shop-assurance"><span><Truck size={24}/>{t('Delivery details before ordering','ஆர்டருக்கு முன் டெலிவரி விவரங்கள்')}</span><span><ShieldCheck size={24}/>{t('Confirm compatibility before ordering','பொருந்துமா என்பதை உறுதி செய்யுங்கள்')}</span></div>{policyLinks}</>}
  </section>;
}
