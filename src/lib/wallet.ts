export interface WalletEntry {
  id: string;
  type: 'credit' | 'debit' | 'expiry';
  amountPaise: number;
  balanceAfterPaise: number;
  reason: string;
  reference: string;
  createdAt: string;
  expiresAt: string | null;
}
export interface WalletPage {
  balancePaise: number;
  entries: WalletEntry[];
  nextCursor: string | null;
}
export function creditExpiry(at: Date): string {
  const expiry = new Date(at);
  const day = expiry.getUTCDate();
  expiry.setUTCDate(1);
  expiry.setUTCMonth(expiry.getUTCMonth() + 15);
  const lastDay = new Date(Date.UTC(expiry.getUTCFullYear(), expiry.getUTCMonth() + 1, 0)).getUTCDate();
  expiry.setUTCDate(Math.min(day, lastDay));
  return expiry.toISOString();
}
