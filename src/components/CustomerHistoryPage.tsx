import { clientRechargeEnabled } from '../lib/rechargeFeature';
import { translations } from '../lib/translations';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Language, UserProfile } from '../types';
import type { customerHistory } from '../../server/models/customerHistory';
import { auth } from '../lib/firebase';
import { paymentAuthHeaders } from '../lib/paymentAuth';
import { formatPrice } from '../lib/catalog';
import { paymentMethodLabel } from '../lib/customerMessages';
import { AlertCircle, CheckCircle2, Clock, Download, RefreshCw, ChevronDown, Lifebuoy } from '../lib/icons';
import { combineCustomerHistoryTransactions, type HistoryTransaction } from '../lib/customerHistoryTransactions';
import type { PreviousRecharge } from '../lib/rechargeRecommendations';
import './CustomerHistoryPage.css';

type History = ReturnType<typeof customerHistory> & { nextCursor?: string | null };
const operatorNames: Record<string, string> = { airtel_dth: 'Airtel Digital TV', sun_direct: 'Sun Direct', tata_play: 'Tata Play', dish_tv: 'Dish TV', d2h: 'D2H' };
type StatusTone = 'success' | 'pending' | 'failed' | 'neutral';
function TransactionStatus({ label, tone }: { label: string; tone: StatusTone }) {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'failed' ? AlertCircle : Clock;
  return <li className={`customer-history-transaction-status is-${tone}`}><Icon size={18} aria-hidden="true" /><span>{label}</span></li>;
}
export function CustomerHistoryPage({ user, currentLang, onOpenAuth }: { user: UserProfile | null; currentLang: Language; onOpenAuth: () => void }) {
  const recharge = clientRechargeEnabled();
  const [state, setState] = useState<{ uid: string; data: History } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [box, setBox] = useState('all');
  const [filter, setFilter] = useState('all');
  const [downloading, setDownloading] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const text = (en: string, ta: string) => currentLang === 'ta' ? ta : en;
  const paymentOutcome = (value: string) => value === 'paid'
    ? { label: text('Payment successful', 'கட்டணம் வெற்றிகரமாக செலுத்தப்பட்டது'), tone: 'success' as const }
    : value === 'initiated'
      ? { label: text('Payment pending', 'கட்டணம் நிலுவையில் உள்ளது'), tone: 'pending' as const }
      : value === 'failed'
        ? { label: text('Payment failed', 'கட்டணம் தோல்வியடைந்தது'), tone: 'failed' as const }
        : value === 'refunded'
          ? { label: text('Payment refunded', 'கட்டணம் திருப்பிச் செலுத்தப்பட்டது'), tone: 'neutral' as const }
          : { label: text('Payment status unavailable', 'கட்டண நிலை கிடைக்கவில்லை'), tone: 'neutral' as const };
  const rechargeOutcome = (value?: string) => value === 'completed'
    ? { label: text('Recharge completed', 'ரீசார்ஜ் முடிந்தது'), tone: 'success' as const }
    : value === 'pending' || value === 'processing'
      ? { label: text('Recharge pending', 'ரீசார்ஜ் நிலுவையில் உள்ளது'), tone: 'pending' as const }
      : value === 'failed'
        ? { label: text('Recharge failed', 'ரீசார்ஜ் தோல்வியடைந்தது'), tone: 'failed' as const }
        : { label: text('Recharge status unavailable', 'ரீசார்ஜ் நிலை கிடைக்கவில்லை'), tone: 'neutral' as const };
  useEffect(() => {
    setState(null); setError(''); setBox('all'); setFilter('all'); setDownloading('');
    if (!user) { setLoading(false); return; }
    let active = true;
    const controller = new AbortController(); setLoading(true);
    (async () => {
      try {
        await auth?.authStateReady?.();
        if (auth?.currentUser?.uid !== user.uid) throw new Error('Please sign in again.');
        const response = await fetch('/api/my/history', { headers: await paymentAuthHeaders(), signal: controller.signal, cache: 'no-store' });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.error || 'Unable to load your history.');
        if (active && auth?.currentUser?.uid === user.uid) setState({ uid: user.uid, data: result });
      } catch (e) { if (active) setError(e instanceof Error ? e.message : 'Unable to load your history.'); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; controller.abort(); };
  }, [user?.uid, refresh]);
  const data = user && state?.uid === user.uid ? state.data : null;
  async function loadMore() {
    if (!user || !data?.nextCursor || loadingMore) return;
    const uid = user.uid; const cursor = data.nextCursor; setLoadingMore(true); setError('');
    try {
      const response = await fetch(`/api/my/history?cursor=${encodeURIComponent(cursor)}`, { headers: await paymentAuthHeaders() });
      const result = await response.json(); if (!response.ok || !result.success) throw new Error(result.error || 'Unable to load more history.');
      if (auth?.currentUser?.uid !== uid) return;
      setState(old => !old || old.uid !== uid || old.data.nextCursor !== cursor ? old : ({ uid, data: { ...result,
        orders: [...old.data.orders, ...result.orders], payments: [...old.data.payments, ...result.payments] } }));
    } catch (error) { if (auth?.currentUser?.uid === uid) setError(error instanceof Error ? error.message : 'Unable to load more history.'); }
    finally { setLoadingMore(false); }
  }
  const date = (value: string) => new Date(value).toLocaleString(currentLang === 'ta' ? 'ta-IN' : 'en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
  const boxKey = (item: { operator: string; smartCardNumber: string }) => `${item.operator}:${item.smartCardNumber}`;
  const transactions = data ? combineCustomerHistoryTransactions(data.orders, data.payments) : [];
  const boxes = Array.from(new Map(transactions.filter(item => item.smartCardNumber).map(item => [boxKey(item), item])).values());
  const matchesFilter = (item: HistoryTransaction) => filter === 'all' ||
    (filter === 'pending' ? ['pending', 'processing'].includes(item.rechargeStatus || '') || item.paymentStatus === 'initiated' :
      filter === 'completed' ? item.rechargeStatus === 'completed' :
        item.rechargeStatus === 'failed' || item.paymentStatus === 'failed');
  const visibleTransactions = transactions.filter(item => (box === 'all' || boxKey(item) === box) && matchesFilter(item));
  async function download(paymentId: string) {
    if (downloading || !user) return;
    const uid = user.uid; setDownloading(paymentId); setError('');
    try {
      if (auth?.currentUser?.uid !== uid) throw new Error('Please sign in again.');
      const response = await fetch(`/api/my/payments/${encodeURIComponent(paymentId)}/receipt`, { headers: await paymentAuthHeaders() });
      if (!response.ok) { const result = await response.json(); throw new Error(result.error || 'Could not download receipt.'); }
      const blob = await response.blob(); if (auth?.currentUser?.uid !== uid) return;
      const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
      anchor.href = url; anchor.download = `DTH-Tamizhan-${paymentId.replace(/[^a-zA-Z0-9_-]/g, '')}.pdf`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) { if (auth?.currentUser?.uid === uid) setError(e instanceof Error ? e.message : 'Could not download receipt.'); }
    finally { setDownloading(''); }
  }
  return <section className="customer-history-page">
    {!recharge && <p>{currentLang === 'ta' ? 'ஏற்கனவே செலுத்திய கட்டணம் உறுதிப்படுத்தப்படவில்லை என்றால் புதுப்பிக்கவும். மீண்டும் செலுத்த வேண்டாம்; குறிப்பெண்ணுடன் உதவியைத் தொடர்புகொள்ளவும்.' : 'If an existing payment is not confirmed yet, use Refresh. Do not pay again; contact support with its reference.'} <Link to="/help">{currentLang === 'ta' ? 'உதவி' : 'Contact support'}</Link></p>}
    {!recharge && <p role="status">{translations[currentLang].launchHistoryNotice}</p>}<header className="customer-history-heading"><div><h1>{text('Recharge History', 'ரீசார்ஜ் விவரங்கள்')}</h1><p>{text('Track recharges and payments across all your DTH connections.', 'உங்கள் DTH இணைப்புகளின் ரீசார்ஜ் மற்றும் கட்டண விவரங்களைப் பார்க்கவும்.')}</p></div>{user && <button type="button" disabled={loading} onClick={() => setRefresh(value => value + 1)}><RefreshCw size={17} />{text('Refresh', 'புதுப்பிக்கவும்')}</button>}</header>
    {!user ? <div className="customer-history-empty"><Clock size={30} /><h2>{text('Sign in to view your history', 'வரலாற்றைப் பார்க்க உள்நுழையவும்')}</h2><p>{text('Use the same account you used for payment.', 'கட்டணம் செலுத்திய அதே கணக்கில் உள்நுழையவும்.')}</p><button className="account-primary" type="button" onClick={onOpenAuth}>{text('Sign in', 'உள்நுழையவும்')}</button></div> : <>
      {error && <div role="alert" className="customer-history-error"><p>{error}</p><button type="button" onClick={() => setRefresh(value => value + 1)}>{text('Try again', 'மீண்டும் முயற்சிக்கவும்')}</button></div>}
      {loading && <p role="status">{text('Loading your history…', 'வரலாறு ஏற்றப்படுகிறது…')}</p>}
      {data && <>
        <div className="customer-history-filters"><label>{text('Connection', 'இணைப்பு')}<select value={box} onChange={event => setBox(event.target.value)}><option value="all">{text('All boxes', 'அனைத்து பாக்ஸ்கள்')}</option>{boxes.map(item => <option key={boxKey(item)} value={boxKey(item)}>{operatorNames[item.operator] || item.operator} / {item.smartCardNumber}</option>)}</select></label><label>{text('Status', 'நிலை')}<select value={filter} onChange={event => setFilter(event.target.value)}><option value="all">{text('All statuses', 'அனைத்து நிலைகள்')}</option><option value="pending">{text('Pending', 'நிலுவையில் உள்ளது')}</option><option value="completed">{text('Recharge completed', 'ரீசார்ஜ் முடிந்தது')}</option><option value="failed">{text('Failed', 'தோல்வி')}</option></select></label></div>
        <section aria-label={text('Recharge and payment activity', 'ரீசார்ஜ் மற்றும் கட்டண விவரங்கள்')} className="customer-history-transactions">
          <h2>{text('Recharge and payment activity', 'ரீசார்ஜ் மற்றும் கட்டண விவரங்கள்')}</h2>
          {visibleTransactions.length ? <div className="customer-history-transaction-list">{visibleTransactions.map(transaction => {
            const payment = paymentOutcome(transaction.paymentStatus);
            const rechargeState = rechargeOutcome(transaction.rechargeStatus);
            const paymentId = transaction.payment?.status === 'paid' ? transaction.payment.id : null;
            const operatorName = operatorNames[transaction.operator] || transaction.order?.operatorName || text('Payment', 'கட்டணம்');
            const packName = transaction.packName || text('Recharge', 'ரீசார்ஜ்');
            const amount = transaction.currency === 'INR' ? formatPrice(transaction.amount, currentLang) : `${transaction.currency} ${transaction.amount}`;
            const rechargePath = operatorNames[transaction.operator] ? `/recharge?operator=${encodeURIComponent(transaction.operator)}` : '/recharge';
            const order = transaction.order;
            const previousRecharge: PreviousRecharge | undefined = order && order.rechargeStatus === 'completed' && !transaction.testMode && order.smartCardNumber
              ? { ...order, user_id: user.uid, packId: order.packId || '' }
              : undefined;
            return <article key={transaction.id} className="customer-history-transaction">
              <div className="customer-history-transaction-heading">
                <div><h3>{operatorName}</h3><time dateTime={transaction.createdAt}>{date(transaction.createdAt)}</time></div>
                <strong className="customer-history-transaction-amount">{amount}</strong>
              </div>
              <p className="customer-history-transaction-pack">{packName}</p>
              {transaction.testMode && <small className="rzp-test-note">TEST - No real money collected. No real recharge.</small>}
              <ul className="customer-history-transaction-statuses">
                <TransactionStatus label={payment.label} tone={payment.tone} />
                <TransactionStatus label={rechargeState.label} tone={rechargeState.tone} />
              </ul>
              <div className="customer-history-transaction-actions">
                {paymentId && <button type="button" disabled={!!downloading} onClick={() => void download(paymentId)} aria-label={`${text('Download receipt', 'ரசீதைப் பதிவிறக்கவும்')} ${paymentId}`}><Download size={16} />{downloading === paymentId ? text('Preparing…', 'தயாராகிறது…') : text('Receipt', 'ரசீது')}</button>}
                {previousRecharge && recharge && <Link className="customer-history-recharge-again" to={rechargePath} state={{ previousRecharge }}><RefreshCw size={16} aria-hidden="true" />{text('View recharge options', 'ரீசார்ஜ் விருப்பங்களைப் பார்க்கவும்')}</Link>}
                <Link to="/help" state={transaction.order?.rechargeStatus === 'failed' ? { ticketPrefill: { issueCategory: 'recharge_failed', orderId: transaction.order.orderId, brand: transaction.operator } } : undefined}><Lifebuoy size={16} aria-hidden="true" />{text('Help', 'உதவி')}</Link>
              </div>
              <details className="customer-history-transaction-details">
                <summary>{text('Transaction details', 'பரிவர்த்தனை விவரங்கள்')}<ChevronDown size={18} aria-hidden="true" /></summary>
                <dl>
                  {transaction.smartCardNumber && <div><dt>{text('Subscriber ID', 'சந்தாதாரர் எண்')}</dt><dd>{transaction.smartCardNumber}</dd></div>}
                  {transaction.paymentId && <div><dt>{text('Payment ID', 'கட்டண எண்')}</dt><dd>{transaction.paymentId}</dd></div>}
                  {transaction.orderId && <div><dt>{text('Order ID', 'ஆர்டர் எண்')}</dt><dd>{transaction.orderId}</dd></div>}
                  {transaction.packValidity && <div><dt>{text('Validity', 'காலம்')}</dt><dd>{transaction.packValidity}</dd></div>}
                  {transaction.paymentMethod && <div><dt>{text('Payment method', 'கட்டண முறை')}</dt><dd>{paymentMethodLabel(transaction.paymentMethod, currentLang)}</dd></div>}
                  {transaction.operatorRefId && <div><dt>{text('Operator reference', 'நிறுவன குறிப்பு எண்')}</dt><dd>{transaction.operatorRefId}</dd></div>}
                </dl>
              </details>
            </article>;
          })}</div> : <div className="customer-history-empty"><h2>{transactions.length ? text('No transactions match these filters', 'இந்த வடிப்பான்களுக்கு பரிவர்த்தனைகள் இல்லை') : text('No recharge or payment activity yet', 'ரீசார்ஜ் அல்லது கட்டண விவரங்கள் இல்லை')}</h2><p>{transactions.length ? text('Try a different connection or status.', 'வேறு இணைப்பு அல்லது நிலையைத் தேர்ந்தெடுக்கவும்.') : text('Your payments and recharge updates will appear here.', 'உங்கள் கட்டணங்கள் மற்றும் ரீசார்ஜ் நிலைகள் இங்கே காட்டப்படும்.')}</p>{recharge && <Link className="account-primary" to="/recharge">{text('Recharge now', 'இப்போது ரீசார்ஜ் செய்யவும்')}</Link>}</div>}
        </section>
        {data.nextCursor && <button type="button" className="account-primary" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore ? text('Loading…', 'ஏற்றுகிறது…') : text('Load older records', 'பழைய பதிவுகளை ஏற்றவும்')}</button>}
      </>}
    </>}
  </section>;
}
