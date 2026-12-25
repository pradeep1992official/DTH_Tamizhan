import { ConsentNotice } from './ConsentNotice';
import { clientRechargeEnabled } from '../lib/rechargeFeature';
import { paymentAuthHeaders } from '../lib/paymentAuth';
import { HelpAddressFields } from './HelpAddressFields';
import { CustomerDthLookup } from './CustomerDthLookup';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { Language, UserProfile } from '../types';
import { fullAddressSchema, pinCodeSchema, savedPinCode, serviceVisitFields, serviceVisitSlots, type Ticket } from '../lib/tickets';
import { serviceVisitLabel, serviceVisitSlotLabels, serviceVisitToday } from '../lib/serviceVisit';
import { helpProblems, helpPrefillSchema } from '../lib/help';
import { serviceBrandsSchema, type ServiceBrand } from '../lib/serviceBrands';
import { ticketApi } from '../lib/ticketApi';
import { ticketAuthHeaders } from '../lib/ticketAppCheck';
import { auth } from '../lib/firebase';
import { loadCheckout } from './RazorpayCheckout';
import { combineCustomerHistoryTransactions, type HistoryTransaction } from '../lib/customerHistoryTransactions';
import { BUSINESS_DETAILS } from '../lib/trustContent';
import { Phone, WhatsappLogo } from '../lib/icons';

const helpChoices: { value: string; keys: readonly string[]; icon: string; en: string; ta: string }[] = [
  { value: 'payment_deducted', keys: ['payment_deducted', 'recharge_failed'], icon: '💳', en: 'Money deducted / Recharge failed', ta: 'பணம் பிடிக்கப்பட்டது / ரீசார்ஜ் தோல்வி' },
  { value: 'no_signal', keys: ['no_signal', 'wrong_pack', 'missing_channels', 'company_billing'], icon: '📡', en: 'No signal / TV not working', ta: 'சிக்னல் இல்லை / டிவி இயங்கவில்லை' },
  { value: 'new_connection', keys: ['new_connection'], icon: '📦', en: 'New connection / Installation', ta: 'புதிய இணைப்பு / நிறுவல்' },
  { value: 'refund', keys: ['refund'], icon: '↩️', en: 'Refund request', ta: 'பணத்திருப்பல் கோரிக்கை' },
  { value: 'account', keys: ['account'], icon: '👤', en: 'Account problem', ta: 'கணக்கு பிரச்சனை' },
  { value: 'other', keys: ['other', 'website_issue'], icon: '💬', en: 'Something else', ta: 'வேறு ஏதாவது' },
];
const operatorNames: Record<string, string> = { airtel_dth: 'Airtel Digital TV', sun_direct: 'Sun Direct', tata_play: 'Tata Play', dish_tv: 'Dish TV', d2h: 'D2H' };
const supportPhone = BUSINESS_DETAILS.phone.replace(/[^+0-9]/g, '');
const whatsappPhone = BUSINESS_DETAILS.phone.replace(/\D/g, '');
const rupeeFormat = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
function transactionOptionLabel(transaction: HistoryTransaction, language: Language) {
  const timestamp = new Date(transaction.createdAt);
  const date = Number.isNaN(timestamp.getTime()) ? '' : timestamp.toLocaleString(language === 'ta' ? 'ta-IN' : 'en-IN', {
    timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
  });
  const operator = operatorNames[transaction.operator] || transaction.order?.operatorName || transaction.operator;
  const amount = transaction.currency === 'INR'
    ? rupeeFormat.format(transaction.amount)
    : `${transaction.currency} ${transaction.amount.toLocaleString(language === 'ta' ? 'ta-IN' : 'en-IN')}`;
  return [date, operator, amount, transaction.packName].filter(Boolean).join(' · ');
}

