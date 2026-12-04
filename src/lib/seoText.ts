export const SEO_TITLE_LIMIT = 60;
export const SEO_DESCRIPTION_LIMIT = 155;
const clean = (value: string) => value.replace(/\s+/g, ' ').trim();

export function shortSearchText(value: string, limit: number): string {
  const text = clean(value);
  if (text.length <= limit) return text;
  const segments = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text);
  let prefix = '';
  for (const { segment } of segments) {
    if ((prefix + segment).length > limit - 1) break;
    prefix += segment;
  }
  const wordEnd = prefix.lastIndexOf(' ');
  return (wordEnd > prefix.length / 2 ? prefix.slice(0, wordEnd) : prefix).trimEnd().replace(/[.,;:|\s]+$/, '') + '…';
}

// Reserve space for the location and business name even for long catalog names.
export function serviceTitle(service: string, place = 'Tamil Nadu', detail = '') {
  const suffix = ` | ${clean(place)} | DTH Tamizhan`;
  const qualifier = detail ? ` ${clean(detail)}` : '';
  return shortSearchText(service, SEO_TITLE_LIMIT - suffix.length - qualifier.length) + qualifier + suffix;
}

export function searchDescription(description: string) {
  return shortSearchText(description, SEO_DESCRIPTION_LIMIT);
}
