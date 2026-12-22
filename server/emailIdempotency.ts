import { createHash } from 'node:crypto';

// Preserve previously accepted UUIDs; map legacy job identifiers to stable UUIDv5.
// UUID URL namespace from RFC 9562. The same job must retain its key on every retry.
const URL_NAMESPACE = Buffer.from('6ba7b8119dad11d180b400c04fd430c8', 'hex');
export function emailIdempotencyKey(jobKey: string): string {
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(jobKey)) return jobKey;
  const bytes = createHash('sha1').update(URL_NAMESPACE).update(`https://dthtamizhan.in/email/${jobKey}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
