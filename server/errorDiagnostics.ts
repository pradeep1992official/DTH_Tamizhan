import type { Response } from 'express';

function safeCode(error: unknown): string | number {
  if (!error || typeof error !== 'object' || !('code' in error)) return 'unknown';
  const code = (error as { code?: unknown }).code;
  if (typeof code === 'number' && Number.isFinite(code)) return code;
  if (typeof code === 'string' && /^[A-Za-z0-9_.-]{1,50}$/.test(code)) return code;
  return 'unknown';
}

export function isResourceExhausted(error: unknown): boolean {
  const code = safeCode(error);
  return code === 8 || code === '8' || code === 'RESOURCE_EXHAUSTED' || code === 'resource-exhausted';
}

export function logServerError(context: string, error: unknown): void {
  const name = error instanceof Error && /^[A-Za-z][A-Za-z0-9_]{0,48}$/.test(error.name) ? error.name : 'Error';
  console.error(`[${context}] Request failed`, { name, code: safeCode(error) });
}

export function setRetryAfterForResourceExhaustion(error: unknown, res: Response): boolean {
  if (!isResourceExhausted(error)) return false;
  res.setHeader('Retry-After', '60');
  return true;
}