export function HelpPage({ user, currentLang, onOpenAuth }: { user: UserProfile | null; currentLang: Language; onOpenAuth: () => void }) {
  const location = useLocation(); const parsed = helpPrefillSchema.safeParse(location.state?.ticketPrefill); const prefill = parsed.success ? parsed.data : undefined;
  const navigate = useNavigate(); const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const say = (en: string, ta: string) => currentLang === 'ta' ? ta : en;
  const recharge = clientRechargeEnabled();
  const visibleProblems = Object.keys(helpProblems).filter(key => recharge || key !== 'recharge_failed');
  const initial = prefill?.issueCategory === 'box_issue' ? 'no_signal' : prefill?.issueCategory && visibleProblems.includes(prefill.issueCategory) ? prefill.issueCategory : prefill?.description ? 'other' : '';
  const [problem, setProblem] = useState(initial); const [brandId, setBrandId] = useState(prefill?.brand || '');
  const [description, setDescription] = useState(prefill?.description || '');
  const [fullAddress, setFullAddress] = useState(prefill?.fullAddress || '');
  const [pinCode, setPinCode] = useState(prefill?.pinCode || ''); const [addressAttempted, setAddressAttempted] = useState(false);
  function validateAddress() { setAddressAttempted(true); return fullAddressSchema.safeParse(fullAddress).success && pinCodeSchema.safeParse(pinCode).success; }
  const [brands, setBrands] = useState<ServiceBrand[]>([]); const [transactions, setTransactions] = useState<HistoryTransaction[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState(prefill?.orderId || '');
  const [historyLoading, setHistoryLoading] = useState(false); const [historyError, setHistoryError] = useState(false);
  const [ticket, setTicket] = useState<Ticket | null>(null); const [error, setError] = useState(''); const [notice, setNotice] = useState(location.state?.cancelled ? say('Request cancelled.', 'கோரிக்கை ரத்து செய்யப்பட்டது.') : ''); const [busy, setBusy] = useState(false);
  const [subscriberId, setSubscriberId] = useState(prefill?.subscriberId || ''); const [terms, setTerms] = useState(false); const [payment, setPayment] = useState<Record<string, string> | null>(null);
  const [review, setReview] = useState<Record<string, unknown> | null>(null);
  const [preferredVisitDate, setPreferredVisitDate] = useState('');
  const [preferredVisitSlot, setPreferredVisitSlot] = useState('');
  const requestKey = useRef(crypto.randomUUID()); const locked = useRef(false);
  const brand = brands.find(item => item.id === brandId); const dth = helpProblems[problem as keyof typeof helpProblems]?.route === 'dth_service';
  const storedVisit = ticket?.preferredVisitDate || ticket?.preferredVisitSlot;
  const visitFields = <div className="grid gap-3 sm:grid-cols-2">
    <label className="block">{say('Preferred visit date (optional)', 'விருப்பமான வருகை தேதி (விருப்பம்)')}<input type="date" name="preferredVisitDate" min={serviceVisitToday()} value={preferredVisitDate} onChange={event => setPreferredVisitDate(event.target.value)} className="mt-1 block w-full border border-rule rounded-xl p-3" /></label>
    <label className="block">{say('Preferred visit time (optional)', 'விருப்பமான வருகை நேரம் (விருப்பம்)')}<select name="preferredVisitSlot" value={preferredVisitSlot} onChange={event => setPreferredVisitSlot(event.target.value)} className="mt-1 block w-full border border-rule rounded-xl p-3">
      <option value="">{say('Any time', 'எந்த நேரமும்')}</option>
      {serviceVisitSlots.map(slot => <option key={slot} value={slot}>{serviceVisitSlotLabels[slot][currentLang]}</option>)}
    </select></label>
  </div>;
  const paymentProblem = ['recharge_failed', 'payment_deducted', 'refund'].includes(problem);
  const serviceFeeNotice = <section aria-label={say('Complaint registration fee', 'புகார் பதிவுக் கட்டணம்')} className="help-fee-notice" aria-live="polite">
    <p className="font-semibold">{say('₹50 to register the complaint', 'புகார் பதிவு செய்ய ₹50')}</p>
    <p className="text-sm">{say('This optional fee pays for DTH Tamizhan to register your complaint with your DTH provider. The DTH provider handles repairs and resolution; the fee does not guarantee a fix or a resolution time.', 'உங்கள் DTH நிறுவனத்திடம் DTH Tamizhan புகார் பதிவு செய்வதற்கான விருப்பக் கட்டணம் இது. பழுது நீக்கம் மற்றும் தீர்வை DTH நிறுவனமே கையாளும்; இந்தக் கட்டணம் தீர்வையோ தீர்வுக்கான நேரத்தையோ உறுதி செய்யாது.')}</p>
    <p className="text-sm">{say('For free help, contact your DTH provider directly. Full ₹50 refund if we do not place your complaint within 24 hours of verified payment.', 'இலவச உதவிக்கு உங்கள் DTH நிறுவனத்தை நேரடியாக அணுகவும். கட்டணம் உறுதியான 24 மணிநேரத்திற்குள் புகார் பதிவு செய்யாவிட்டால் ₹50 முழுவதும் திருப்பித் தரப்படும்.')}</p>
  </section>;
  const supportOptions = <nav className="help-contact-options" aria-label={say('More support options', 'கூடுதல் உதவி வழிகள்')}>
    <Link to="/my-tickets" className="help-track-requests">{say('Track my support requests', 'எனது ஆதரவுக் கோரிக்கைகளைக் கண்காணிக்கவும்')}</Link>
    <a href={`tel:${supportPhone}`}><Phone size={18} aria-hidden="true" />{say('Call us', 'அழைக்க')}</a>
    <a href={`https://wa.me/${whatsappPhone}`} target="_blank" rel="noopener noreferrer"><WhatsappLogo size={18} aria-hidden="true" />WhatsApp</a>
    <a href="https://tawk.to/chat/6b2e95a91e0fc544038ecb3c/1kamvh8lo" target="_blank" rel="noopener noreferrer">{say('Chat with us', 'எங்களுடன் உரையாடுங்கள்')}</a>
    <span className="help-support-hours">{say('Mon–Fri · 10:00 am–6:00 pm IST', 'திங்கள்–வெள்ளி · காலை 10:00–மாலை 6:00 (IST)')}</span>
  </nav>;
  useEffect(() => { let active = true;
    if (user && typeof location.state?.ticketId === 'string') ticketApi(`/${encodeURIComponent(location.state.ticketId)}`).then(data => { if (active && auth?.currentUser?.uid === user.uid) { setTicket(data.ticket); setBrandId(data.ticket.brand); setSubscriberId(data.ticket.subscriberId); setFullAddress(data.ticket.fullAddress || ''); setPinCode(savedPinCode(data.ticket)); } }).catch(() => { if (active) setError('Ticket could not be loaded.'); });
    fetch('/api/service-brands', { cache: 'no-store' }).then(async response => { if (!response.ok) throw new Error(); const data = await response.json(); if (active) setBrands(serviceBrandsSchema.parse(data.brands).filter(brand => brand.enabled)); }).catch(() => { if (active) setError(say('Brands could not be loaded. Please refresh.', 'நிறுவனங்களை ஏற்ற முடியவில்லை. மீண்டும் முயலவும்.')); });
    setTransactions([]); setHistoryError(false); setHistoryLoading(!!user);
    if (user) void (async () => {
      try {
        const response = await fetch('/api/my/history?limit=100', { headers: await paymentAuthHeaders(), cache: 'no-store' });
        if (!response.ok) throw new Error('History could not be loaded.');
        const data = await response.json();
        if (active && auth?.currentUser?.uid === user.uid) setTransactions(combineCustomerHistoryTransactions(data.orders || [], data.payments || []));
      } catch {
        if (active && auth?.currentUser?.uid === user.uid) setHistoryError(true);
      } finally {
        if (active) setHistoryLoading(false);
      }
    })();
    return () => { active = false; };
  }, [user?.uid]);
  async function verify(value: Record<string, string>) {
    setPayment(value); locked.current = true; setBusy(true);
    try { const response = await fetch('/api/service-requests/verify', { method: 'POST', headers: await ticketAuthHeaders(), body: JSON.stringify(value) }); const data = await response.json(); if (!response.ok) throw new Error();
      setNotice(data.paid ? say('Payment verified. Track updates in My Support Requests.', 'கட்டணம் உறுதியானது. எனது ஆதரவுக் கோரிக்கைகளில் பார்க்கவும்.') : say('Payment is pending. Do not pay again.', 'கட்டணம் நிலுவையில் உள்ளது. மீண்டும் செலுத்த வேண்டாம்.')); if (data.paid) { setPayment(null); setPaymentConfirmed(true); }
    } catch { setError(say('Payment is unconfirmed. Retry verification; do not pay again.', 'கட்டணம் உறுதியாகவில்லை. சரிபார்க்கவும்; மீண்டும் செலுத்த வேண்டாம்.')); }
    finally { setBusy(false); locked.current = false; }
  }
  async function cancel() {
    if (!ticket || locked.current) return;
    locked.current = true; setBusy(true); setError('');
    try {
      await ticketApi(`/${ticket.id}/cancel`, {});
      setTicket(null); setReview(null); setProblem(''); setDescription(''); setBrandId(''); setSubscriberId(''); setFullAddress(''); setPinCode(''); setSelectedOrderId(''); setTerms(false); setPayment(null); setAddressAttempted(false);
      setPreferredVisitDate(''); setPreferredVisitSlot('');
      requestKey.current = crypto.randomUUID(); setNotice(say('Request cancelled.', 'கோரிக்கை ரத்து செய்யப்பட்டது.'));
      navigate('/help', { replace: true, state: { cancelled: true } });
    } catch (error) { setError(error instanceof Error ? error.message : say('Cancellation could not be confirmed. Please retry.', 'ரத்துசெய்ததை உறுதிப்படுத்த முடியவில்லை. மீண்டும் முயலவும்.')); }
    finally { locked.current = false; setBusy(false); }
  }
  return <section aria-label={say('Get Help', '\u0b89\u0ba4\u0bb5\u0bbf')} className="help-page">
    <header className="help-page-header"><div><span className="help-page-eyebrow">{say('Customer support', 'வாடிக்கையாளர் உதவி')}</span><h1>{say('Get Help', 'உதவி பெற')}</h1></div></header>
    {error && <p role="alert" className="help-status help-status-error">{error}</p>}{notice && <p role="status" className="help-status">{notice}</p>}
    {!ticket && <section className="help-problem-picker" aria-labelledby="help-question-title">
      <h2 id="help-question-title">{say('How can we help you?', 'நாங்கள் எப்படி உதவலாம்?')}</h2>
      <div className="help-problem-grid">{helpChoices.map(choice => <button key={choice.value} type="button" className={`help-problem-choice${choice.keys.includes(problem) ? ' is-selected' : ''}`} aria-pressed={choice.keys.includes(problem)} onClick={() => {
        setProblem(choice.value); if (choice.value !== 'other') setDescription('');
        if (!user) navigate('/help', { replace: true, state: { ...location.state, ticketPrefill: { ...(prefill || {}), issueCategory: choice.value } } });
      }}>
        <span className="help-problem-icon" aria-hidden="true">{choice.icon}</span><span>{choice.value === 'payment_deducted' && !recharge ? say('Money deducted', 'பணம் பிடிக்கப்பட்டது') : say(choice.en, choice.ta)}</span>
      </button>)}</div>
    </section>}
    {!user && supportOptions}
    {!user ? <button className="admin-primary help-signin" onClick={onOpenAuth}>{say(problem ? 'Sign in to submit your request' : 'Sign in to continue', problem ? 'உங்கள் கோரிக்கையைச் சமர்ப்பிக்க உள்நுழையவும்' : 'தொடர உள்நுழையவும்')}</button> : !ticket && !problem ? <p className="help-select-prompt">{say('Choose a topic above to start a support request.', 'உதவிக் கோரிக்கையைத் தொடங்க மேலே ஒரு தலைப்பைத் தேர்ந்தெடுக்கவும்.')}</p> : !ticket ? <form className="help-support-form" onSubmit={async event => {
      event.preventDefault(); if (locked.current || !problem) return;
      if (dth && !validateAddress()) return;
      const values = new FormData(event.currentTarget);
      if (!review) {
        const date = values.get('preferredVisitDate');
        const slot = values.get('preferredVisitSlot');
        setReview({ requestKey: requestKey.current, phone: values.get('phone'), brand: brandId, subscriberId: dth ? subscriberId : '', fullAddress: dth ? fullAddress : '', pinCode: dth ? pinCode : '', problem, description, language: currentLang === 'ta' ? 'ta' : 'en', website: values.get('website'),
          ...(dth && date ? { preferredVisitDate: date } : {}),
          ...(dth && slot ? { preferredVisitSlot: slot } : {}),
          ...(values.get('orderId') ? { orderId: values.get('orderId') } : {}),
        });
        setError(''); return;
      }
      locked.current = true; setBusy(true); setError(''); const uid = user.uid;
      try { const data = await ticketApi('/help', review); if (auth?.currentUser?.uid === uid) setTicket(data.ticket); }
      catch (e) { if (auth?.currentUser?.uid === uid) setError(e instanceof Error ? e.message : 'Please retry.'); } finally { locked.current = false; setBusy(false); }
    }}>
      <fieldset hidden={!!review} disabled={busy || !!review} className="help-form-fields">
      <label className="block">{say('Phone', 'தொலைபேசி')}<input name="phone" autoComplete="tel-national" inputMode="tel" pattern="[6-9][0-9]{9}" maxLength={10} required defaultValue={prefill?.phone || user.phoneNumber?.replace(/^\+91/, '')} className="mt-1 block w-full border border-rule rounded-xl p-3" /></label>
      <label className="block">{say('Brand', 'நிறுவனம்')}<select value={brandId} onChange={event => setBrandId(event.target.value)} required={dth} className="mt-1 block w-full border border-rule rounded-xl p-3"><option value="">{say('Select brand', 'நிறுவனத்தைத் தேர்ந்தெடுக்கவும்')}</option>{brands.map(brand => <option key={brand.id} value={brand.id}>{brand.displayName}</option>)}</select></label>
      {problem !== 'other' && description && <div className="rounded-lg border border-rule p-3 text-sm"><p className="whitespace-pre-wrap">{description}</p><button type="button" className="underline mt-2" onClick={() => setProblem('other')}>{say('Edit details', 'விவரங்களைத் திருத்தவும்')}</button></div>}
      {dth && serviceFeeNotice}
      {dth && <label className="block">{brand?.subscriberIdLabel || say('Subscriber ID', 'வாடிக்கையாளர் எண்')}<input inputMode="numeric" pattern="[0-9]+" required minLength={brand?.minLength} maxLength={brand?.maxLength || 25} value={subscriberId} onChange={event => setSubscriberId(event.target.value)} placeholder={brand?.placeholder} className="mt-1 block w-full border border-rule rounded-xl p-3" /></label>}
      {dth && <CustomerDthLookup operator={brandId} subscriberId={subscriberId} user={user} currentLang={currentLang} onOpenAuth={onOpenAuth} />}
      {dth && <HelpAddressFields address={fullAddress} pinCode={pinCode} onAddressChange={setFullAddress} onPinChange={setPinCode} language={currentLang} showErrors={addressAttempted} />}
      {dth && visitFields}
      {problem === 'other' && <label className="block">{say('Tell us briefly', 'சுருக்கமாகக் கூறுங்கள்')}<textarea name="description" required minLength={5} maxLength={1000} rows={4} value={description} onChange={event => setDescription(event.target.value)} className="mt-1 block w-full border border-rule rounded-xl p-3" /><span className="text-xs text-muted">{description.length}/1000</span></label>}
      {paymentProblem && <div className="help-recent-transactions"><label className="block">{say('Recent transaction (optional)', 'சமீபத்திய பரிவர்த்தனை (விருப்பம்)')}<select name="orderId" value={selectedOrderId} onChange={event => setSelectedOrderId(event.target.value)} className="mt-1 block w-full border border-rule rounded-xl p-3"><option value="">{say('No linked transaction', 'பரிவர்த்தனையை இணைக்க வேண்டாம்')}</option>{selectedOrderId && !transactions.some(transaction => transaction.orderId === selectedOrderId) && <option value={selectedOrderId}>{say('Previously selected transaction', 'முன்பு தேர்ந்தெடுத்த பரிவர்த்தனை')} · {selectedOrderId}</option>}{transactions.filter(transaction => transaction.orderId).map(transaction => <option key={transaction.id} value={transaction.orderId}>{transactionOptionLabel(transaction, currentLang)}</option>)}</select></label>
        {historyLoading && <p role="status">{say('Loading recent transactions…', 'சமீபத்திய பரிவர்த்தனைகள் ஏற்றப்படுகின்றன…')}</p>}
        {historyError && <p role="alert" className="help-history-error">{say('Recent transactions could not be loaded. You can still submit without linking one.', 'சமீபத்திய பரிவர்த்தனைகளை ஏற்ற முடியவில்லை. இணைக்காமல் கோரிக்கையைச் சமர்ப்பிக்கலாம்.')}</p>}
        {!historyLoading && !historyError && !transactions.some(transaction => transaction.orderId) && <p>{say('No recent transactions found. You can still submit without linking one.', 'சமீபத்திய பரிவர்த்தனைகள் இல்லை. இணைக்காமல் கோரிக்கையைச் சமர்ப்பிக்கலாம்.')}</p>}
      </div>}
      <div hidden aria-hidden="true"><input name="website" tabIndex={-1} autoComplete="off" /></div>
      </fieldset>
      {review && <section className="space-y-3" aria-label="Review support request">
        <h2 className="text-xl font-semibold">{say('Review your support request', 'உங்கள் உதவிக் கோரிக்கையைச் சரிபார்க்கவும்')}</h2>
        {dth && serviceFeeNotice}
        <dl className="space-y-2">
          <div><dt>Phone</dt><dd>{String(review.phone || '')}</dd></div>
          <div><dt>Brand</dt><dd>{brand?.displayName || 'Not selected'}</dd></div>
          <div><dt>Problem</dt><dd>{problem === 'other' ? 'Something else' : helpProblems[problem as keyof typeof helpProblems]?.[currentLang === 'ta' ? 'ta' : 'en']}</dd></div>
          {!!review.subscriberId && <div><dt>Customer ID</dt><dd>{String(review.subscriberId)}</dd></div>}
          {!!review.fullAddress && <div><dt>Address</dt><dd>{String(review.fullAddress)} / {String(review.pinCode)}</dd></div>}
          {(!!review.preferredVisitDate || !!review.preferredVisitSlot) && <div><dt>{say('Preferred visit', 'விருப்பமான வருகை')}</dt><dd>{serviceVisitLabel(serviceVisitFields.preferredVisitDate.safeParse(review.preferredVisitDate).data, serviceVisitFields.preferredVisitSlot.safeParse(review.preferredVisitSlot).data, currentLang)}</dd></div>}
          {!!review.description && <div><dt>Details</dt><dd className="whitespace-pre-wrap">{String(review.description)}</dd></div>}
          {!!review.orderId && <div><dt>Linked order</dt><dd>{String(review.orderId)}</dd></div>}
        </dl>
        <button type="button" className="admin-quiet" disabled={busy} onClick={() => setReview(null)}>{say('Edit details', 'விவரங்களைத் திருத்தவும்')}</button>
      </section>}
      <button className="admin-primary w-full min-h-12" disabled={busy || !problem}>{busy ? say('Please wait...', 'காத்திருக்கவும்...') : review ? say('Submit support request', 'உதவிக் கோரிக்கையை சமர்ப்பிக்கவும்') : say('Review support request', 'தொடரவும்')}</button>
      <button type="button" className="admin-quiet w-full min-h-11" disabled={busy} onClick={() => navigate('/recharge')}>{say('Cancel', 'ரத்து செய்')}</button>
    </form> : <section className="rounded-xl border border-rule p-4 space-y-4">
      <h2 className="font-semibold" role="status">{say('Ticket', 'கோரிக்கை')} {ticket.ticketNo}</h2>
      {(ticket.type === 'dth_service' || (ticket.type === 'support' && ticket.helpRoute === 'dth_service')) && !notice ? <>
        {serviceFeeNotice}
        <HelpAddressFields address={fullAddress} pinCode={pinCode} onAddressChange={setFullAddress} onPinChange={setPinCode} language={currentLang} showErrors={addressAttempted} />
        {storedVisit ? <p className="text-sm"><strong>{say('Preferred visit', 'விருப்பமான வருகை')}</strong> · {serviceVisitLabel(ticket.preferredVisitDate, ticket.preferredVisitSlot, currentLang)}</p> : visitFields}
        {!ticket.subscriberId && <><label className="block">{say('Brand', 'நிறுவனம்')}<select value={brandId} onChange={event => setBrandId(event.target.value)} className="block w-full border border-rule rounded p-3"><option value="">{say('Select brand', 'தேர்ந்தெடுக்கவும்')}</option>{brands.map(brand => <option key={brand.id} value={brand.id}>{brand.displayName}</option>)}</select></label><label className="block">{say('Subscriber ID', 'வாடிக்கையாளர் எண்')}<input value={subscriberId} onChange={event => setSubscriberId(event.target.value)} inputMode="numeric" maxLength={25} className="block w-full border border-rule rounded p-3" /></label></>}
        <p className="text-sm font-semibold text-brand">{say('Full ₹50 refund if we do not place your complaint within 24 hours of verified payment.', 'கட்டணம் உறுதியான 24 மணிநேரத்திற்குள் புகார் பதிவு செய்யாவிட்டால் ₹50 முழுவதும் திருப்பித் தரப்படும்.')}</p>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={terms} onChange={event => setTerms(event.target.checked)} />{say('I accept the fee and refund terms.', 'கட்டணம் மற்றும் பணத்திருப்பல் விதிகளை ஏற்கிறேன்.')}</label>
        <ConsentNotice currentLang={currentLang} />
        <button className="admin-primary w-full min-h-12" disabled={busy || !terms || !brand || !subscriberId || !!payment} onClick={async () => {
          if (locked.current || !validateAddress()) return;
          if (!storedVisit && preferredVisitDate && preferredVisitDate < serviceVisitToday()) {
            setError(say('Choose today or a later date for the preferred visit.', 'விருப்பமான வருகைக்கு இன்று அல்லது அதற்குப் பிந்தைய தேதியைத் தேர்ந்தெடுக்கவும்.'));
            return;
          }
          locked.current = true; setBusy(true); setError('');
          try { await loadCheckout(); const data = await ticketApi(`/${ticket.id}/upgrade`, { acceptedTerms: true, brand: brandId, subscriberId, fullAddress, pinCode,
            ...(!storedVisit && preferredVisitDate ? { preferredVisitDate } : {}),
            ...(!storedVisit && preferredVisitSlot ? { preferredVisitSlot } : {}),
          });
            if (data.paid || data.pending) { if (data.paid) setPaymentConfirmed(true); setNotice(data.paid ? say('Payment already received.', 'கட்டணம் ஏற்கனவே பெறப்பட்டது.') : say('Payment is pending. Do not pay again.', 'கட்டணம் நிலுவையில் உள்ளது. மீண்டும் செலுத்த வேண்டாம்.')); locked.current = false; setBusy(false); return; }
            if (!window.Razorpay) throw new Error('Checkout unavailable.');
            const checkout = new window.Razorpay({ key: data.key_id, order_id: data.order_id, amount: 5000, currency: 'INR', name: 'DTH Tamizhan', description: ticket.ticketNo,
              handler: (value: Record<string, string>) => void verify({ ...value, ticketId: ticket.id }), modal: { ondismiss: () => { locked.current = false; setBusy(false); setNotice(say('Checkout closed. Resume from My Support Requests.', 'கட்டணப் பக்கம் மூடப்பட்டது. எனது ஆதரவுக் கோரிக்கைகளில் தொடரவும்.')); } } }); checkout.open();
          } catch (e) { setError(e instanceof Error ? e.message : 'Checkout unavailable.'); locked.current = false; setBusy(false); }
        }}>{say('Let us do it for ₹50', 'நாங்கள் பதிவு செய்ய ₹50')}</button>
        <p className="text-xs text-muted">{say('Secure payment via Razorpay.', 'Razorpay மூலம் பாதுகாப்பான கட்டணம்.')}</p>
      </> : <p>{say('Track updates in My Support Requests.', 'எனது ஆதரவுக் கோரிக்கைகளில் நிலையைப் பார்க்கலாம்.')}</p>}
      {payment && <button className="admin-primary" disabled={busy} onClick={() => void verify(payment)}>{say('Retry verification', 'மீண்டும் சரிபார்க்கவும்')}</button>}
      {!paymentConfirmed && !payment && !ticket.payment.paidAt && ['open', 'in_progress', 'pending_payment', 'expired'].includes(ticket.status) && <button type="button" className="admin-quiet w-full min-h-11" disabled={busy} onClick={() => void cancel()}>{say('Cancel request', 'கோரிக்கையை ரத்து செய்')}</button>}
        <p className="text-xs text-muted">{say('Disclaimer:', 'பொறுப்புத் துறப்பு:')} {say('For free help, contact your DTH provider’s customer care directly.', 'இலவச உதவிக்கு உங்கள் DTH நிறுவனத்தின் வாடிக்கையாளர் சேவையை நேரடியாகத் தொடர்புகொள்ளவும்.')}</p>
    </section>}
    {user && supportOptions}
  </section>;
}
