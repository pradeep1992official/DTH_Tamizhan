import React from 'react';
import { Link } from 'react-router-dom';
import type { DthConnection, DthOperator, DthOperatorId, Language, RechargeOrder, UserProfile } from '../../types';
import { CreditCard, Tv, Wrench, ArrowRight, ChevronDown, FileCheck2, Search, Phone, ShoppingBag } from '../../lib/icons';
import { WhatsappLogo } from '../../lib/icons';
import { visibleCatalog } from '../../lib/newConnectionBrowse';
import { packPackageType, type CatalogData } from '../../lib/newConnectionCatalog';
import { validityLabel } from '../../lib/newConnectionDisplay';
import { BUSINESS_DETAILS } from '../../lib/trustContent';
import { calculateConnectionExpiry, getPackDuration } from '../../lib/connectionExpiry';
import { HomeServiceCard } from './HomeServiceCard';
import { HomeReferralShare, type HomeReferralState } from './HomeReferralShare';
import { HomeDetails, serviceAreaText } from './HomeDetails';
import { InstallApp } from '../InstallApp';

const operators: { id: DthOperatorId; name: string; logo: string; match: string }[] = [
  { id: 'airtel_dth', name: 'Airtel DTH', logo: '/airtel_logo.png', match: 'airtel' },
  { id: 'tata_play', name: 'Tata Play', logo: '/tata_logo.png', match: 'tataplay' },
  { id: 'sun_direct', name: 'Sun Direct', logo: '/sun_logo.png', match: 'sundirect' },
  { id: 'dish_tv', name: 'Dish TV', logo: '/dishtv_logo.png', match: 'dishtv' },
  { id: 'd2h', name: 'd2h', logo: '/d2h_logo.png', match: 'd2h' },
];
export type HomeStatus = { id: string; status: string; hasSupportReply?: boolean };
export type HomeRecharge = RechargeOrder & { transactionDate: string };
export interface HomeProps {
  currentLang: Language; user?: UserProfile | null; isSignedIn?: boolean; recharge?: boolean;
  connections?: DthConnection[]; onOpenAuth?: () => void; onRechargeConnection?: (connection: DthConnection) => void;
}
interface ContentProps extends HomeProps {
  catalog: CatalogData | null; rechargeOperators?: DthOperator[];
  openBooking?: HomeStatus | null; openService?: HomeStatus | null; now?: number;
  lastCompletedRecharge?: HomeRecharge | null;
  serverRendered?: boolean;
  referral?: HomeReferralState;
}
export function homeConnection(connections: DthConnection[], uid?: string, _now = Date.now()) {
  return connections.filter(c => uid && c.user_id === uid)
    .sort((a, b) => (Date.parse(b.lastRechargeDate || b.createdAt) || 0) - (Date.parse(a.lastRechargeDate || a.createdAt) || 0))[0];
}
export function LaunchHomeContent({ currentLang: lang, catalog, user, isSignedIn = !!user, recharge = false, connections = [], onOpenAuth, onRechargeConnection, openBooking, openService, lastCompletedRecharge, now = Date.now(), serverRendered = false, referral }: ContentProps) {
  const ta = lang === 'ta';
  const say = (en: string, tamil: string) => ta ? tamil : en;
  const pageHeading = say('DTH connections and support in Tamil Nadu', 'தமிழ்நாட்டில் DTH இணைப்பு மற்றும் உதவி');
  const items = catalog ? visibleCatalog(catalog) : [];
  const cheapest = items.flatMap(item => item.pack.pricingOptions.filter(option => option.price > 0).map(option => ({ item, option }))).sort((a, b) => a.option.price - b.option.price)[0];
  const online = catalog && catalog.settings.advanceMode !== 'none' && catalog.settings.defaultProvider !== 'none' && catalog.settings.enabledProviders.includes(catalog.settings.defaultProvider);
  const connection = isSignedIn ? homeConnection(connections, user?.uid, now) : undefined;
  const recent = isSignedIn && recharge && lastCompletedRecharge?.user_id === user?.uid ? lastCompletedRecharge : null;
  const recentDate = recent ? new Date(recent.transactionDate) : null;
  const currency = new Intl.NumberFormat(ta ? 'ta-IN' : 'en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const dateFormat = new Intl.DateTimeFormat(ta ? 'ta-IN' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
  const matchingPack = recent && connection && recent.operator === connection.operator &&
    recent.smartCardNumber === connection.smartCardNumber && recent.createdAt === connection.lastRechargeDate ? recent : null;
  const packMonths = matchingPack ? getPackDuration(matchingPack.packValidity) : undefined;
  const packExpiry = packMonths && matchingPack?.completedAt
    ? Date.parse(calculateConnectionExpiry(matchingPack.completedAt, packMonths) ?? '') : NaN;
  const showCurrentPack = matchingPack && packExpiry > now;
  const firstName = user?.displayName?.trim().split(/\s+/)[0]?.toLocaleLowerCase(lang === 'ta' ? 'ta-IN' : 'en-IN').replace(/(^|[-’'])[\p{L}]/gu, letter => letter.toLocaleUpperCase()) || '';
  const tamilGreeting = firstName ? `வணக்கம், ${firstName}!` : 'வணக்கம்!';
  const greeting = isSignedIn ? say(firstName ? `Welcome back, ${firstName}` : 'Welcome back', tamilGreeting) : say("Vanakkam! Let's get your TV sorted.", 'வணக்கம்! உங்கள் TV-க்கு உதவுகிறோம்.');
  const lastRecharge = matchingPack && recentDate && Number.isFinite(recentDate.getTime()) ? dateFormat.format(recentDate) : '';
  const operatorName = connection?.operatorName || operators.find(op => op.id === connection?.operator)?.name || '';
  const daysLeft = connection?.expiryDate ? (Date.parse(connection.expiryDate) - now) / 86400000 : NaN;
  const bookingCopy: Record<string, [string, string]> = {
    received: ["We've received your booking and will be in touch about installation.", 'உங்கள் பதிவு கிடைத்தது. நிறுவல் குறித்து விரைவில் தொடர்புகொள்வோம்.'],
    contacted: ["We're helping arrange your new connection.", 'உங்கள் புதிய இணைப்பை ஏற்பாடு செய்து வருகிறோம்.'],
    booked: ['Your connection is booked. We’ll keep you updated about installation.', 'உங்கள் இணைப்பு பதிவாகிவிட்டது. நிறுவல் விவரங்களைத் தெரிவிப்போம்.'],
    scheduled: ['Your installation is scheduled. View your booking for the details.', 'உங்கள் நிறுவல் திட்டமிடப்பட்டுள்ளது. விவரங்களைப் பதிவில் பார்க்கவும்.'],
  };
  const serviceCopy: Record<string, [string, string]> = {
    open: ["We've received your service request. Our team will help you.", 'உங்கள் சேவைக் கோரிக்கை கிடைத்தது. எங்கள் குழு உதவும்.'],
    in_progress: ['Our team is working on your service request.', 'உங்கள் சேவைக் கோரிக்கையை எங்கள் குழு கவனித்து வருகிறது.'],
    pending_payment: ['Your service request is waiting for payment.', 'உங்கள் சேவைக் கோரிக்கைக்கான கட்டணம் நிலுவையில் உள்ளது.'],
    paid: ['Your service payment is received. Our team will be in touch.', 'சேவைக் கட்டணம் கிடைத்தது. எங்கள் குழு தொடர்புகொள்ளும்.'],
    placed_with_company: ['Your service request has been sent to the operator.', 'உங்கள் சேவைக் கோரிக்கை நிறுவனத்திற்கு அனுப்பப்பட்டுள்ளது.'],
  };
  const rechargeAction = connection && onRechargeConnection ? <button className="home-task-action is-primary" type="button" disabled={!recharge} onClick={() => onRechargeConnection(connection)}>{say('Recharge now', 'ரீசார்ஜ் செய்யவும்')}<ArrowRight size={16} aria-hidden="true" /></button> : <Link className="home-task-action is-primary" to="/recharge">{say('Recharge now', 'ரீசார்ஜ் செய்யவும்')}<ArrowRight size={16} aria-hidden="true" /></Link>;
  const anotherConnectionAction = connection && recharge && <Link className="home-mobile-secondary" to="/recharge?connection=another" state={{ excludedConnectionId: connection.id }}>{say('Recharge another connection', 'வேறு இணைப்புக்கு ரீசார்ஜ் செய்யவும்')}</Link>;
  return <>
    <section className="home-mobile" aria-labelledby="home-mobile-title">
      <h1 id="home-mobile-title">{isSignedIn
        ? say(firstName ? `Vanakkam, ${firstName}!` : 'Vanakkam!', tamilGreeting)
        : say('How can we help you today?', 'இன்று உங்களுக்கு எப்படி உதவலாம்?')}</h1>
      {isSignedIn && recharge && <section className="home-mobile-connection">
        {connection && <div>
          <h2>{operatorName || say('Your saved connection', 'உங்கள் சேமித்த இணைப்பு')}</h2>
          {connection.smartCardNumber && <p>{say('Customer ID', 'வாடிக்கையாளர் எண்')} <bdi className="customer-subscriber-id">{connection.smartCardNumber}</bdi></p>}
          {showCurrentPack && <>
            {matchingPack.packName && <p>{say('Current pack', 'தற்போதைய பேக்')}: {matchingPack.packName}</p>}
            <p className="home-mobile-validity">{say('Valid until', 'செல்லுபடியாகும் தேதி')} {dateFormat.format(packExpiry)}</p>
          </>}
        </div>}
        {rechargeAction}
        {anotherConnectionAction}
      </section>}
      <nav className={`home-mobile-actions${isSignedIn ? ' is-signed-in' : ''}`} aria-label={say('DTH services', 'DTH சேவைகள்')}>
        {!isSignedIn && recharge && <Link className="home-mobile-primary" to="/recharge"><CreditCard aria-hidden="true" /><span>{say('Recharge DTH', 'ரீசார்ஜ்')}</span><ArrowRight aria-hidden="true" /></Link>}
        <Link to="/new-connection"><Tv aria-hidden="true" /><span>{say(isSignedIn ? 'New Connection' : 'Get a new connection', 'புதிய இணைப்பு')}</span><ArrowRight aria-hidden="true" /></Link>
        {isSignedIn && recharge && <Link to="/plans"><Search aria-hidden="true" /><span>{say('View Packs', 'பேக்குகள்')}</span><ArrowRight aria-hidden="true" /></Link>}
        {isSignedIn && <Link to="/account/bookings"><FileCheck2 aria-hidden="true" /><span>{say('My Bookings', 'முன்பதிவுகள்')}</span><ArrowRight aria-hidden="true" /></Link>}
        <Link to="/help"><Wrench aria-hidden="true" /><span>{say('Get Help', 'உதவி')}</span><ArrowRight aria-hidden="true" /></Link>
      </nav>
      {recent && <section className="home-mobile-connection home-mobile-last-recharge">
        <div>
          <h2>{say('Your last recharge', 'உங்கள் கடைசி ரீசார்ஜ்')}</h2>
          <p>{recent.operatorName || operators.find(op => op.id === recent.operator)?.name}{recent.smartCardNumber && <> · <bdi className="customer-subscriber-id">{recent.smartCardNumber}</bdi></>}</p>
          <p>{currency.format(recent.amount)}
            {recentDate && Number.isFinite(recentDate.getTime()) && <> · <time dateTime={recent.transactionDate}>{dateFormat.format(recentDate)}</time></>}
          </p>
        </div>
        <Link className="home-task-action" to={`/recharge?operator=${encodeURIComponent(recent.operator)}`} state={{ previousRecharge: recent }}>{say('Recharge again', 'மீண்டும் ரீசார்ஜ் செய்யவும்')}<ArrowRight size={18} aria-hidden="true" /></Link>
      </section>}
      {isSignedIn && (openBooking || recent || openService?.hasSupportReply) && <section className="home-mobile-activity">
        <h2>{say('Recent activity', 'சமீபத்திய செயல்பாடுகள்')}</h2>
        {openBooking && <Link to={`/account/bookings?order=${encodeURIComponent(openBooking.id)}`}><span>{({
          received: say('Installation awaiting confirmation', 'நிறுவல் உறுதிக்காகக் காத்திருக்கிறது'),
          contacted: say('Installation awaiting confirmation', 'நிறுவல் உறுதிக்காகக் காத்திருக்கிறது'),
          booked: say('Booking confirmed', 'பதிவு உறுதி செய்யப்பட்டது'),
          scheduled: say('Installation scheduled', 'நிறுவல் திட்டமிடப்பட்டது'),
        } as Record<string, string>)[openBooking.status] || say('Booking update', 'பதிவு தகவல்')}</span><ArrowRight aria-hidden="true" /></Link>}
        {recent && <Link className="is-completed" to="/history"><span>{say('Recharge successful', 'ரீசார்ஜ் வெற்றி')} · {currency.format(recent.amount)}</span><ArrowRight aria-hidden="true" /></Link>}
        {openService?.hasSupportReply && <Link className="is-reply" to={`/my-tickets?ticket=${encodeURIComponent(openService.id)}`}><span>{say('Support team replied', 'உதவிக் குழு பதிலளித்துள்ளது')}</span><ArrowRight aria-hidden="true" /></Link>}
      </section>}
    </section>
    <section className="launch-hero home-services-hero home-welcome-hero" aria-labelledby="launch-hero-title">
      <img className="launch-hero-image" src="/images/dth-family-hero.webp" srcSet="/images/dth-family-hero-480.webp 480w, /images/dth-family-hero-768.webp 768w, /images/dth-family-hero-1280.webp 1280w, /images/dth-family-hero.webp 1536w" sizes="(max-width: 767px) 100vw, 60vw" width="1536" height="1024" fetchPriority="high" decoding="async" alt="" aria-hidden="true" />
      <div className="home-services-content">
        <header className="home-hero-heading"><h1 id="launch-hero-title">{pageHeading}</h1><p>{greeting}</p>{!isSignedIn && (serverRendered ? <Link className="home-hero-signin home-task-action" to="/account">Sign in</Link> : <button className="home-hero-signin home-task-action" type="button" onClick={onOpenAuth}>{say('Sign in', 'உள்நுழையவும்')}<ArrowRight size={15} aria-hidden="true" /></button>)}</header>
        <section className="home-today" aria-labelledby="home-today-title">
          <h2 id="home-today-title">{say('What would you like to do today?', 'இன்று உங்களுக்கு என்ன உதவி வேண்டும்?')}</h2>
          <div className="home-task-cards">
            <HomeServiceCard id="home-recharge" title={say('Recharge', 'ரீசார்ஜ்')} description={say('Keep your favourite shows coming.', 'உங்கள் விருப்பமான நிகழ்ச்சிகளைத் தொடர்ந்து பாருங்கள்.')} icon={<CreditCard size={26} aria-hidden="true" />}>

              <div className="home-task-detail">{connection ? <p className="home-saved-connection">{say('Your', 'உங்கள்')}{operatorName && <> {operatorName}</>}{connection.smartCardNumber?.trim() && <> <bdi className="customer-subscriber-id">{connection.smartCardNumber}</bdi></>}{lastRecharge && <> · {say('last recharged on', 'கடைசியாக ரீசார்ஜ் செய்த நாள்')} {lastRecharge}</>}</p> : <p>{say('Choose your operator and enter your customer ID to get started.', 'உங்கள் நிறுவனத்தைத் தேர்ந்தெடுத்து வாடிக்கையாளர் எண்ணை உள்ளிடவும்.')}</p>}
              {connection && recharge && daysLeft >= 0 && daysLeft <= 7 && <p className="home-expiry-notice">{say(Math.ceil(daysLeft) === 0 ? 'Your pack expires today.' : `Your pack expires in ${Math.ceil(daysLeft)} days.`, `உங்கள் பேக் ${Math.ceil(daysLeft)} நாட்களில் முடிவடைகிறது.`)}</p>}</div>
              <div className="home-task-bottom space-y-2">{rechargeAction}{anotherConnectionAction}{recharge && <Link className="home-task-action" to="/plans">{say('Recharge Packs', 'ரீசார்ஜ் பேக்குகள்')}<ArrowRight size={16} aria-hidden="true" /></Link>}</div>
            </HomeServiceCard>
            <HomeServiceCard id="home-new-connection" title={say('New connection', 'புதிய இணைப்பு')} description={say('Bring great TV home.', 'சிறந்த TV அனுபவத்தை வீட்டிற்குக் கொண்டுவாருங்கள்.')} icon={<Tv size={26} aria-hidden="true" />}>

              <div className="home-new-connection-info">{cheapest ? <p className="home-pack-price">{say('Packs from', 'பேக்குகள்')} <strong>{new Intl.NumberFormat(ta ? 'ta-IN' : 'en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(cheapest.option.price)}</strong><span>{validityLabel(cheapest.option.validityDays, lang, cheapest.option.validityMonths)}{packPackageType(cheapest.item.pack) && <> · {say('Free installation', 'இலவச நிறுவல்')}</>}{online && <> · {say('Pay online', 'ஆன்லைனில் செலுத்தலாம்')}</>}</span></p> : <p>{say('View current packs and prices', 'பேக்குகள் மற்றும் விலைகளைப் பார்க்கவும்')}</p>}<p className="home-installation-area">{serviceAreaText(catalog, lang) || say('Installation across Tamil Nadu.', 'தமிழ்நாடு முழுவதும் நிறுவல் சேவை.')}</p></div>
              <div className="home-task-bottom"><Link className="home-task-action" to="/new-connection">{say('Get New Connection', 'புதிய இணைப்பைப் பெறுங்கள்')}<ArrowRight size={16} aria-hidden="true" /></Link></div>
            </HomeServiceCard>
            <HomeServiceCard id="home-help" title={say('Need help', 'உதவி வேண்டுமா?')} description={say('Let’s get it sorted together.', 'ஒன்றாகச் சரிசெய்வோம்.')} icon={<Wrench size={26} aria-hidden="true" />}>
<div className="home-task-detail"><p>{say('Report a problem, move your connection or get help with a booking.', 'சிக்கல், இணைப்பு இடமாற்றம் அல்லது பதிவு தொடர்பான உதவி பெறவும்.')}</p></div><div className="home-task-bottom"><Link className="home-task-action" to="/help">{say('Get help', 'உதவி பெறவும்')}<ArrowRight size={16} aria-hidden="true" /></Link></div></HomeServiceCard>
          </div>
        </section>
        {isSignedIn && user && (openBooking || openService) && <div className="home-friendly-updates" aria-label={say('Your updates', 'உங்கள் தகவல்கள்')}>
          {openBooking && <p>{say(...(bookingCopy[openBooking.status] || ['Your booking has an update.', 'உங்கள் பதிவில் புதிய தகவல் உள்ளது.']))} <Link to={`/account/bookings?order=${encodeURIComponent(openBooking.id)}`}>{say('View', 'பார்க்கவும்')}<span className="sr-only"> {say('booking', 'பதிவு')}</span><ArrowRight size={14} aria-hidden="true" /></Link></p>}
          {openService && <p>{say(...(serviceCopy[openService.status] || ['Your service request has an update.', 'உங்கள் சேவைக் கோரிக்கையில் புதிய தகவல் உள்ளது.']))} <Link to={`/my-tickets?ticket=${encodeURIComponent(openService.id)}`}>{say('View', 'பார்க்கவும்')}<span className="sr-only"> {say('service request', 'சேவைக் கோரிக்கை')}</span><ArrowRight size={14} aria-hidden="true" /></Link></p>}
        </div>}
        <div className="home-reassurance"><p>{say('Not sure where to start? Our team is here to help.', 'எங்கு தொடங்குவது என்று தெரியவில்லையா? உதவ நாங்கள் இருக்கிறோம்.')}</p><a href={`https://wa.me/${BUSINESS_DETAILS.phone.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer"><WhatsappLogo size={19} aria-hidden="true" />{say('Talk to us on WhatsApp', 'WhatsApp மூலம் பேசுங்கள்')}<ArrowRight size={15} aria-hidden="true" /></a></div>
      </div>
      {serverRendered ? <a className="home-scroll-down" href="#home-details">Explore services</a> : (<button className="home-scroll-down" type="button" aria-controls="home-details" onClick={() => {
        const details = document.getElementById('home-details');
        if (!details) return;
        details.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
        details.focus({ preventScroll: true });
      }}>{say('Scroll to explore', '\u0bae\u0bc7\u0bb2\u0bc1\u0bae\u0bcd \u0baa\u0bbe\u0bb0\u0bcd\u0b95\u0bcd\u0b95')}<ChevronDown size={20} aria-hidden="true" /></button>)}
    </section>
    <div className="home-lower">
      <h2 className="home-lower-title">{say('More from DTH Tamizhan', 'DTH தமிழனின் கூடுதல் சேவைகள்')}</h2>
      <Link to="/shop" className="shop-home-link home-shop-mobile"><ShoppingBag size={24} aria-hidden="true" /><span>{say('Shop DTH accessories', 'DTH உபகரணக் கடை')}</span><ArrowRight size={20} aria-hidden="true" /></Link>
      <HomeReferralShare key={isSignedIn ? user?.uid ?? "signed-in" : "guest"} lang={lang} referral={referral} isSignedIn={isSignedIn} onOpenAuth={onOpenAuth} />
      <HomeDetails currentLang={lang} catalog={catalog} recharge={recharge} serverRendered={serverRendered} />
      <Link to="/shop" className="shop-home-link home-shop-desktop"><ShoppingBag size={24} aria-hidden="true" /><span>{say('Shop DTH accessories', 'DTH உபகரணக் கடை')}</span><ArrowRight size={20} aria-hidden="true" /></Link>
      <div className="home-mobile-contact">
        <a href={`tel:${BUSINESS_DETAILS.phone.replace(/[^+\d]/g, '')}`}><Phone size={18} aria-hidden="true" />{say('Call us', 'அழைக்க')}</a>
        <Link to="/faq">{say('FAQs', 'கேள்வி பதில்கள்')}<ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
      {!serverRendered && <div className="home-install-app flex justify-center"><InstallApp lang={lang} role="customer" /></div>}
    </div>
  </>;
}
