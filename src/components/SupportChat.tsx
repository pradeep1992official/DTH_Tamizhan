import { useEffect, useRef, useState } from 'react';
import type { Language } from '../types';

const widgetPath = '6b2e95a91e0fc544038ecb3c/1kamvh8lo';

interface ChatApi {
  onLoad?: () => void;
  onChatMinimized?: () => void;
  showWidget?: () => void;
  hideWidget?: () => void;
  maximize?: () => void;
}

let widgetLoad: Promise<ChatApi> | undefined;

function loadChat() {
  if (widgetLoad) return widgetLoad;

  widgetLoad = new Promise<ChatApi>((resolve, reject) => {
    const host = window as Window & { Tawk_API?: ChatApi; Tawk_LoadStart?: Date };
    const api: ChatApi = {
      onChatMinimized: () => api.hideWidget?.(),
      onLoad: () => {
        window.clearTimeout(timeout);
        api.hideWidget?.();
        if (api.showWidget && api.maximize) resolve(api);
        else fail();
      },
    };
    const script = document.createElement('script');
    const fail = () => {
      window.clearTimeout(timeout);
      script.remove();
      widgetLoad = undefined;
      reject(new Error('Chat unavailable'));
    };
    const timeout = window.setTimeout(fail, 15000);
    host.Tawk_API = api;
    host.Tawk_LoadStart = new Date();
    script.async = true;
    script.src = `https://embed.tawk.to/${widgetPath}`;
    script.onerror = fail;
    document.head.append(script);
  });

  return widgetLoad;
}

export function SupportChat({ currentLang }: { currentLang: Language }) {
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const tamil = currentLang === 'ta';
  const label = tamil ? 'எங்களுடன் உரையாடுங்கள்' : 'Chat with us';
  const unavailable = tamil ? 'உரையாடலைத் திறக்க முடியவில்லை. மீண்டும் முயலுங்கள்.' : 'Chat could not open. Try again.';

  const widget = useRef<ChatApi | null>(null);
  const active = useRef(false);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      widget.current?.hideWidget?.();
    };
  }, []);

  async function openChat() {
    setLoading(true);
    setFailed(false);
    try {
      const api = await loadChat();
      if (!active.current) return;
      widget.current = api;
      api.showWidget?.();
      api.maximize?.();
    } catch {
      if (active.current) setFailed(true);
    } finally {
      if (active.current) setLoading(false);
    }
  }

  return <>
    <button type="button"
      aria-haspopup="dialog" aria-busy={loading}
      disabled={loading} onClick={() => void openChat()}>
      {label}
    </button>
    {failed && <p className="help-status help-status-error" role="alert">{unavailable}</p>}
  </>;
}
