import type { Language } from '../types';
import { ticketAuthHeaders } from './ticketAppCheck';

export async function verifyRechargeSubscriber(operator: string, smartCardNumber: string, operatorName: string, lang: Language, signal?: AbortSignal): Promise<string | undefined> {
  const unavailable = lang === 'ta' ? `${operatorName} நிறுவனத்தில் இந்த எண்ணை உறுதிப்படுத்த முடியவில்லை. எண்ணையும் நிறுவனத்தையும் சரிபார்க்கவும் அல்லது மீண்டும் முயற்சிக்கவும்.` : `Could not verify this customer ID with ${operatorName}. Check the ID and operator, or try again shortly.`;
  const notFound = lang === 'ta' ? `${operatorName} நிறுவனத்தில் இந்த எண் கிடைக்கவில்லை. எண்ணையும் நிறுவனத்தையும் சரிபார்க்கவும்.` : `This customer ID was not found with ${operatorName}. Check the ID and operator.`;
  try {
    const config = await fetch('/api/payments/config', { signal, cache: 'no-store' });
    if (!config.ok) throw new Error(unavailable);
    const mode = await config.json();
    if (mode.mode === 'sandbox') return undefined;
    const response = await fetch('/api/recharge/check-subscriber', {
      method: 'POST', headers: await ticketAuthHeaders(true), signal, cache: 'no-store',
      body: JSON.stringify({ operator, smartCardNumber, consent: true }),
    });
    const data = await response.json();
    if (response.ok && data.success === true && typeof data.proof === 'string') return data.proof;
    if (response.status === 503 && data.code === 'MANUAL_REVIEW' && typeof data.proof === 'string' && /^manual\.\d{13}\.[a-f0-9]{64}$/.test(data.proof)) return data.proof;
    if (data.code === 'NOT_FOUND') throw new Error(notFound);
    throw new Error(unavailable);
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error instanceof Error && error.message === notFound) throw error;
    throw new Error(unavailable);
  }
}
