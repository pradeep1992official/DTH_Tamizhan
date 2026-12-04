import type { PageMetadata } from './pageMetadata';
import { serviceTitle, searchDescription } from './seoText';

export interface ServiceLocation { slug: string; name: string; district: string }
// City scope follows the Tamil Nadu Directorate of Municipal Administration's
// corporation list, plus Chennai and the documented Thirukoilur business location.
// https://www.tnurbantree.tn.gov.in/about-us/
export const serviceLocations: ServiceLocation[] = [
  { slug: 'chennai', name: 'Chennai', district: 'Chennai' },
  { slug: 'coimbatore', name: 'Coimbatore', district: 'Coimbatore' },
  { slug: 'madurai', name: 'Madurai', district: 'Madurai' },
  { slug: 'tiruchirappalli', name: 'Tiruchirappalli', district: 'Tiruchirappalli' },
  { slug: 'salem', name: 'Salem', district: 'Salem' },
  { slug: 'tirunelveli', name: 'Tirunelveli', district: 'Tirunelveli' },
  { slug: 'tiruppur', name: 'Tiruppur', district: 'Tiruppur' },
  { slug: 'erode', name: 'Erode', district: 'Erode' },
  { slug: 'vellore', name: 'Vellore', district: 'Vellore' },
  { slug: 'thoothukudi', name: 'Thoothukudi', district: 'Thoothukudi' },
  { slug: 'dindigul', name: 'Dindigul', district: 'Dindigul' },
  { slug: 'thanjavur', name: 'Thanjavur', district: 'Thanjavur' },
  { slug: 'nagercoil', name: 'Nagercoil', district: 'Kanniyakumari' },
  { slug: 'hosur', name: 'Hosur', district: 'Krishnagiri' },
  { slug: 'avadi', name: 'Avadi', district: 'Tiruvallur' },
  { slug: 'kancheepuram', name: 'Kancheepuram', district: 'Kancheepuram' },
  { slug: 'karur', name: 'Karur', district: 'Karur' },
  { slug: 'cuddalore', name: 'Cuddalore', district: 'Cuddalore' },
  { slug: 'tambaram', name: 'Tambaram', district: 'Chengalpattu' },
  { slug: 'kumbakonam', name: 'Kumbakonam', district: 'Thanjavur' },
  { slug: 'sivakasi', name: 'Sivakasi', district: 'Virudhunagar' },
  { slug: 'karaikudi', name: 'Karaikudi', district: 'Sivaganga' },
  { slug: 'namakkal', name: 'Namakkal', district: 'Namakkal' },
  { slug: 'pudukkottai', name: 'Pudukkottai', district: 'Pudukkottai' },
  { slug: 'tiruvannamalai', name: 'Tiruvannamalai', district: 'Tiruvannamalai' },
  { slug: 'thirukoilur', name: 'Thirukoilur', district: 'Kallakurichi' },
];
export const locationPath = (location: ServiceLocation) => '/locations/' + location.slug;
export const findServiceLocation = (path: string) => serviceLocations.find(location => locationPath(location) === path);
export const isLocationPath = (path: string) => path === '/locations' || !!findServiceLocation(path);
export function locationMetadata(location?: ServiceLocation): PageMetadata {
  return { path: location ? locationPath(location) : '/locations', status: 200, noindex: false,
    title: serviceTitle(location ? 'DTH Connection' : 'DTH Installation by City', location?.name || 'Tamil Nadu'),
    description: searchDescription(location ? `Need a DTH connection in ${location.name}? Compare pack prices and channels, then contact our team to confirm installation at your address.` : 'Choose your Tamil Nadu city for DTH installation guidance. Compare connection packs and contact our team to confirm address coverage.'),
  };
}
