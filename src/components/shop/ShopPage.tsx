import React, {useEffect,useState,useRef} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {ShoppingBag,ShoppingCart,Search,Package,ChevronRight,Truck,ShieldCheck,ArrowLeft,Minus,Plus} from '../../lib/icons';
import type {Language,UserProfile} from '../../types';
import {getAuthHeaders} from '../../lib/apiAuth';
import {loadCheckout} from '../RazorpayCheckout';
import {categories,savedShopAddressSchema,shopMoney,shopOrderSchema,type SavedShopAddress,type ShopOrder,type ShopProduct,type ShopSettings} from '../../lib/shop';
import './shop.css';

const categoryTa=['ரிமோட்டுகள்','கேபிள்கள் & கனெக்டர்கள்','LNB','செட் டாப் பாக்ஸ்','டிஷ் பாகங்கள்','பிற பொருட்கள்'];
const statusTa: Record<string,string>={requested:'கோரிக்கை அனுப்பப்பட்டது',confirmed:'உறுதி செய்யப்பட்டது',packed:'பொதி செய்யப்பட்டது',shipped:'அனுப்பப்பட்டது',delivered:'வழங்கப்பட்டது',cancelled:'ரத்து செய்யப்பட்டது',returned:'திரும்பப் பெறப்பட்டது'};
type Cart=Record<string,number>;
const cartKey='dth-shop-cart-v1';
function initialCart():Cart {try {const raw=JSON.parse(localStorage.getItem(cartKey)||'{}');return Object.fromEntries(Object.entries(raw).filter(([sku,q])=>/^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(sku)&&Number.isInteger(q)&&Number(q)>0&&Number(q)<=20)) as Cart;}catch{return {};}}
export async function shopCall<T>(path:string,method='GET',body?:unknown):Promise<T>{
  const headers=await getAuthHeaders({'Content-Type':'application/json'});
  const r=await fetch(path,{method,headers,cache:'no-store',...(body===undefined?{}:{body:JSON.stringify(body)})});
  const p=await r.json(); if(!r.ok)throw new Error(p.error||'Unable to load. Please try again.'); return p;
}
export function ShopPage({currentLang,user,onOpenAuth}:{currentLang:Language;user:UserProfile|null;onOpenAuth:()=>void}) {
  const ta=currentLang==='ta', t=(en:string,tamil:string)=>ta?tamil:en, location=useLocation(), navigate=useNavigate();
  const [catalog,setCatalog]=useState<{products:ShopProduct[];settings:ShopSettings}|null>(null);
  const [cart,setCart]=useState<Cart>(initialCart),[search,setSearch]=useState(''),[category,setCategory]=useState('all'),[selected,setSelected]=useState('');
  const [error,setError]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
  const [orders,setOrders]=useState<ShopOrder[]>([]),[orderShown,setOrderShown]=useState('');
  const emptyAddress={name:'',phone:'',address:'',city:'',state:'Tamil Nadu',pincode:''};
  const [address,setAddress]=useState(emptyAddress);
  const [addressBook,setAddressBook]=useState<{uid:string;addresses:SavedShopAddress[]}|null>(null);
  const [selectedAddress,setSelectedAddress]=useState('');
  const [addressLabel,setAddressLabel]=useState('');
  const [addressBusy,setAddressBusy]=useState(false);
  const [addressMessage,setAddressMessage]=useState('');
  const addressLoadVersion=useRef(0);
  const [accept,setAccept]=useState(false);const requestId=useRef('');const submittedBody=useRef('');
  const paymentLock=useRef(false);
  const [pendingPayment,setPendingPayment]=useState('');
  const paymentStorageKey=user ? 'dth-shop-payment:'+user.uid : '';
  useEffect(()=>{
    try {setPendingPayment(paymentStorageKey ? localStorage.getItem(paymentStorageKey)||'' : '');}
    catch {setPendingPayment('');}
  },[paymentStorageKey]);
  const resetError=()=>setError('');
  async function load(){setLoading(true);resetError();try{setCatalog(await shopCall('/api/shop/catalog'));setAccept(false);}catch(e){setError((e as Error).message);}finally{setLoading(false);}}
  useEffect(()=>{void load()},[location.pathname]);
  const isOrders=location.pathname==='/shop/orders',isCart=location.pathname==='/shop/cart',isPolicy=location.pathname.startsWith('/shop/policies');
  const savedAddresses=addressBook?.uid===user?.uid ? addressBook?.addresses ?? [] : [];
  useEffect(()=>{
    setAddress(emptyAddress);setSelectedAddress('');setAddressLabel('');setAddressMessage('');
  },[user?.uid]);
  useEffect(()=>{
    if(!isCart||!user)return;
    let active=true;
    const uid=user.uid;
    const version=++addressLoadVersion.current;
    shopCall<{addresses:SavedShopAddress[]}>('/api/shop/addresses')
      .then(result=>{if(active&&version===addressLoadVersion.current)setAddressBook({uid,addresses:result.addresses});})
      .catch(()=>{if(active&&version===addressLoadVersion.current)setAddressMessage(t('Saved addresses are unavailable. You can still enter a delivery address.','சேமித்த முகவரிகள் கிடைக்கவில்லை. டெலிவரி முகவரியை உள்ளிடலாம்.'));});
    return ()=>{active=false;};
  },[isCart,user?.uid]);
  function chooseAddress(id:string){
    setSelectedAddress(id);setAddressMessage('');
    const saved=savedAddresses.find(entry=>entry.id===id);
    if(saved){const {id: _id,label,...fields}=saved;setAddress(fields);setAddressLabel(label??'');}
    else {setAddress(emptyAddress);setAddressLabel('');}
  }
  async function updateAddressBook(remove=false){
    if(!user||addressBusy)return;
    const uid=user.uid;
    ++addressLoadVersion.current;
    setAddressBusy(true);setAddressMessage('');
    try{
      if(remove){
        const result=await shopCall<{addresses:SavedShopAddress[]}>('/api/shop/addresses/'+selectedAddress,'DELETE');
        setAddressBook({uid,addresses:result.addresses});setSelectedAddress('');
        setAddressMessage(t('Saved address removed.','சேமித்த முகவரி நீக்கப்பட்டது.'));
      }else{
        const parsed=savedShopAddressSchema.safeParse(addressLabel.trim()?{...address,label:addressLabel}:address);
        if(!parsed.success){
          setAddressMessage(t('Enter a complete delivery address, mobile number and PIN code.','முழு டெலிவரி முகவரி, மொபைல் எண் மற்றும் அஞ்சல் குறியீட்டை உள்ளிடவும்.'));
          return;
        }
        const result=await shopCall<{addresses:SavedShopAddress[];id:string}>('/api/shop/addresses','POST',parsed.data);
        setAddressBook({uid,addresses:result.addresses});setSelectedAddress(result.id);
        setAddressMessage(t('Delivery address saved.','டெலிவரி முகவரி சேமிக்கப்பட்டது.'));
      }
    }catch(e){setAddressMessage((e as Error).message);}
    finally{setAddressBusy(false);}
  }
  useEffect(()=>{if(isOrders&&user){setOrders([]);resetError();shopCall<{orders:ShopOrder[]}>('/api/shop/orders').then(x=>setOrders(x.orders)).catch(e=>setError(e.message));}else setOrders([])},[isOrders,user?.uid]);
  useEffect(()=>{try{localStorage.setItem(cartKey,JSON.stringify(cart))}catch{}},[cart]);
  const all=catalog?.products||[], s=catalog?.settings;
  const name=(p:ShopProduct)=>ta&&p.nameTa?p.nameTa:p.name;
  const rows=Object.entries(cart).map(([sku,quantity])=>({sku,quantity,p:all.find(p=>p.sku===sku)}));
  const count=Object.values(cart).reduce((a,b)=>a+b,0);
  const subtotal=rows.reduce((sum,r)=>sum+(r.p?.price||0)*r.quantity,0);
  const invalid=rows.some(r=>!r.p||r.quantity>r.p.stock);
  const filtered=all.filter(p=>(category==='all'||p.category===category)&&[p.name,p.nameTa,p.sku,p.compatibility,p.compatibilityTa].join(' ').toLowerCase().includes(search.toLowerCase().trim()));
  function qty(sku:string,n:number){setError('');setCart(prev=>{const next={...prev};if(n<=0)delete next[sku];else next[sku]=Math.min(n,20);return next;});setAccept(false);}
  function releasePayment(){paymentLock.current=false;setBusy(false);}
  function rememberPayment(id:string){
    setPendingPayment(id);
    try {if(id)localStorage.setItem(paymentStorageKey,id);else localStorage.removeItem(paymentStorageKey);}catch{}
  }
  async function confirmPayment(id:string, proof?:{razorpay_payment_id:string;razorpay_signature:string}){
    try {
      const result=await shopCall<{id?:string;pending?:boolean}>('/api/shop/orders/verify','POST',{
        id,...(proof ? {paymentId:proof.razorpay_payment_id,signature:proof.razorpay_signature} : {}),
      });
      if(result.id){
        rememberPayment('');setOrderShown(result.id);setCart({});setAccept(false);
        requestId.current='';submittedBody.current='';navigate('/shop/orders');
      }else if(result.pending || proof){
        setError(t('Payment is awaiting confirmation. Check payment status before paying again.','கட்டணம் உறுதிசெய்யப்படவில்லை. மீண்டும் செலுத்தும் முன் கட்டண நிலையைச் சரிபார்க்கவும்.'));
      }else{
        rememberPayment('');
        setError(t('No payment was confirmed. You can try checkout again.','கட்டணம் உறுதிசெய்யப்படவில்லை. மீண்டும் முயற்சிக்கலாம்.'));
      }
    }catch(e){setError((e as Error).message);}
    finally{releasePayment();}
  }
  async function submit(e:React.FormEvent){e.preventDefault();if(!user){onOpenAuth();return;}if(!s||invalid||!rows.length||paymentLock.current||pendingPayment)return;
    paymentLock.current=true;setBusy(true);resetError();try{
      const payload={items:rows.map(r=>({sku:r.sku,quantity:r.quantity,price:r.p!.price})),...address,policyRevision:s.revision,shippingFee:s.shippingFee,acceptPolicies:accept};
      const serialized=JSON.stringify(payload);
      if(serialized!==submittedBody.current){requestId.current=crypto.randomUUID();submittedBody.current=serialized;}
      const input=shopOrderSchema.parse({...payload,requestId:requestId.current});
      await loadCheckout();
      const quote=await shopCall<{id:string;order_id:string;amount:number;currency:string;key_id:string}>('/api/shop/orders/checkout','POST',input);
      let completed=false;
      const checkout=new window.Razorpay!({
        key:quote.key_id,order_id:quote.order_id,amount:quote.amount,currency:quote.currency,name:'DTH Tamizhan Shop',
        prefill:{name:input.name,contact:input.phone,email:user.email||''},
        handler:(proof:{razorpay_payment_id:string;razorpay_signature:string})=>{completed=true;void confirmPayment(quote.id,proof);},
        modal:{backdropclose:false,ondismiss:()=>{if(!completed)void confirmPayment(quote.id);}},
      });
      rememberPayment(quote.id);
      checkout.open();
    }catch(e){setError((e as Error).message);releasePayment();}
  }
  const policyLinks=<div className="shop-policy-links">{([['shipping','Shipping policy','டெலிவரி கொள்கை'],['returns','Return policy','திருப்பிக் கொடுக்கும் கொள்கை'],['refunds','Refund policy','பணத்திருப்பல் கொள்கை']] as const).map(([id,en,tm])=><Link key={id} to={'/shop/policies/'+id}>{t(en,tm)}</Link>)}</div>;
  return <section className="shop-screen">
    <nav className="shop-nav" aria-label={t('Shop navigation','கடை வழிசெலுத்தல்')}><Link to="/shop" className="shop-brand"><ShoppingBag size={23}/>{t('DTH Shop','DTH கடை')}</Link><div><Link to="/shop/orders">{t('My orders','என் ஆர்டர்கள்')}</Link><Link className="shop-cart-link" to="/shop/cart"><ShoppingCart size={20}/>{t('Cart','கூடை')} <span>{count}</span></Link></div></nav>
    {error&&<div role="alert" className="shop-alert">{error} <button onClick={()=>void load()}>{t('Reload shop','மீண்டும் ஏற்றவும்')}</button></div>}
    {pendingPayment&&(isCart||isOrders)&&<button type="button" className="shop-primary" disabled={busy} onClick={()=>{
      if(paymentLock.current)return;
      paymentLock.current=true;setBusy(true);resetError();void confirmPayment(pendingPayment);
    }}>{t('Check payment status','கட்டண நிலையைச் சரிபார்க்கவும்')}</button>}
    {isOrders?<><h1>{t('My shop orders','என் கடை ஆர்டர்கள்')}</h1>{orderShown&&<div role="status" className="shop-notice">{t('Payment received. Your shop order has been created.','கட்டணம் பெறப்பட்டது. உங்கள் ஆர்டர் உருவாக்கப்பட்டது.')}<br/><strong>{orderShown}</strong></div>}{!user?<button className="shop-primary" onClick={onOpenAuth}>{t('Sign in to see orders','ஆர்டர்களைப் பார்க்க உள்நுழையவும்')}</button>:orders.length?<div className="shop-order-list">{orders.map(o=><article key={o.id} className="shop-panel"><strong>{o.id}</strong><span className="shop-status">{ta?statusTa[o.status]:o.status==='shipped'?'Dispatched':o.status}</span><p>{o.items.map(i=>i.name+' × '+i.quantity).join(', ')}</p><p>{shopMoney(o.total)} · {new Date(o.createdAt).toLocaleDateString('en-IN')}</p>{o.tracking&&<p>{o.carrier} · {o.tracking}</p>}{o.paymentNote&&<p>{o.paymentNote}</p>}{o.refundNote&&<p>{o.refundNote}</p>}</article>)}</div>:<p>{t('No shop orders yet.','இன்னும் கடை ஆர்டர்கள் இல்லை.')}</p>}</>:
    loading?<p role="status">{t('Loading shop…','கடை ஏற்றப்படுகிறது…')}</p>:!s?<p>{t('Please try again shortly.','சிறிது நேரம் கழித்து முயற்சிக்கவும்.')}</p>:
    isPolicy?<><Link to="/shop"><ArrowLeft size={18}/>{t('Back to shop','கடைக்குத் திரும்பவும்')}</Link>{(['shipping','returns','refunds'] as const).filter(k=>location.pathname==='/shop/policies'||location.pathname.endsWith('/'+k)).map(k=><article className="shop-panel" key={k}><h1>{({shipping:t('Shipping policy','டெலிவரி கொள்கை'),returns:t('Return policy','திருப்பிக் கொடுக்கும் கொள்கை'),refunds:t('Refund policy','பணத்திருப்பல் கொள்கை')})[k]}</h1><p className="shop-policy-text">{(ta?s[k].ta:s[k].en)||t('Policy not published yet.','கொள்கை இன்னும் வெளியிடப்படவில்லை.')}</p></article>)}{policyLinks}</>:
    !s.open?<div className="shop-hero"><Package size={46}/><h1>{t('Shop coming soon','விரைவில் கடை திறக்கப்படும்')}</h1><p>{t('DTH accessories and equipment, all in one place.','DTH உபகரணங்கள் மற்றும் பாகங்கள் ஒரே இடத்தில்.')}</p><Link to="/">{t('Back to DTH Tamizhan','முகப்புக்குத் திரும்பவும்')} <ChevronRight size={17}/></Link></div>:
    isCart?<><Link className="shop-back" to="/shop"><ArrowLeft size={18}/>{t('Continue shopping','தொடர்ந்து வாங்கவும்')}</Link><h1>{t('Your cart','உங்கள் கூடை')}</h1>
    {!rows.length?<div className="shop-panel"><ShoppingCart size={40}/><p>{t('Your cart is empty.','உங்கள் கூடை காலியாக உள்ளது.')}</p><Link className="shop-primary" to="/shop">{t('Browse products','பொருட்களைப் பாருங்கள்')}</Link></div>:<div className="shop-checkout-grid"><div className="shop-panel">{rows.map(r=><div className="shop-cart-row" key={r.sku}><div className="shop-thumb">{r.p?.image?<img src={r.p.image} alt={name(r.p)}/>:<Package size={28}/>}</div><div><strong>{r.p?name(r.p):r.sku}</strong><p>{r.p?shopMoney(r.p.price):t('Unavailable','கிடைக்கவில்லை')}</p>{(!r.p||r.quantity>r.p.stock)&&<span className="shop-error">{r.p&&r.p.stock===0?t('Out of stock','இருப்பு இல்லை'):t('Not enough stock','போதிய இருப்பு இல்லை')}</span>}<div className="shop-stepper"><button aria-label={t('Decrease quantity','அளவைக் குறைக்க')} onClick={()=>qty(r.sku,r.quantity-1)}><Minus size={16}/></button><span>{r.quantity}</span><button aria-label={t('Increase quantity','அளவை அதிகரிக்க')} disabled={!r.p||r.quantity>=Math.min(r.p.stock,20)} onClick={()=>qty(r.sku,r.quantity+1)}><Plus size={16}/></button><button className="shop-text-button" onClick={()=>qty(r.sku,0)}>{t('Remove','நீக்கு')}</button></div></div><strong>{r.p?shopMoney(r.p.price*r.quantity):''}</strong></div>)}</div>
    <form className="shop-panel shop-checkout" onSubmit={submit}><h2>{t('Delivery details','டெலிவரி விவரங்கள்')}</h2>{user&&<>
    {savedAddresses.length>0&&<label>{t('Saved delivery addresses','சேமித்த டெலிவரி முகவரிகள்')}
      <select value={selectedAddress} onChange={e=>chooseAddress(e.target.value)} disabled={addressBusy||busy}>
        <option value="">{t('Enter a new address','புதிய முகவரியை உள்ளிடவும்')}</option>
        {savedAddresses.map(saved=><option key={saved.id} value={saved.id}>{saved.label||saved.name} · {saved.address} · {saved.city} {saved.pincode}</option>)}
      </select>
    </label>}
    {([['name','Full name','முழு பெயர்'],['phone','Mobile number','மொபைல் எண்'],['address','Complete address','முழு முகவரி'],['city','City','நகரம்'],['state','State','மாநிலம்'],['pincode','PIN code','அஞ்சல் குறியீடு']] as const).map(([key,en,tm])=><label key={key}>{t(en,tm)}<input value={address[key]} onChange={e=>{setAddress({...address,[key]:e.target.value});setSelectedAddress('');setAddressMessage('');}} required inputMode={key==='phone'||key==='pincode'?'numeric':'text'} maxLength={key==='phone'?10:key==='pincode'?6:key==='address'?500:100}/></label>)}
    {!selectedAddress&&<label>{t('Address label (optional)','முகவரிப் பெயர் (விருப்பம்)')}<input maxLength={40} value={addressLabel} onChange={e=>setAddressLabel(e.target.value)} placeholder={t('Home Address or Workplace','வீடு அல்லது பணியிடம்')}/></label>}
    <div className="shop-address-actions">
      <button type="button" onClick={()=>void updateAddressBook()} disabled={addressBusy||busy||!!selectedAddress}>{t('Save address','முகவரியைச் சேமி')}</button>
      {selectedAddress&&<button type="button" onClick={()=>void updateAddressBook(true)} disabled={addressBusy||busy}>{t('Remove saved address','சேமித்த முகவரியை நீக்கு')}</button>}
    </div>
    {addressMessage&&<p role="status">{addressMessage}</p>}
</>}
    <dl><div><dt>{t('Items','பொருட்கள்')}</dt><dd>{shopMoney(subtotal)}</dd></div><div><dt>{t('Shipping','டெலிவரி')}</dt><dd>{shopMoney(s.shippingFee)}</dd></div><div><dt>{t('Total','மொத்தம்')}</dt><dd>{shopMoney(subtotal+s.shippingFee)}</dd></div></dl>
    <div className="shop-check"><input id="shop-policy-consent" type="checkbox" checked={accept} onChange={e=>setAccept(e.target.checked)} aria-labelledby="shop-policy-consent-text"/><span id="shop-policy-consent-text"><label htmlFor="shop-policy-consent">{t('I have reviewed the ','நான் ')}</label><Link to="/shop/policies/shipping">{t('shipping','டெலிவரி')}</Link>{', '}<Link to="/shop/policies/returns">{t('return','திருப்பி கொடுக்கும்')}</Link>{t(' and ',' மற்றும் ')}<Link to="/shop/policies/refunds">{t('refund','பணத்தைத் திருப்பும்')}</Link><label htmlFor="shop-policy-consent">{t(' policies.',' கொள்கைகளைப் படித்தேன்.')}</label></span></div>
    {user?<button className="shop-primary" disabled={!accept||invalid||busy||!!pendingPayment}>{busy?t('Processing…','செயலாக்கப்படுகிறது…'):t('Pay now','பணம் செலுத்துங்கள்')}</button>:<button type="button" className="shop-primary" onClick={onOpenAuth}>{t('Sign in to continue','தொடர உள்ளுழையவும்')}</button>}</form></div>}</>:
    <>
    <div className="shop-catalog-layout">
      <aside className="shop-panel shop-cart-sidebar" aria-label={t('Your cart','உங்கள் கூடை')}>
        <header className="shop-cart-sidebar-header">
          <ShoppingCart size={22} aria-hidden="true"/>
          <h2>{t('Your cart','உங்கள் கூடை')}</h2>
          <span role="status" aria-label={`${count} ${t('items in cart','கூடையில் உள்ள பொருட்கள்')}`}>{count}</span>
        </header>
        {!count&&<p className="shop-cart-sidebar-empty">{t('Your cart is empty.','உங்கள் கூடை காலியாக உள்ளது.')}</p>}
        {count>0&&<>
          <ul>{rows.map(({sku,p,quantity})=><li key={sku}>
            <div className="shop-thumb">{p?.image?<img src={p.image} alt="" loading="lazy"/>:<Package size={22} aria-hidden="true"/>}</div>
            <div className="shop-cart-sidebar-item">
            <strong>{p?name(p):sku}</strong>{p?.stock===0&&<span>{t('Out of stock','இருப்பு இல்லை')}</span>}
            <div className="shop-cart-sidebar-item-details">
            {p&&<span>{shopMoney(p.price)} × {quantity} = {shopMoney(p.price*quantity)}</span>}
            <div className="shop-stepper">
              <button type="button" aria-label={t('Decrease quantity for ','அளவைக் குறைக்க ')+(p?name(p):sku)} onClick={()=>qty(sku,quantity-1)}><Minus size={16}/></button>
              <span>{quantity}</span>
              <button type="button" aria-label={t('Increase quantity for ','அளவை அதிகரிக்க ')+(p?name(p):sku)} disabled={!p||quantity>=Math.min(p.stock,20)} onClick={()=>qty(sku,quantity+1)}><Plus size={16}/></button>
            </div>
            </div>
            </div>
          </li>)}</ul>
          <dl className="shop-cart-sidebar-total">
            <div><dt>{t('Subtotal','பொருட்களின் மொத்தம்')}</dt><dd>{shopMoney(subtotal)}</dd></div>
            <div><dt>{t('Shipping','டெலிவரி')}</dt><dd>{shopMoney(s.shippingFee)}</dd></div>
            <div><dt>{t('Total','மொத்தம்')}</dt><dd>{shopMoney(subtotal+s.shippingFee)}</dd></div>
          </dl>
          <Link className="shop-primary" to="/shop/cart">{t('View cart','கூடையைப் பார்க்கவும்')} <ChevronRight size={17}/></Link>
        </>}
      </aside>
      <div>
    <div className="shop-tools"><label className="shop-search"><Search size={20}/><input aria-label={t('Search products','பொருட்களைத் தேடுங்கள்')} placeholder={t('Search remotes, cables, SKU…','ரிமோட், கேபிள்…')} value={search} onChange={e=>setSearch(e.target.value)}/></label><div className="shop-chips" aria-label={t('Product categories','பொருள் வகைகள்')}><button aria-pressed={category==='all'} onClick={()=>setCategory('all')}>{t('All products','அனைத்தும்')}</button>{categories.map((c,i)=><button key={c} aria-pressed={category===c} onClick={()=>setCategory(c)}>{ta?categoryTa[i]:c}</button>)}</div></div>
    <div className="shop-section-title"><h2>{t('Shop products','கடைப் பொருட்கள்')}</h2><span>{filtered.length} {t('items','பொருட்கள்')}</span></div>
    {!filtered.length?<div className="shop-panel shop-empty"><Package size={48}/><h3>{t('No products to show','பொருட்கள் இல்லை')}</h3><p>{t('Try a different search or check back later.','வேறு தேடலை முயற்சி செய்யுங்கள் அல்லது பின்னர் பார்க்கவும்.')}</p></div>:<div className="shop-products">{filtered.map(p=><article className="shop-card" key={p.sku}><button type="button" className="shop-image" aria-label={name(p)} onClick={()=>setSelected(selected===p.sku?'':p.sku)}>{p.image?<img src={p.image} alt={name(p)} loading="lazy"/>:<Package size={48}/>}{p.stock===0&&<span className="shop-image-stock">{t('Out of stock','இருப்பு இல்லை')}</span>}</button><div className="shop-card-body"><span className="shop-category">{ta?categoryTa[categories.indexOf(p.category)]:p.category}</span><h3>{name(p)}</h3><p className="shop-compat">{ta?p.compatibilityTa||p.compatibility:p.compatibility}</p><div className="shop-price">{shopMoney(p.price)}</div><button className="shop-text-button" onClick={()=>setSelected(selected===p.sku?'':p.sku)} aria-expanded={selected===p.sku}>{t('Product details','பொருள் விவரங்கள்')} <ChevronRight size={14}/></button>{selected===p.sku&&<p className="shop-description">{ta?p.descriptionTa||p.description:p.description}<br/>SKU: {p.sku}</p>}<button className={cart[p.sku] ? "shop-primary shop-product-in-cart" : "shop-primary"} disabled={!p.stock||(cart[p.sku]||0)>=Math.min(p.stock,20)} onClick={()=>qty(p.sku,(cart[p.sku]||0)+1)}>{cart[p.sku]?t('In cart','கூடையில்')+' · '+cart[p.sku]:t('Add to cart','கூடையில் சேர்')} <Plus size={17}/></button></div></article>)}</div>}
      </div>
    </div>
    {count>0&&<Link className="shop-cart-dock" to="/shop/cart"><ShoppingCart size={22}/><span>{count} {t('items in cart','பொருட்கள் கூடையில்')}</span><strong>{t('View cart','கூடையைப் பாருங்கள்')} →</strong></Link>}
    <div className="shop-assurance"><span><Truck size={24}/>{t('Delivery details before ordering','ஆர்டருக்கு முன் டெலிவரி விவரங்கள்')}</span><span><ShieldCheck size={24}/>{t('Confirm compatibility before ordering','பொருந்துமா என்பதை உறுதி செய்யுங்கள்')}</span></div>{policyLinks}</>}
  </section>;
}
