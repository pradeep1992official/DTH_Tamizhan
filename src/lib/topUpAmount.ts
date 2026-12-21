import type { Language } from '../types';
import { customerMessages, formatMessage } from './customerMessages';

// Whole-rupee limits shared by the form and payment API.
export const TOP_UP_LIMITS = { min: 50, max: 20_000, decimalPlaces: 0 } as const;

export function validateTopUpAmount(value: unknown, lang: Language = 'en'): string | null {
  const raw = typeof value === 'number' || typeof value === 'string' ? String(value).trim() : '';
  const amount = Number(raw);
  if (/^[0-9]+$/.test(raw) && Number.isSafeInteger(amount) && amount >= TOP_UP_LIMITS.min && amount <= TOP_UP_LIMITS.max) return null;
  return formatMessage(customerMessages[lang].uiAmountBounds, { min: TOP_UP_LIMITS.min, max: TOP_UP_LIMITS.max.toLocaleString('en-IN'), decimals: TOP_UP_LIMITS.decimalPlaces });
}

export function parseTopUpAmount(value: unknown): number | null {
  return validateTopUpAmount(value) ? null : Number(String(value).trim());
}
