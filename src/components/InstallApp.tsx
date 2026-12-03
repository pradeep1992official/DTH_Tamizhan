import { useEffect, useState } from 'react';
import { DownloadSimple, CheckCircle } from '@phosphor-icons/react';
import type { Language } from '../types';
type InstallEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> };
export function InstallApp({ lang }: { lang: Language }) {
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false); const [help, setHelp] = useState(false);
  useEffect(() => {
    const standalone = matchMedia('(display-mode: standalone)');
    setInstalled(standalone.matches || !!(navigator as any).standalone);
    const available = (event: Event) => { event.preventDefault(); setPrompt(event as InstallEvent); };
    const done = () => { setInstalled(true); setPrompt(null); setHelp(false); };
    window.addEventListener('beforeinstallprompt', available); window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('beforeinstallprompt', available); window.removeEventListener('appinstalled', done); };
  }, []);
  return <div className="pwa-install"><button type="button" className="inline-flex items-center gap-2 min-h-11" aria-label={lang === 'ta' ? (installed ? 'செயலி நிறுவப்பட்டது' : 'செயலியை நிறுவுக') : installed ? 'App installed' : 'Install app'} aria-expanded={help} disabled={installed} onClick={async () => {
    if (!prompt) { setHelp(open => !open); return; }
    await prompt.prompt(); await prompt.userChoice; setPrompt(null);
  }}>{installed ? <CheckCircle size={18} aria-hidden="true" /> : <DownloadSimple size={18} aria-hidden="true" />}<span className="pwa-install-label">{lang === 'ta' ? (installed ? 'செயலி நிறுவப்பட்டது' : 'செயலியை நிறுவுக') : installed ? 'App installed' : 'Install app'}</span></button>{help && <p role="status" className="text-xs max-w-64">{lang === 'ta' ? 'உலாவியின் மெனுவில் “முகப்புத் திரையில் சேர்” என்பதைத் தேர்ந்தெடுக்கவும். iPhone-இல் Safari பகிர்வு மெனுவைப் பயன்படுத்தவும்.' : 'Choose “Install app” or “Add to Home Screen” in your browser menu. On iPhone, use the Share menu in Safari.'}</p>}</div>;
}
