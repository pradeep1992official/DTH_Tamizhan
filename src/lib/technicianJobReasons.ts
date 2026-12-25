export const unsuccessfulVisitReasons = {
  customer_unavailable: { en: 'Customer unavailable', ta: 'வாடிக்கையாளர் கிடைக்கவில்லை' },
  another_time: { en: 'Customer requested another time', ta: 'வாடிக்கையாளர் வேறு நேரம் கேட்டார்' },
  customer_cancelled: { en: 'Customer cancelled', ta: 'வாடிக்கையாளர் ரத்து செய்தார்' },
  incorrect_address: { en: 'Incorrect address', ta: 'தவறான முகவரி' },
  spare_parts_required: { en: 'Spare parts required', ta: 'உதிரிப் பாகங்கள் தேவை' },
  outside_service_area: { en: 'Outside service area', ta: 'சேவைப் பகுதிக்கு வெளியே' },
  other: { en: 'Other', ta: 'பிற காரணம்' },
} as const;

export type UnsuccessfulVisitReason = keyof typeof unsuccessfulVisitReasons;
