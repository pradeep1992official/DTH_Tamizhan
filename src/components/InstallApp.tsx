import { useState, useSyncExternalStore } from 'react';
import { DownloadSimple, CheckCircle } from '../lib/icons';
import type { Language } from '../types';
import { pwaIdentities, type PwaRole } from '../lib/pwaIdentity';
import { installSnapshot, requestPwaInstall, serverInstallSnapshot, subscribeInstall } from '../lib/pwaInstall';

export function InstallApp({ lang, role }: { lang: Language; role: PwaRole }) {
  const state = useSyncExternalStore(subscribeInstall, installSnapshot, serverInstallSnapshot);
  const [help, setHelp] = useState(false);
  const ta = lang === 'ta';
  const name = pwaIdentities[role].name;
  // Never show a different app's prompt, including during a route transition.
  if (state.role && state.role !== role) return null;
  const label = state.installed ? (ta ? 'செயலி நிறுவப்பட்டது' : 'App installed')
    : ta ? `${name} செயலியை நிறுவுக` : `Install ${name}`;
  return <div className="pwa-install">
    <button type="button" className="inline-flex items-center gap-2 min-h-11" aria-expanded={help} disabled={state.installed} onClick={async () => {
      if (!state.prompt || state.standalone) { setHelp(open => !open); return; }
      if (!await requestPwaInstall(role)) setHelp(true);
    }}>
      {state.installed ? <CheckCircle size={18} aria-hidden="true" /> : <DownloadSimple size={18} aria-hidden="true" />}
      <span className="pwa-install-label">{label}</span>
    </button>
    {help && <p role="status" className="text-xs max-w-64">
      {state.standalone
        ? (ta ? 'இந்தச் செயலியைத் தனியாக நிறுவ, உலாவியில் இந்தப் பக்கத்தைத் திறக்கவும்.' : `To install ${name} separately, open this page in your phone's browser.`)
        : (ta ? `உலாவி மெனுவில் “முகப்புத் திரையில் சேர்” என்பதைத் தேர்ந்தெடுக்கவும். செயலியின் பெயர் ${name} என்பதைச் சரிபார்க்கவும்.` : `Choose “Install app” or “Add to Home Screen” in your browser menu. On iPhone, use Safari’s Share menu. Check that the app is named ${name}.`)}
    </p>}
  </div>;
}
