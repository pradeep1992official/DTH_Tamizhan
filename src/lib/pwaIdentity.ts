export type PwaRole = 'customer' | 'technician';

export function pwaRole(pathname: string): PwaRole {
  return /^\/technician(?:\/|$)/i.test(pathname) ? 'technician' : 'customer';
}

export const pwaIdentities = {
  customer: {
    name: 'DTH Tamizhan',
    manifest: '/site.webmanifest',
    appleIcon: '/apple-touch-icon.png?v=brand-20261230',
    favicon: '/favicon.png?v=brand-20261230',
    startUrl: '/',
  },
  technician: {
    name: 'DTH Technician',
    manifest: '/technician.webmanifest',
    appleIcon: '/technician-icon-180.png?v=brand-20261230',
    favicon: '/technician-icon-192.png?v=brand-20261230',
    startUrl: '/technician/jobs',
  },
} as const;

export function pwaIdentity(pathname: string) {
  return pwaIdentities[pwaRole(pathname)];
}
