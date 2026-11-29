import { useEffect, useState } from 'react';
import { defaultRewardsSettings, type RewardsSettings } from '../../lib/rewards';

const labels: Record<Exclude<keyof RewardsSettings, 'enabled'>, string> = {
  rechargeSixMonthPaise: '6-month recharge discount', rechargeTwelveMonthPaise: '12-month recharge discount',
  connectionDiscountPaise: 'New connection discount per booking', rechargeReferralPaise: 'First completed recharge referral reward',
  connectionReferralPaise: 'Completed new connection referral reward', monthlyReferralCapPaise: 'Monthly referral cap per referrer',
};
export function RewardsPanel({ getAuthHeaders }: { getAuthHeaders: () => Promise<Record<string, string>> }) {
  const [settings, setSettings] = useState(defaultRewardsSettings); const [rows, setRows] = useState<any[]>([]);
  const [next, setNext] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [notice, setNotice] = useState(''); const [ready, setReady] = useState(false);
  const [account, setAccount] = useState(''); const [customerWallet, setCustomerWallet] = useState<any>(null);
  const [adjustment, setAdjustment] = useState({ type: 'credit', amount: '', reason: '', key: crypto.randomUUID() });
  async function lookupWallet(cursor?: string) {
    const data = await request(`/wallet?account=${encodeURIComponent(account)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
    setCustomerWallet((previous: any) => cursor && previous?.customer.uid === data.customer.uid ? { ...data, wallet: { ...data.wallet, entries: [...previous.wallet.entries, ...data.wallet.entries] } } : data);
  }
  async function request(path = '', body?: unknown) {
    const response = await fetch(`/api/admin/rewards${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { ...await getAuthHeaders(), 'Content-Type': 'application/json' }, cache: 'no-store', body: body === undefined ? undefined : JSON.stringify(body) });
    const data = await response.json(); if (!response.ok || !data.success) throw new Error(data.error || 'Rewards could not be loaded.'); return data;
  }
  async function load(cursor?: string) {
    setBusy(true);
    try { const data = await request(cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''); if (!cursor) setSettings(data.settings); setRows(previous => cursor ? [...previous, ...data.referrals] : data.referrals); setNext(data.nextCursor); setReady(true); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Please retry.'); } finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, []);
  return <section className="rewards-admin admin-tab space-y-4">
    <header className="flex items-center justify-between gap-4"><div><h3>Rewards &amp; Discounts</h3><p>Set instant discounts and referral rewards. Changes apply to new quotes and future reward credits.</p></div><button type="button" disabled={busy} onClick={() => void load()}>Refresh</button></header>
    {notice && <p role="status">{notice}</p>}
    <form className="account-card" onSubmit={async e => { e.preventDefault(); setBusy(true); try { const data = await request('/settings', settings); setSettings(data.settings); setNotice('Reward settings saved.'); } catch (error) { setNotice(error instanceof Error ? error.message : 'Save failed.'); } finally { setBusy(false); } }}>
      <fieldset disabled={busy || !ready}><label className="connection-check"><input type="checkbox" checked={settings.enabled} onChange={e => setSettings(current => ({ ...current, enabled: e.target.checked }))} />Enable discounts and referral rewards</label>
      <div className="rewards-settings-grid">{Object.entries(labels).map(([key, label]) => <label key={key}>{label} (₹)<input required type="number" min="0" max={key === 'monthlyReferralCapPaise' ? '100000' : '1000'} step="0.01" value={settings[key as keyof typeof labels] / 100} onChange={e => setSettings(current => ({ ...current, [key]: Math.round(Number(e.target.value) * 100) }))} /></label>)}</div>
      <p>Credits expire after 15 months. No cash withdrawals. Each verified phone can qualify once for recharge and once for a connection. Test orders do not earn rewards.</p>
      <button className="admin-primary" type="submit">Save settings</button></fieldset>
    </form>
    <section className="account-card"><h3>Customer wallet</h3>
      <form className="rewards-settings-grid" onSubmit={async e => { e.preventDefault(); setBusy(true); setCustomerWallet(null); try { await lookupWallet(); } catch (error) { setNotice(error instanceof Error ? error.message : 'Lookup failed.'); } finally { setBusy(false); } }}><label>Customer email or UID<input required value={account} onChange={e => { setAccount(e.target.value); setCustomerWallet(null); }} /></label><button className="admin-primary" disabled={busy}>View wallet</button></form>
      {customerWallet && <><p><strong>{customerWallet.customer.displayName || customerWallet.customer.email || customerWallet.customer.uid}</strong> · Available: ₹{(customerWallet.wallet.balancePaise / 100).toFixed(2)}</p>
        <form onSubmit={async e => { e.preventDefault(); setBusy(true); try { await request('/wallet/adjust', { uid: customerWallet.customer.uid, type: adjustment.type, amountPaise: Math.round(Number(adjustment.amount) * 100), reason: adjustment.reason, idempotencyKey: adjustment.key }); setAdjustment({ type: 'credit', amount: '', reason: '', key: crypto.randomUUID() }); await lookupWallet(); setNotice('Wallet adjustment recorded in the ledger.'); } catch (error) { setNotice(error instanceof Error ? error.message : 'Adjustment failed.'); } finally { setBusy(false); } }}><fieldset disabled={busy}><div className="rewards-settings-grid"><label>Action<select value={adjustment.type} onChange={e => setAdjustment(current => ({ ...current, type: e.target.value, key: crypto.randomUUID() }))}><option value="credit">Add credit</option><option value="debit">Deduct credit</option></select></label><label>Amount (₹)<input required type="number" min="0.01" max="100000" step="0.01" value={adjustment.amount} onChange={e => setAdjustment(current => ({ ...current, amount: e.target.value, key: crypto.randomUUID() }))} /></label><label>Reason<input required minLength={5} maxLength={160} value={adjustment.reason} onChange={e => setAdjustment(current => ({ ...current, reason: e.target.value, key: crypto.randomUUID() }))} /></label></div><button className="admin-primary">Record adjustment</button></fieldset></form>
        <p>Every adjustment creates a ledger entry. Balances cannot be overwritten.</p><div className="overflow-x-auto"><table><thead><tr><th>Date</th><th>Reason</th><th>Amount</th><th>Balance</th></tr></thead><tbody>{customerWallet.wallet.entries.map((entry: any) => <tr key={entry.id}><td>{new Date(entry.createdAt).toLocaleString('en-IN')}</td><td>{entry.reason}<small>{entry.reference}</small></td><td>{entry.type === 'credit' ? '+' : '−'}₹{(entry.amountPaise / 100).toFixed(2)}</td><td>₹{(entry.balanceAfterPaise / 100).toFixed(2)}</td></tr>)}</tbody></table></div>{customerWallet.wallet.nextCursor && <button type="button" disabled={busy} onClick={async () => { setBusy(true); try { await lookupWallet(customerWallet.wallet.nextCursor); } catch { setNotice('History could not be loaded.'); } finally { setBusy(false); } }}>Load more history</button>}</>}
    </section>
    <section className="account-card"><h3>Referral activity</h3><p>Pending rewards are credited after service completion. If a phone needs verification or the monthly cap was reached, retry once the requirement is met.</p>
      {!rows.length && <p>{busy ? 'Loading…' : 'No referrals yet.'}</p>}
      <div className="overflow-x-auto"><table className="w-full"><thead><tr><th>Customer UID</th><th>Referrer UID</th><th>Recharge reward</th><th>Connection reward</th><th>Joined</th></tr></thead><tbody>{rows.map(row => <tr key={row.uid}><td>{row.uid}</td><td>{row.referrerUid}<small>{row.code}</small></td>{(['recharge', 'connection'] as const).map(kind => <td key={kind}><span>{String(row[kind]).replaceAll('_', ' ')}</span>{row[`${kind}AmountPaise`] && <small>₹{(row[`${kind}AmountPaise`] / 100).toFixed(2)}</small>}{['awaiting_phone', 'awaiting_account', 'awaiting_wallet', 'monthly_cap'].includes(row[kind]) && <button type="button" disabled={busy} onClick={async () => { setBusy(true); try { await request('/retry', { uid: row.uid, kind }); await load(); setNotice('Referral eligibility checked.'); } catch (error) { setNotice(error instanceof Error ? error.message : 'Retry failed.'); } finally { setBusy(false); } }}>Check &amp; retry</button>}</td>)}<td>{new Date(row.createdAt).toLocaleDateString('en-IN')}</td></tr>)}</tbody></table></div>
      {next && <button type="button" disabled={busy} onClick={() => void load(next)}>Load more referrals</button>}
    </section>
  </section>;
}
