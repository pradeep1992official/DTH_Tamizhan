import { canonicalDistrict, serviceAreaIssue, type TechnicianServiceArea } from '../src/lib/technicianServiceAreas';

export class PostalValidationError extends Error { constructor(message: string, public status = 400) { super(message); } }
const cache = new Map<string, { expires: number; value: TechnicianServiceArea }>();
const pending = new Map<string, Promise<TechnicianServiceArea>>();
export async function lookupTechnicianPin(pin: string): Promise<TechnicianServiceArea> {
  if (!/^[1-9]\d{5}$/.test(pin)) throw new PostalValidationError('Enter a valid 6-digit PIN code.');
  const saved = cache.get(pin); if (saved && saved.expires > Date.now()) return structuredClone(saved.value);
  let request = pending.get(pin);
  if (!request) { request = fetchTechnicianPin(pin); pending.set(pin, request); }
  try { return structuredClone(await request); }
  finally { if (pending.get(pin) === request) pending.delete(pin); }
}
async function fetchTechnicianPin(pin: string): Promise<TechnicianServiceArea> {
  let data: any;
  try {
    const response = await fetch(`https://api.postalpincode.in/pincode/${pin}`, { signal: AbortSignal.timeout(10000), redirect: 'error' });
    if (!response.ok) throw new Error();
    data = await response.json();
  } catch { throw new PostalValidationError('Postal lookup is temporarily unavailable. Please retry; your service areas have not been verified.', 503); }
  const row = data?.[0];
  if (row?.Status === 'Error' && row.PostOffice === null) throw new PostalValidationError(`${pin}: PIN code not found. Check the number.`);
  if (row?.Status !== 'Success' || !Array.isArray(row.PostOffice) || !row.PostOffice.length) throw new PostalValidationError('Postal lookup returned incomplete details. Please retry.', 503);
  const offices = row.PostOffice;
  if (offices.some((office: any) => typeof office.State !== 'string' || office.State.toLowerCase().replace(/\s/g, '') !== 'tamilnadu')) throw new PostalValidationError(`${pin}: choose a Tamil Nadu service PIN code.`);
  const districts = [...new Set<string>(offices.map((office: any) => canonicalDistrict(String(office.District ?? ''))))];
  if (districts.length !== 1 || !districts[0]) throw new PostalValidationError(`${pin}: district could not be confirmed. Choose another PIN code or contact support.`);
  const value = { pincode: pin, district: districts[0], state: 'Tamil Nadu', postOffices: [...new Set<string>(offices.map((office: any) => String(office.Name ?? '').trim()).filter(Boolean))].slice(0, 50) };
  if (cache.size >= 5000) cache.delete(cache.keys().next().value!);
  cache.set(pin, { expires: Date.now() + 24 * 60 * 60 * 1000, value });
  return value;
}
export async function validateTechnicianPins(pins: string[]) {
  const areas = await Promise.all(pins.map(lookupTechnicianPin));
  const issue = serviceAreaIssue(areas); if (issue) throw new PostalValidationError(issue);
  return areas;
}
