import { paymentAuthHeaders } from './paymentAuth';
export async function technicianApi(path: string, body?: unknown, signal?: AbortSignal) {
  const response = await fetch(path, { method: body === undefined ? 'GET' : 'POST', headers: { ...await paymentAuthHeaders(), 'Content-Type': 'application/json' }, cache: 'no-store', signal, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.json(); if (!response.ok || !data.success) throw new Error(data.error || 'This request could not be completed. Please retry.'); return data;
}
export async function uploadTechnicianAsset(file: File, kind: 'identity-front' | 'identity-back' | 'profile' | 'toolkit') {
  if (!['image/jpeg', 'image/png', ...(kind.startsWith('identity-') ? ['application/pdf'] : [])].includes(file.type) || file.size > (kind === 'profile' ? 2 : 5) * 1024 * 1024) throw new Error(kind === 'profile' ? 'Choose a JPG or PNG photo up to 2 MB.' : kind === 'toolkit' ? 'Choose a JPG or PNG toolkit photo up to 5 MB.' : 'Choose a JPG, PNG or PDF up to 5 MB.');
  const response = await fetch(`/api/technician/assets/${kind}?mime=${encodeURIComponent(file.type)}`, { method: 'POST', headers: { ...await paymentAuthHeaders(), 'Content-Type': 'application/octet-stream' }, body: file });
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
