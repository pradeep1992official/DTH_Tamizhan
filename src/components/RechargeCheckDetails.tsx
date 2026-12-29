import React from 'react';
import type { Language } from '../types';
import { rechargeLookupDetails, rechargeLookupLabels, type RechargeLookupDetails } from '../lib/dthLookup';

export function RechargeCheckDetails({ currentLang, details, signedIn, onOpenAuth }: {
  currentLang: Language; details?: RechargeLookupDetails; signedIn: boolean; onOpenAuth?: () => void;
}) {
  const ta = currentLang === 'ta';
  if (!signedIn) return onOpenAuth ? <button className="account-text-link" type="button" onClick={onOpenAuth}>
    {ta ? 'கணக்கு விவரங்களைப் பார்க்க உள்நுழையவும்' : 'Sign in to see account details'}
  </button> : null;
  const fields = Object.entries(rechargeLookupDetails(details)) as [keyof typeof rechargeLookupLabels, string][];
  if (!fields.length) return <p className="text-sm text-muted">{ta ? 'கூடுதல் கணக்கு விவரங்கள் கிடைக்கவில்லை.' : 'No additional account details available.'}</p>;
  return <div className="customer-lookup-result" style={{ marginTop: 8 }}>
    <p className="font-semibold">{ta ? 'DTH கணக்கு விவரங்கள்' : 'DTH account details'}</p>
    <dl>{fields.map(([key, value]) => <div key={key}><dt>{rechargeLookupLabels[key][ta ? 1 : 0]}</dt><dd>{value}</dd></div>)}</dl>
  </div>;
}
