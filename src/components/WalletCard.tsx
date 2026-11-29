import React, { useEffect, useState } from 'react';
import { ArrowClockwise, Wallet, ClockCounterClockwise } from '@phosphor-icons/react';
import { paymentAuthHeaders } from '../lib/paymentAuth';
import type { WalletPage } from '../lib/wallet';
import type { Language } from '../types';

export function WalletCard({ uid, currentLang, onBalanceChange }: { uid: string; currentLang: Language; onBalanceChange?: (balancePaise: number) => void }) {
  const ta = currentLang === 'ta';
  const [page, setPage] = useState<WalletPage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const money = (paise: number) => new Intl.NumberFormat(ta ? 'ta-IN' : 'en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100);
  async function load(cursor?: string, signal?: AbortSignal) {
    setBusy(true); setError(false);
    try {
      const response = await fetch(`/api/wallet${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, { headers: await paymentAuthHeaders(), cache: 'no-store', signal });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error('WALLET_UNAVAILABLE');
      if (!signal?.aborted) {
        setPage(previous => ({ ...data, entries: cursor && previous ? [...previous.entries, ...data.entries] : data.entries }));
        onBalanceChange?.(data.balancePaise);
      }
    } catch { if (!signal?.aborted) setError(true); }
    finally { if (!signal?.aborted) setBusy(false); }
  }
  useEffect(() => { const controller = new AbortController(); setPage(null); void load(undefined, controller.signal); return () => controller.abort(); }, [uid]);
  return <section className="account-card account-wallet" aria-busy={busy}>
    <div className="wallet-heading">
      <div className="wallet-title"><span className="wallet-symbol"><Wallet size={22} aria-hidden="true" /></span><h2>{ta ? 'எனது வாலட்' : 'My wallet'}</h2></div>
      <button type="button" className="wallet-refresh" disabled={busy} aria-label={ta ? 'வாலட்டைப் புதுப்பிக்கவும்' : 'Refresh wallet'} title={ta ? 'வாலட்டைப் புதுப்பிக்கவும்' : 'Refresh wallet'} onClick={() => void load()}><ArrowClockwise size={20} aria-hidden="true" className={busy ? 'wallet-refreshing' : undefined} /></button>
    </div>
    <div className="wallet-balance-panel">
      <p className="wallet-balance-label">{ta ? 'பயன்படுத்தக்கூடிய இருப்பு' : 'Available balance'}</p>
      <p className="wallet-balance" aria-live="polite">{page ? money(page.balancePaise) : '—'}</p>
      <p className="wallet-balance-note">{ta ? 'DTH Tamizhan ஆர்டர்களில் பயன்படுத்தலாம்' : 'Use on your DTH Tamizhan orders'}</p>
    </div>
    <p className="wallet-terms">{ta ? 'பணமாக எடுக்க முடியாது. ஒவ்வொரு கிரெடிட்டும் சேர்க்கப்பட்ட நாளிலிருந்து 15 மாதங்களில் காலாவதியாகும்.' : 'No cash withdrawals. Each credit expires 15 months after it is added.'}</p>
    <div className="wallet-history-heading"><ClockCounterClockwise size={18} aria-hidden="true" /><h3>{ta ? 'வாலட் வரலாறு' : 'Wallet history'}</h3></div>
    {error && <p role="alert">{ta ? 'வாலட்டை ஏற்ற முடியவில்லை. மீண்டும் முயல புதுப்பிப்பு பொத்தானை அழுத்தவும்.' : 'Could not update your wallet. Tap the refresh icon to try again.'}</p>}
    {busy && <p role="status">{ta ? 'ஏற்றப்படுகிறது…' : 'Loading…'}</p>}
    {page && !page.entries.length && <div className="wallet-empty"><ClockCounterClockwise size={28} aria-hidden="true" /><strong>{ta ? 'இதுவரை பரிவர்த்தனைகள் இல்லை' : 'No transactions yet'}</strong><p>{ta ? 'கிரெடிட்கள் சேர்க்கப்படும்போதும் பயன்படுத்தும்போதும் இங்கே பார்க்கலாம்.' : 'Credits you earn and spend will appear here.'}</p></div>}
    {!!page?.entries.length && <ul className="account-boxes">{page.entries.map(entry => <li key={entry.id}>
      <span><strong>{entry.type === 'expiry' ? (ta ? 'கிரெடிட் காலாவதி' : 'Credits expired') : entry.reason}</strong>
        <small>{new Date(entry.createdAt).toLocaleString(ta ? 'ta-IN' : 'en-IN')} · {entry.reference}</small>
        {entry.expiresAt && <small>{ta ? 'காலாவதி' : 'Expires'}: {new Date(entry.expiresAt).toLocaleDateString(ta ? 'ta-IN' : 'en-IN')}</small>}
      </span><span><strong>{entry.type === 'credit' ? '+' : '−'}{money(entry.amountPaise)}</strong><small>{ta ? 'இருப்பு' : 'Balance'}: {money(entry.balanceAfterPaise)}</small></span>
    </li>)}</ul>}
    {page?.nextCursor && <div className="account-actions"><button type="button" className="account-primary" disabled={busy} onClick={() => void load(page.nextCursor!)}>{ta ? 'மேலும் பார்க்க' : 'Load more'}</button></div>}
  </section>;
}
