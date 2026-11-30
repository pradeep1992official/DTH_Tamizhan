import { useEffect, useRef, useState } from 'react';
import { ArrowsOut, ArrowClockwise, DownloadSimple, FilePdf, X, UserCircle, Wrench, IdentificationCard } from '@phosphor-icons/react';

export function TechnicianAssetPreview({ id, label, getAuthHeaders }: { id: string; label: string; getAuthHeaders: () => Promise<Record<string, string>> }) {
  const [asset, setAsset] = useState<{ url: string; pdf: boolean; extension: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const authHeaders = useRef(getAuthHeaders);
  authHeaders.current = getAuthHeaders;
  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    setAsset(null); setFailed(false);
    void (async () => {
      try {
        const headers = await authHeaders.current();
        if (controller.signal.aborted) return;
        const response = await fetch(`/api/technician/assets/${encodeURIComponent(id)}`, { headers, cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Preview unavailable');
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        if (!['image/jpeg', 'image/png', 'application/pdf'].includes(blob.type)) throw new Error('Unsupported preview');
        url = URL.createObjectURL(blob);
        setAsset({ url, pdf: blob.type === 'application/pdf', extension: blob.type === 'application/pdf' ? 'pdf' : blob.type === 'image/png' ? 'png' : 'jpg' });
      } catch { if (!controller.signal.aborted) setFailed(true); }
    })();
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [id, attempt]);
  return <figure className="technician-asset-preview">
    <figcaption><strong className="technician-asset-label"><span>{label === 'Profile photo' ? <UserCircle size={18} aria-hidden="true" /> : label === 'Toolkit photo' ? <Wrench size={18} aria-hidden="true" /> : <IdentificationCard size={18} aria-hidden="true" />}</span>{label}</strong>{asset && <span className="technician-asset-controls"><button type="button" onClick={() => dialog.current?.showModal()} title={`Enlarge ${label}`} aria-label={`Enlarge ${label}`}><ArrowsOut size={18} aria-hidden="true" /></button><a href={asset.url} download={`technician-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${asset.extension}`} title={`Download ${label}`} aria-label={`Download ${label}`}><DownloadSimple size={18} aria-hidden="true" /></a></span>}</figcaption>
    {asset ? asset.pdf ? <iframe className="technician-asset-pdf" src={asset.url} title={`${label} PDF preview`} /> : <button type="button" className="technician-asset-image" onClick={() => dialog.current?.showModal()} aria-label={`Enlarge ${label}`}><img src={asset.url} alt={label} /></button> : <div className="technician-asset-placeholder">{failed ? <><FilePdf size={25} aria-hidden="true" /><p>Could not load preview.</p><button type="button" onClick={() => setAttempt(value => value + 1)}><ArrowClockwise size={16} aria-hidden="true" />Retry</button></> : <p role="status">Loading {label.toLowerCase()}…</p>}</div>}
    <dialog ref={dialog} className="technician-asset-dialog" aria-label={label} onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <header><strong>{label}</strong><button type="button" autoFocus aria-label="Close preview" onClick={() => dialog.current?.close()}><X size={22} aria-hidden="true" /></button></header>
      {asset && (asset.pdf ? <iframe src={asset.url} title={`${label} enlarged PDF preview`} /> : <div className="technician-asset-zoom"><img src={asset.url} alt={label} /></div>)}
    </dialog>
  </figure>;
}
