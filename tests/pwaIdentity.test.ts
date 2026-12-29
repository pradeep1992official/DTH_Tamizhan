import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import { pwaIdentity, pwaIdentities, pwaRole } from '../src/lib/pwaIdentity';

describe('independent PWA identities', () => {
  it('routes customers and technicians to separate manifests', () => {
    for (const path of ['/', '/recharge', '/account', '/shop', '/technician-other']) {
      expect(pwaRole(path)).toBe('customer');
      expect(pwaIdentity(path).manifest).toBe('/site.webmanifest');
    }
    for (const path of ['/technician', '/technician/jobs', '/technician/signup']) {
      expect(pwaRole(path)).toBe('technician');
      expect(pwaIdentity(path).manifest).toBe('/technician.webmanifest');
    }
  });
  it('uses distinct app IDs, safe launch scopes, names and brand icons', () => {
    const read = (manifest: string) => JSON.parse(fs.readFileSync('public' + manifest, 'utf8'));
    const customer = read(pwaIdentities.customer.manifest);
    const tech = read(pwaIdentities.technician.manifest);
    expect(customer).toMatchObject({ id: '/', scope: '/', start_url: '/', name: 'DTH Tamizhan', short_name: 'DTH Tamizhan', display: 'standalone' });
    expect(tech).toMatchObject({ id: '/technician/', scope: '/technician/', start_url: '/technician/jobs', name: 'DTH Tamizhan Technician', short_name: 'DTH Technician', display: 'standalone' });
    expect(tech.start_url.startsWith(tech.scope)).toBe(true);
    expect(customer.icons.map((x: any) => x.src)).not.toEqual(tech.icons.map((x: any) => x.src));
    for (const manifest of [customer, tech]) {
      for (const icon of manifest.icons) {
        const bytes = fs.readFileSync('public' + new URL(icon.src, 'https://example.test').pathname);
        expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
        expect(`${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`).toBe(icon.sizes);
      }
    }
    expect(fs.existsSync('public/technician-icon-180.png')).toBe(true);
  });
});

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
describe('native install event handling', () => {
  it('captures a prompt before the component mounts and never reuses it for the other role', async () => {
    const win = new EventTarget() as EventTarget & { location: { pathname: string }, matchMedia: () => any };
    win.location = { pathname: '/' };
    win.matchMedia = () => ({ matches: false, addEventListener: vi.fn() });
    vi.stubGlobal('window', win);
    vi.stubGlobal('navigator', {});
    const { initializePwaInstall, installSnapshot, requestPwaInstall } = await import('../src/lib/pwaInstall');
    initializePwaInstall();
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: vi.fn(async () => {}), userChoice: Promise.resolve({ outcome: 'accepted' }) });
    win.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(installSnapshot().prompt).toBe(event);
    expect(await requestPwaInstall('technician')).toBe(false);
    win.location.pathname = '/technician/jobs';
    expect(await requestPwaInstall('customer')).toBe(false);
    win.location.pathname = '/account';
    expect(await requestPwaInstall('customer')).toBe(true);
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(installSnapshot().prompt).toBeNull();
  });
});
