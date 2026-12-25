import directory from './tamilNaduPostalDirectory.json';
import { districtTamil } from './newConnectionBookingCopy';
import { eligibleServiceDistricts, type TechnicianServiceArea } from './technicianServiceAreas';

type Point = [number, number];
type Entry = [pin: string, district: string, localities: string[], centre: Point | null];
const entries = directory.entries as Entry[];
const byPin = new Map(entries.map(entry => [entry[0], entry]));

export function suggestedLocalities(pin: string) {
  return byPin.get(pin)?.[2] ?? [];
}

function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
}

function distanceSquared(origin: Point, destination: Point) {
  const longitudeScale = Math.cos(origin[0] * Math.PI / 180);
  return (origin[0] - destination[0]) ** 2 + ((origin[1] - destination[1]) * longitudeScale) ** 2;
}

export function suggestTechnicianAreas(base: TechnicianServiceArea, query: string) {
  const allowed = new Set(eligibleServiceDistricts(base.district));
  const origin = byPin.get(base.pincode)?.[3];
  const search = normalize(query);
  return entries.flatMap(([pin, district, names, centre]) => {
    if (pin === base.pincode || !allowed.has(district)) return [];
    const matchingName = search ? names.find(name => normalize(name).includes(search)) : undefined;
    if (search && !matchingName && !pin.startsWith(search) && !normalize(district).includes(search) && !normalize(districtTamil[district] ?? '').includes(search)) return [];
    return [{
      pin, district, locality: matchingName ?? names[0],
      distance: origin && centre ? distanceSquared(origin, centre) : Number.POSITIVE_INFINITY,
      samePostalPrefix: pin.slice(0, 3) === base.pincode.slice(0, 3),
      sameDistrict: district === base.district,
    }];
  }).sort((a, b) => a.distance - b.distance
    || Number(b.samePostalPrefix) - Number(a.samePostalPrefix)
    || Number(b.sameDistrict) - Number(a.sameDistrict)
    || a.pin.localeCompare(b.pin)).slice(0, 8);
}
