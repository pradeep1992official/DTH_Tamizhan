import { clientRechargeEnabled } from '../lib/rechargeFeature';
import { WalletCard } from './WalletCard';
import { ReferralCard } from './ReferralCard';
import { CalendarCheck, Lifebuoy, ClockCounterClockwise, Television, CaretRight, Wallet, LogOut } from '../lib/icons';
import { translations } from '../lib/translations';
import React, { useEffect, useState } from 'react';
import { paymentAuthHeaders } from '../lib/paymentAuth';
import { localizeCustomerError } from '../lib/customerMessages';
import { Link } from 'react-router-dom';
import type { DthConnection, Language, UserProfile } from '../types';
import { AccountShopAddresses } from './shop/AccountShopAddresses';
import { InstallApp } from './InstallApp';

interface AccountPageProps {
  user: UserProfile | null;
  recharge?: boolean;
  hasPastRecharges?: boolean;
  currentLang: Language;
  connections?: DthConnection[];
  onOpenAuth: () => void;
  onSignOut?: () => void;
  onUpdateProfile?: (updates: Pick<UserProfile, 'displayName' | 'phoneNumber'>) => Promise<void>;
}

export function AccountPage({ recharge = clientRechargeEnabled(), hasPastRecharges = false, user, currentLang, connections = [], onOpenAuth, onSignOut, onUpdateProfile }: AccountPageProps) {
  const t = translations[currentLang];
  const ta = currentLang === 'ta';
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedProfile, setSavedProfile] = useState(false);
  const [failedPhoto, setFailedPhoto] = useState<string>();
  const [totals, setTotals] = useState<{ uid: string; bookings: number; tickets: number } | null>(null);
  const [walletBalance, setWalletBalance] = useState<{ uid: string; amount: number } | null>(null);
  useEffect(() => {
    if (!user?.uid) return;
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const response = await fetch('/api/account/summary', { headers: await paymentAuthHeaders(), cache: 'no-store', signal: controller.signal });
        const data = await response.json();
        if (response.ok && data.success && !controller.signal.aborted) setTotals({ uid: user.uid, bookings: data.bookings, tickets: data.tickets });
      } catch { /* Keep unknown totals distinct from zero. */ }
    };
    void refresh();
    window.addEventListener('focus', refresh);
    return () => { controller.abort(); window.removeEventListener('focus', refresh); };
  }, [user?.uid]);
  const accountTotals = totals?.uid === user?.uid ? totals : null;
  const saveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!onUpdateProfile || saving) return;
    if (name.trim().length < 2) { setError(t.uiNameMustBeAtLeast2Characters); return; }
    setSaving(true);
    setError(null);
    try {
      await onUpdateProfile({ displayName: name.trim(), phoneNumber: phone.trim() || undefined });
      setEditing(false);
      setSavedProfile(true);
    } catch (err) {
      setError(localizeCustomerError(err instanceof Error ? err.message : t.uiUnableToSaveProfilePleaseTryAgain, currentLang));
    } finally { setSaving(false); }
  };
  const copy = ta ? {
    intro: 'உங்கள் விவரங்கள், எனது இணைப்புகள் மற்றும் ரீசார்ஜ் வசதிகள் ஒரே இடத்தில்.',
    profile: 'சுயவிவர அமைப்புகள்', name: 'பெயர்', email: 'மின்னஞ்சல்', phone: 'கைபேசி எண்',
    missing: 'சேர்க்கப்படவில்லை', boxes: 'எனது இணைப்புகள்', manage: 'இணைப்புகளை நிர்வகிக்க',
    empty: 'இணைப்புகள் எதுவும் சேர்க்கப்படவில்லை.', emptyHelp: 'விரைவாக ரீசார்ஜ் செய்ய உங்கள் DTH இணைப்பைச் சேர்க்கவும்.',
    help: 'உதவி தேவையா?', helpText: 'ரீசார்ஜ் அல்லது கட்டணக் கேள்விகளுக்கு உதவியை அணுகவும்.',
    contact: 'எங்களைத் தொடர்புகொள்ளுங்கள்', privacy: 'தனியுரிமைக் கொள்கை',
    guest: 'உங்கள் DTH இணைப்புகளை ஒரே இடத்தில் நிர்வகிக்கவும்',
    guestHelp: 'உள்நுழைந்து எனது இணைப்புகளை நிர்வகிக்கவும்; ஒவ்வொரு முறையும் சந்தாதாரர் எண்ணை உள்ளிடாமல் ரீசார்ஜ் செய்யவும்.',
    guestBrowse: 'பேக்குகளைப் பார்க்க உள்நுழையத் தேவையில்லை.', signedIn: 'உள்நுழைந்துள்ளீர்கள்',
  } : {
    intro: 'Your details, My Connections and recharge shortcuts, all in one place.',
    profile: 'Profile Settings', name: 'Name', email: 'Email address', phone: 'Mobile number',
    missing: 'Not provided', boxes: 'My Connections', manage: 'Manage connections',
    empty: 'No connections added yet', emptyHelp: 'Add a DTH connection to recharge faster.',
    help: 'Need a hand?', helpText: 'Get help with a recharge or payment question.',
    contact: 'Contact Us', privacy: 'Privacy policy',
    guest: 'Keep your DTH connections together',
    guestHelp: 'Sign in to manage My Connections and recharge without re-entering your subscriber ID.',
    guestBrowse: 'You can browse Recharge Packs without signing in.', signedIn: 'Signed in',
  };
  const saved = user ? connections.filter(connection => connection.user_id === user.uid) : [];
  const displayName = user?.displayName || user?.email || t.uiYourAccount;

  return <section className="account-page">
    <header className="account-heading">
      <div><h1>{t.uiYourAccount}</h1><p>{recharge ? copy.intro : t.launchAccountIntro}</p></div>
    </header>
    <div className="account-actions"><InstallApp lang={currentLang} role="customer" /></div>
    {user ? <div className="account-grid">
      <div className="account-secondary account-activity">
        <section className="account-card account-shortcuts">
          <h2>{ta ? 'எனது சேவைகள்' : 'My services'}</h2>
          <p>{ta ? 'உங்கள் இணைப்புகள், ரீசார்ஜ் விவரங்கள், முன்பதிவுகள் மற்றும் உதவி கோரிக்கைகள் ஒரே இடத்தில்.' : 'My Connections, Recharge History, bookings and support requests in one place.'}</p>
          <nav className="account-service-links" aria-label={ta ? 'எனது சேவைகள்' : 'My services'}>
            {[
              { to: '/connections', icon: Television, label: ta ? 'எனது இணைப்புகள்' : 'My Connections', hint: ta ? 'DTH இணைப்புகளை நிர்வகிக்கவும்' : 'Manage your DTH connections', visible: recharge, count: saved.length },
              { to: '/history', icon: ClockCounterClockwise, label: ta ? 'ரீசார்ஜ் விவரங்கள்' : 'Recharge History', hint: ta ? 'கட்டண நிலை மற்றும் ரசீதுகள்' : 'Payment status and recharge receipts', visible: recharge },
              { to: '/account/bookings', icon: CalendarCheck, label: ta ? 'எனது முன்பதிவுகள்' : 'My Bookings', hint: ta ? 'புதிய இணைப்பு நிலை மற்றும் விவரங்கள்' : 'Track new connections and booking details', visible: true },
              { to: '/my-tickets', icon: Lifebuoy, label: ta ? 'எனது ஆதரவுக் கோரிக்கைகள்' : 'My Support Requests', hint: ta ? 'உதவி மற்றும் சேவை கோரிக்கைகள்' : 'Follow your support and service requests', visible: true },
            ].filter(item => item.visible).map(({ to, icon: Icon, label, hint, count }) => <Link key={to} to={to} className="account-service-link">
              <span className="account-service-icon"><Icon size={22} aria-hidden="true" /></span>
              <span className="account-service-copy"><strong>{label}</strong><small>{hint}</small></span>
              {(count !== undefined || to === '/account/bookings' || to === '/my-tickets') && <span className="account-count">{count ?? (to === '/account/bookings' ? accountTotals?.bookings : accountTotals?.tickets) ?? '—'}</span>}
              <CaretRight size={18} aria-hidden="true" />
            </Link>)}
          </nav>
          <details className="account-wallet-details">
            <summary className="account-service-link">
              <span className="account-service-icon"><Wallet size={22} aria-hidden="true" /></span>
              <span className="account-service-copy"><strong>{ta ? 'எனது வாலட்' : 'My Wallet'}</strong><small>{ta ? 'இருப்பு மற்றும் பரிவர்த்தனை வரலாறு' : 'View your balance and transaction history'}</small></span>
              <span className="account-count account-wallet-amount">{walletBalance?.uid === user.uid ? new Intl.NumberFormat(ta ? 'ta-IN' : 'en-IN', { style: 'currency', currency: 'INR' }).format(walletBalance.amount / 100) : '—'}</span>
              <CaretRight size={18} aria-hidden="true" />
            </summary>
            <WalletCard key={user.uid} uid={user.uid} currentLang={currentLang} onBalanceChange={amount => setWalletBalance({ uid: user.uid, amount })} />
          </details>
        </section>
        <ReferralCard key={user.uid} uid={user.uid} lang={currentLang} />
        {recharge && <div className="account-actions"><Link className="account-text-link" to="/recharge">{t.navRecharge}<span aria-hidden="true"> &rarr;</span></Link></div>}
        <section className="account-card account-help">
          <h2>{copy.help}</h2><p>{recharge ? copy.helpText : t.launchSupport}</p>
          <div className="account-actions flex-wrap">
            <Link className="account-text-link" to="/help"><span className="link-label">{ta ? 'உதவி பெறுக' : 'Get help'}</span> <span className="link-arrow" aria-hidden="true">&rarr;</span></Link>
          </div>
        </section>
      </div>
      <div className="account-secondary account-settings">
        <AccountShopAddresses lang={currentLang} />
        <section className="account-card account-profile">
          <div className="account-identity">
            <span className="account-avatar" aria-hidden="true">
              {user.photoURL && user.photoURL !== failedPhoto
                ? <img src={user.photoURL} alt="" referrerPolicy="no-referrer" onError={() => setFailedPhoto(user.photoURL)}/>
                : Array.from(displayName)[0]?.toLocaleUpperCase()}
            </span>
            <div><p className="account-eyebrow">{copy.signedIn}</p><h2>{displayName}</h2></div>
          </div>
          <div className="account-card-heading"><h3>{copy.profile}</h3>
            {!editing && onUpdateProfile && <button type="button" className="account-text-link" onClick={() => {
              setName(user.displayName || ''); setPhone(user.phoneNumber || ''); setError(null); setSavedProfile(false); setEditing(true);
            }}>{t.editProfile}</button>}
          </div>
          {editing ? <form className="account-edit-form" onSubmit={saveProfile}>
            <label htmlFor="account-name">{copy.name}</label>
            <input id="account-name" autoFocus autoComplete="name" required minLength={2} maxLength={100} value={name} onChange={event => setName(event.target.value)} disabled={saving} />
            <label htmlFor="account-phone">{copy.phone}</label>
            <input id="account-phone" type="tel" autoComplete="tel" maxLength={20} value={phone} onChange={event => setPhone(event.target.value)} disabled={saving} />
            <p>{copy.email}: {user.email || copy.missing}</p>
            {error && <p role="alert" className="text-error">{error}</p>}
            <div className="account-actions"><button type="submit" className="account-primary" disabled={saving}>{saving ? t.uiSaving : t.save}</button>
              <button type="button" className="account-signout" disabled={saving} onClick={() => setEditing(false)}>{t.cancel}</button></div>
          </form> : <dl>{[[copy.name, user.displayName], [copy.email, user.email], [copy.phone, user.phoneNumber]].map(([label, value]) =>
            <div key={label}><dt>{label}</dt><dd>{value || copy.missing}</dd></div>
          )}</dl>}
          {savedProfile && <p role="status">{ta ? 'சுயவிவரம் சேமிக்கப்பட்டது.' : 'Profile saved.'}</p>}
        </section>
        <section className="account-card"><h2>{ta ? 'உள்நுழைவு அமைப்புகள்' : 'Sign-in Settings'}</h2><p className="text-sm text-muted mt-2 mb-4">{ta ? 'இதே கணக்கில் மின்னஞ்சல் கடவுச்சொல் அல்லது சரிபார்த்த தொலைபேசி எண்ணைச் சேர்க்கவும்.' : 'Add email/password or a verified phone number to this account, keeping your DTH connections and history together.'}</p><button type="button" className="account-primary" onClick={onOpenAuth}>{ta ? 'உள்நுழைவு முறைகளை நிர்வகிக்கவும்' : 'Manage sign-in methods'}</button></section>
        {onSignOut && <button type="button" className="account-signout account-logout" onClick={onSignOut}><LogOut size={18} aria-hidden="true" />{t.signOut}</button>}
      </div>
    </div> : <section className="account-card account-guest">
      <h2>{recharge ? copy.guest : t.launchGuest}</h2><p>{recharge ? copy.guestHelp : t.launchGuestHint}</p>
      <div className="account-actions"><button type="button" className="account-primary" onClick={onOpenAuth}>{t.uiSignIn}</button><Link className="account-text-link" to={recharge ? "/plans" : "/new-connection"}><span className="link-label">{recharge ? t.navPlans : t.launchCTA}</span> <span className="link-arrow" aria-hidden="true">&rarr;</span></Link></div>
      <p className="account-guest-note">{recharge ? copy.guestBrowse : t.launchFooter}</p>
    </section>}
  </section>;
}
