import type { Language } from '../types';
import type { serviceVisitSlots } from './tickets';

export type ServiceVisitSlot = typeof serviceVisitSlots[number];

export const serviceVisitSlotLabels: Record<ServiceVisitSlot, Record<Language, string>> = {
  morning: { en: 'Morning', ta: 'காலை' },
  afternoon: { en: 'Afternoon', ta: 'பிற்பகல்' },
  evening: { en: 'Evening', ta: 'மாலை' },
};

export function serviceVisitToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', dateStyle: 'short' }).format(new Date());
}

export function serviceVisitLabel(date: string | undefined, slot: ServiceVisitSlot | undefined, lang: Language) {
  const day = date === serviceVisitToday()
    ? (lang === 'ta' ? 'இன்று' : 'Today')
    : date && new Date(`${date}T00:00:00Z`).toLocaleDateString(lang === 'ta' ? 'ta-IN' : 'en-IN', {
      day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
    });
  return [day, slot && serviceVisitSlotLabels[slot][lang]].filter(Boolean).join(' · ');
}
