import { paymentAuthHeaders } from './paymentAuth';
export function hasSeenTechnicianReview(uid: string, reviewedAt: string) {
  try { return localStorage.getItem(`dth-technician-review:${uid}`) === reviewedAt; }
  catch { return false; }
}

export function markTechnicianReviewSeen(uid: string, reviewedAt: string) {
  try { localStorage.setItem(`dth-technician-review:${uid}`, reviewedAt); }
  catch { /* The application status remains available when storage is disabled. */ }
}

export async function technicianApi(path: string, body?: unknown, signal?: AbortSignal) {
  const response = await fetch(path, { method: body === undefined ? 'GET' : 'POST', headers: { ...await paymentAuthHeaders(), 'Content-Type': 'application/json' }, cache: 'no-store', signal, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.json(); if (!response.ok || !data.success) throw new Error(data.error || 'This request could not be completed. Please retry.'); return data;
}
export type TechnicianAssetKind = 'identity-front' | 'identity-back' | 'profile' | 'toolkit';
export const technicianAssetMaxBytes = (kind: TechnicianAssetKind) => (kind === 'profile' ? 2 : 5) * 1024 * 1024;

export async function uploadTechnicianAsset(file: File, kind: TechnicianAssetKind, onProgress?: (percent: number) => void) {
  if (!['image/jpeg', 'image/png', ...(kind.startsWith('identity-') ? ['application/pdf'] : [])].includes(file.type) || file.size > technicianAssetMaxBytes(kind) || !file.size) throw new Error(kind === 'profile' ? 'Choose a JPG or PNG photo up to 2 MB.' : kind === 'toolkit' ? 'Choose a JPG or PNG toolkit photo up to 5 MB.' : 'Choose a JPG, PNG or PDF up to 5 MB.');
  const path = `/api/technician/assets/${kind}?mime=${encodeURIComponent(file.type)}`;
  const headers = { ...await paymentAuthHeaders(), 'Content-Type': 'application/octet-stream' };
  if (onProgress) return new Promise<string>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const failure = () => reject(new Error('The upload failed. Please retry.'));
    request.open('POST', path);
    request.responseType = 'json';
    request.timeout = 120_000;
    for (const [key, value] of Object.entries(headers)) request.setRequestHeader(key, value);
    request.upload.onprogress = event => {
      if (event.lengthComputable) onProgress(Math.min(99, Math.round(event.loaded / event.total * 100)));
    };
    request.onerror = failure;
    request.ontimeout = failure;
    request.onabort = failure;
    request.onload = () => {
      const data = request.response;
      if (request.status >= 200 && request.status < 300 && data?.success && typeof data.assetId === 'string') {
        onProgress(100);
        resolve(data.assetId);
      } else {
        reject(new Error(data?.error || 'The upload failed. Please retry.'));
      }
    };
    request.send(file);
  });
  const response = await fetch(path, { method: 'POST', headers, body: file });
  const data = await response.json(); if (!response.ok || !data.success) throw new Error(data.error || 'The upload failed. Please retry.'); return data.assetId as string;
}
export async function fetchTechnicianAsset(id: string, signal?: AbortSignal) {
  const response = await fetch(`/api/technician/assets/${encodeURIComponent(id)}`, { headers: await paymentAuthHeaders(), cache: 'no-store', signal });
  if (!response.ok) throw new Error('Document could not be downloaded.');
  return response.blob();
}
export async function downloadTechnicianAsset(id: string) {
  const blob = await fetchTechnicianAsset(id); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `technician-document.${blob.type === 'application/pdf' ? 'pdf' : blob.type === 'image/png' ? 'png' : 'jpg'}`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
