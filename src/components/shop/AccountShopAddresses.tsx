import { useEffect, useState, type FormEvent } from 'react';
import type { Language } from '../../types';
import { savedShopAddressSchema, type SavedShopAddress } from '../../lib/shop';
import { MapPin, PencilSimple, Phone } from '../../lib/icons';
import { shopCall } from './ShopPage';

const fields = [
  { key: 'name', en: 'Full name', ta: 'முழுப் பெயர்', max: 100 },
  { key: 'phone', en: 'Mobile number', ta: 'மொபைல் எண்', max: 10, numeric: true },
  { key: 'address', en: 'Complete address', ta: 'முழு முகவரி', max: 500 },
  { key: 'city', en: 'City', ta: 'நகரம்', max: 80 },
  { key: 'state', en: 'State', ta: 'மாநிலம்', max: 80 },
  { key: 'pincode', en: 'PIN code', ta: 'அஞ்சல் குறியீடு', max: 6, numeric: true },
] as const;

export function AccountShopAddresses({ lang }: { lang: Language }) {
  const [addresses, setAddresses] = useState<SavedShopAddress[] | null>(null);
  const [editing, setEditing] = useState<SavedShopAddress | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const t = (en: string, ta: string) => lang === 'ta' ? ta : en;

  useEffect(() => {
    let active = true;
    shopCall<{ addresses: SavedShopAddress[] }>('/api/shop/addresses').then(result => {
      if (active) setAddresses(result.addresses);
    }).catch(() => {
      if (active) setError(lang === 'ta' ? 'சேமித்த முகவரிகளை ஏற்ற முடியவில்லை.' : 'Could not load saved addresses.');
    });
    return () => { active = false; };
  }, [lang]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || saving) return;
    const { id, ...fields } = editing;
    const parsed = savedShopAddressSchema.safeParse(fields);
    if (!parsed.success) {
      setError(t('Check the delivery address, mobile number and PIN code.', 'டெலிவரி முகவரி, மொபைல் எண் மற்றும் அஞ்சல் குறியீட்டைச் சரிபார்க்கவும்.'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      const result = await shopCall<{ addresses: SavedShopAddress[] }>('/api/shop/addresses/' + id, 'PUT', parsed.data);
      setAddresses(result.addresses);
      setEditing(null);
      setMessage(t('Delivery address updated.', 'டெலிவரி முகவரி புதுப்பிக்கப்பட்டது.'));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return <section className="account-card account-addresses">
    <h2>{t('Saved delivery addresses', 'சேமித்த டெலிவரி முகவரிகள்')}</h2>
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {!addresses && !error && <p role="status">{t('Loading saved addresses…', 'சேமித்த முகவரிகள் ஏற்றப்படுகின்றன…')}</p>}
    {addresses?.length === 0 && <p>{t('You can save a delivery address at shop checkout.', 'கடையில் பணம் செலுத்தும்போது டெலிவரி முகவரியைச் சேமிக்கலாம்.')}</p>}
    <div className="account-address-list">
    {addresses?.map(address => editing?.id === address.id ? <form key={address.id} className="account-edit-form account-address-entry" onSubmit={save}>
      <label>{t('Address label (optional)', 'முகவரிப் பெயர் (விருப்பம்)')}
        <input maxLength={40} value={editing.label??''} onChange={event=>setEditing({...editing,label:event.target.value})}
          placeholder={t('Home Address or Workplace', 'வீடு அல்லது பணியிடம்')}/>
      </label>
      {fields.map(field => <label key={field.key}>
        {t(field.en, field.ta)}
        <input required maxLength={field.max} inputMode={'numeric' in field ? 'numeric' : undefined} value={editing[field.key]}
          onChange={event => setEditing({ ...editing, [field.key]: event.target.value })}/>
      </label>)}
      <button className="account-primary" disabled={saving}>{t('Save address', 'முகவரியைச் சேமி')}</button>
      <button type="button" className="account-text-link" disabled={saving} onClick={() => { setEditing(null); setError(''); }}>
        {t('Cancel', 'ரத்து செய்')}
      </button>
    </form> : <article key={address.id} className="account-address-entry">
      <div className="account-address-heading">
        <span className="account-address-icon"><MapPin size={18} aria-hidden="true"/></span>
        <h3>{address.label||address.name}</h3>
        <button type="button" className="account-address-edit" disabled={saving}
          aria-label={t('Edit address: ', 'முகவரியைத் திருத்து: ')+(address.label||address.name)}
          onClick={() => { setEditing(address); setError(''); setMessage(''); }}>
          <PencilSimple size={16} aria-hidden="true"/>{t('Edit', 'திருத்து')}
        </button>
      </div>
      <address className="account-address-contact">
        {address.label&&<strong>{address.name}</strong>}
        <span>{address.address}</span>
        <span>{address.city}, {address.state} {address.pincode}</span>
        <a href={`tel:+91${address.phone}`}><Phone size={15} aria-hidden="true"/>{address.phone}</a>
      </address>
    </article>)}
    </div>
  </section>;
}
