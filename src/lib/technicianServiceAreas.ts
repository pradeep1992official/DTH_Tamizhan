import neighbours from './tnDistrictNeighbours.json';

export interface TechnicianServiceArea { pincode: string; district: string; state: string; postOffices: string[] }
export function canonicalDistrict(value: string) {
  const aliases: Record<string, string> = { villupuram: 'Viluppuram', viluppuram: 'Viluppuram', kanchipuram: 'Kancheepuram', thiruvallur: 'Tiruvallur', thiruvarur: 'Tiruvarur', tuticorin: 'Thoothukudi', 'the nilgiris': 'Nilgiris', kanyakumari: 'Kanniyakumari', tirupattur: 'Tirupathur', trichy: 'Tiruchirappalli' };
  const name = value.trim().toLowerCase();
  return aliases[name] ?? Object.keys(neighbours).find(key => key.toLowerCase() === name) ?? '';
}
export function eligibleServiceDistricts(district: string) {
  const base = canonicalDistrict(district);
  return base ? [base, ...((neighbours as Record<string, string[]>)[base] ?? [])] : [];
}
export function serviceAreaIssue(areas: TechnicianServiceArea[]): string | null {
  if (!areas.length) return null;
  for (const area of areas) if (area.state.toLowerCase().replace(/\s/g, '') !== 'tamilnadu' || !canonicalDistrict(area.district)) return `${area.pincode}: choose a PIN code in Tamil Nadu with a recognised district.`;
  const base = canonicalDistrict(areas[0].district);
  const allowed = eligibleServiceDistricts(base);
  const distant = areas.find(area => !allowed.includes(canonicalDistrict(area.district)));
  return distant ? `${distant.pincode} (${distant.district}) is outside ${base} and its neighbouring districts. Remove it or change your first (base) PIN code.` : null;
}
