import { afterEach, expect, it, vi } from 'vitest';
import { lookupTechnicianPin, validateTechnicianPins } from '../server/technicianPostal';
import { canonicalDistrict, serviceAreaIssue } from '../src/lib/technicianServiceAreas';
import neighbours from '../src/lib/tnDistrictNeighbours.json';
afterEach(() => vi.unstubAllGlobals());
const area = (district: string, pincode = '641004') => ({ pincode, district, state: 'Tamil Nadu', postOffices: ['Test'] });
it('allows the base district and direct neighbours, but rejects distant and chained districts', () => {
  expect(serviceAreaIssue([area('Coimbatore'), area('Tiruppur'), area('Nilgiris')])).toBeNull();
  expect(serviceAreaIssue([area('Coimbatore'), area('Villupuram', '605757')])).toMatch(/outside Coimbatore/);
  expect(serviceAreaIssue([area('Coimbatore'), area('Tiruppur'), area('Dindigul')])).toMatch(/outside Coimbatore/);
  expect(serviceAreaIssue([{ ...area('Chennai'), state: 'Kerala' }])).toMatch(/Tamil Nadu/);
  expect(canonicalDistrict(' Villupuram ')).toBe('Viluppuram');
});
it('has a symmetric neighbour table covering all 38 districts', () => {
  expect(Object.keys(neighbours)).toHaveLength(38);
  for (const [district, adjacent] of Object.entries(neighbours)) for (const other of adjacent) expect((neighbours as Record<string, string[]>)[other]).toContain(district);
});
it('looks up and caches confirmed postal locations', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify([{ Status: 'Success', PostOffice: [{ District: 'Coimbatore', State: 'Tamil Nadu', Name: 'Peelamedu' }] }])));
  vi.stubGlobal('fetch', fetcher);
  expect(await validateTechnicianPins(['641004'])).toEqual([{ pincode: '641004', district: 'Coimbatore', state: 'Tamil Nadu', postOffices: ['Peelamedu'] }]);
  await lookupTechnicianPin('641004'); expect(fetcher).toHaveBeenCalledTimes(1);
});
it('rejects invalid, unknown, out-of-state and ambiguous PIN codes', async () => {
  const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
  await expect(lookupTechnicianPin('123')).rejects.toMatchObject({ status: 400 }); expect(fetcher).not.toHaveBeenCalled();
  fetcher.mockResolvedValueOnce(new Response(JSON.stringify([{ Status: 'Error', PostOffice: null }])));
  await expect(lookupTechnicianPin('999999')).rejects.toThrow(/not found/);
  fetcher.mockResolvedValueOnce(new Response(JSON.stringify([{ Status: 'Success', PostOffice: [{ State: 'Kerala', District: 'Palakkad' }] }])));
  await expect(lookupTechnicianPin('678001')).rejects.toThrow(/Tamil Nadu/);
  fetcher.mockResolvedValueOnce(new Response(JSON.stringify([{ Status: 'Success', PostOffice: [{ State: 'Tamil Nadu', District: 'Unknown' }] }])));
  await expect(lookupTechnicianPin('600099')).rejects.toThrow(/district could not/);
});
it('does not accept or cache an unavailable postal lookup', async () => {
  const fetcher = vi.fn().mockRejectedValue(new Error('Timeout')); vi.stubGlobal('fetch', fetcher);
  await expect(lookupTechnicianPin('600098')).rejects.toMatchObject({ status: 503 });
  await expect(lookupTechnicianPin('600098')).rejects.toMatchObject({ status: 503 }); expect(fetcher).toHaveBeenCalledTimes(2);
});

it('shares concurrent PIN misses and isolates returned service areas', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify([{ Status: 'Success', PostOffice: [{ District: 'Chennai', State: 'Tamil Nadu', Name: 'Office' }] }])));
  vi.stubGlobal('fetch', fetcher);
  const areas = await Promise.all(Array.from({ length: 100 }, () => lookupTechnicianPin('600097')));
  expect(fetcher).toHaveBeenCalledOnce();
  areas[0].postOffices.push('Changed');
  expect(areas[1].postOffices).toEqual(['Office']);
  expect((await lookupTechnicianPin('600097')).postOffices).toEqual(['Office']);
});

it('releases the pending PIN on failure so a later lookup can retry', async () => {
  const fetcher = vi.fn().mockRejectedValue(new Error('Timeout'));
  vi.stubGlobal('fetch', fetcher);
  const results = await Promise.allSettled([lookupTechnicianPin('600096'), lookupTechnicianPin('600096')]);
  expect(results.every(result => result.status === 'rejected')).toBe(true); expect(fetcher).toHaveBeenCalledOnce();
  await expect(lookupTechnicianPin('600096')).rejects.toMatchObject({ status: 503 });
  expect(fetcher).toHaveBeenCalledTimes(2);
});
