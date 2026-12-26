const dateInIndia = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function inAdminDateRange(value: string, from: string, to: string) {
  if (!from && !to) return true;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return false;
  const day = dateInIndia.format(date);
  return (!from || day >= from) && (!to || day <= to);
}

export function adminCsv(rows: readonly (readonly unknown[])[]) {
  return rows.map(row => row.map(value => {
    const cell = String(value ?? '');
    const safe = typeof value !== 'number' && /^[\s\uFEFF]*[=+@-]/.test(cell) ? "'" + cell : cell;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
}

export function downloadAdminCsv(name: string, rows: readonly (readonly unknown[])[]) {
  const url = URL.createObjectURL(new Blob(['\uFEFF', adminCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function recordedPaymentTotals(payments: readonly {
  currency?: string; status: string; providerStatus?: string; amount: number; amountRefunded?: number;
}[]) {
  let grossPaise = 0;
  let refundPaise = 0;
  let count = 0;
  for (const payment of payments) {
    if (payment.currency && payment.currency !== 'INR') continue;
    if (!Number.isFinite(payment.amount) || payment.amount <= 0) continue;
    const fullyRefunded = payment.status === 'refunded' || payment.providerStatus === 'refunded';
    if (!fullyRefunded && (payment.status !== 'paid' || (payment.providerStatus && payment.providerStatus !== 'captured'))) continue;
    const gross = Math.round(payment.amount * 100);
    const refund = fullyRefunded ? gross : Math.round((payment.amountRefunded ?? 0) * 100);
    grossPaise += gross;
    refundPaise += Math.min(gross, Math.max(0, refund));
    count++;
  }
  return { gross: grossPaise / 100, refunds: refundPaise / 100, net: (grossPaise - refundPaise) / 100, count };
}
