import type { Language } from '../types';
import { ticketAuthHeaders } from './ticketAppCheck';
import { rechargeLookupDetails, type RechargeLookupDetails } from './dthLookup';

type VerificationResult = { proof?: string; details?: RechargeLookupDetails };

async function requestRechargeVerification(operator: string, smartCardNumber: string, operatorName: string, lang: Language, signal?: AbortSignal, includeDetails = false): Promise<VerificationResult> {
  const unavailable = lang === 'ta' ? `${operatorName} நிறுவனத்தில் இந்த எண்ணை உறுதிப்படுத்த முடியவில்லை. எண்ணையும் நிறுவனத்தையும் சரிபார்க்கவும் அல்லது மீண்டும் முயற்சிக்கவும்.` : `Could not verify this customer ID with ${operatorName}. Check the ID and operator, or try again shortly.`;
  const notFound = lang === 'ta' ? `${operatorName} நிறுவனத்தில் இந்த எண் கிடைக்கவில்லை. எண்ணையும் நிறுவனத்தையும் சரிபார்க்கவும்.` : `This customer ID was not found with ${operatorName}. Check the ID and operator.`;
  try {
    const config = await fetch('/api/payments/config', { signal, cache: 'no-store' });
    if (!config.ok) throw new Error(unavailable);
    const mode = await config.json();
    if (mode.mode === 'sandbox') return {};
    const response = await fetch('/api/recharge/check-subscriber', {
      method: 'POST', headers: await ticketAuthHeaders(true), signal, cache: 'no-store',
      body: JSON.stringify({ operator, smartCardNumber, consent: true, ...(includeDetails ? { includeDetails: true } : {}) }),
    });
    const data = await response.json();
    if (response.ok && data.success === true && typeof data.proof === 'string') return { proof: data.proof, ...(includeDetails ? { details: rechargeLookupDetails(data.details) } : {}) };
    if (response.status === 503 && data.code === 'MANUAL_REVIEW' && typeof data.proof === 'string' && /^manual\.\d{13}\.[a-f0-9]{64}$/.test(data.proof)) return { proof: data.proof };
    if (data.code === 'NOT_FOUND') throw new Error(notFound);
    throw new Error(unavailable);
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error instanceof Error && error.message === notFound) throw error;
    throw new Error(unavailable);
  }
}

// Review Recharge remains proof-only. The customer-triggered Check action
// requests details, which the server returns only for authenticated customers.
export async function verifyRechargeSubscriber(operator: string, smartCardNumber: string, operatorName: string, lang: Language, signal?: AbortSignal): Promise<string | undefined> {
  return (await requestRechargeVerification(operator, smartCardNumber, operatorName, lang, signal)).proof;
}
export function checkRechargeSubscriber(operator: string, smartCardNumber: string, operatorName: string, lang: Language, signal?: AbortSignal): Promise<VerificationResult> {
  return requestRechargeVerification(operator, smartCardNumber, operatorName, lang, signal, true);
}
