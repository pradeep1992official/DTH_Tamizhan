import { applicationDefault, getApp } from 'firebase-admin/app';
import config from '../firebase-applet-config.json';

// Avoid the Storage SDK's nested PassThrough pipelines for these small private files.
// Ownership checks must run before calling this server-only helper.
export async function readTechnicianAsset(path: string): Promise<Buffer> {
  const credential = getApp().options.credential ?? applicationDefault();
  const { access_token } = await credential.getAccessToken();
  const response = await fetch(`https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(config.storageBucket)}/o/${encodeURIComponent(path)}?alt=media`, {
    headers: { Authorization: `Bearer ${access_token}` }, signal: AbortSignal.timeout(30000), redirect: 'error', cache: 'no-store',
  });
  if (!response.ok || !response.body) { await response.body?.cancel(); throw new Error('Private document could not be loaded.'); }
  const reader = response.body.getReader();
  const chunks: Buffer[] = []; let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > 5 * 1024 * 1024) { await reader.cancel(); throw new Error('Private document exceeds the size limit.'); }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks, size);
}
