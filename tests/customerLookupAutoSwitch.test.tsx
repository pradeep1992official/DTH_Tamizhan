import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const fixture = vi.hoisted(() => ({
  values: [] as any[], refs: [] as any[], effects: [] as any[], cleanups: [] as any[], pending: [] as any[],
  stateIndex: 0, refIndex: 0, effectIndex: 0, change: vi.fn(), fetch: vi.fn(), report: vi.fn(),
}));
vi.mock('react', async original => ({ ...await original<any>(),
  useState: (initial: any) => {
    const index = fixture.stateIndex++;
    if (!(index in fixture.values)) fixture.values[index] = initial;
    return [fixture.values[index], (value: any) => { fixture.values[index] = value; }];
  },
  useRef: (initial: any) => fixture.refs[fixture.refIndex++] ||= { current: initial },
  useEffect: (callback: any, deps: any[]) => {
    const index = fixture.effectIndex++;
    if (!fixture.effects[index] || deps.some((value, key) => !Object.is(value, fixture.effects[index][key]))) {
      fixture.effects[index] = deps; fixture.pending.push({ index, callback });
    }
  },
}));
vi.mock('../src/lib/firebase', () => ({ auth: { currentUser: { uid: 'customer' } } }));
vi.mock('../src/lib/ticketAppCheck', () => ({ ticketAuthHeaders: async () => ({ Authorization: 'Bearer fixture' }) }));
import { CustomerDthLookup } from '../src/components/CustomerDthLookup';
function nodes(tree: any): any[] {
  return React.isValidElement(tree) ? [tree, ...React.Children.toArray((tree.props as any).children).flatMap(nodes)] : [];
}
function render(operator = 'tata_play', subscriberId = '3012012012', uid = 'customer') {
  fixture.stateIndex = 0; fixture.refIndex = 0; fixture.effectIndex = 0;
  return nodes(CustomerDthLookup({ operator, subscriberId, user: { uid } as any, currentLang: 'en', onOperatorChange: fixture.change, onLookupStateChange: fixture.report }));
}
function effects() {
  for (const { index, callback } of fixture.pending.splice(0)) {
    fixture.cleanups[index]?.(); fixture.cleanups[index] = callback();
  }
}
function confirmMatch() {
  render(); effects();
  fixture.values[2] = 'Wrong operator';
  fixture.values[3] = { success: false, details: null, operatorMatches: [{ operator: 'airtel_dth', name: 'Airtel DTH' }] };
  render().find(node => node.type === 'button' && node.props.children === 'Switch to Airtel DTH')!.props.onClick();
}
beforeEach(() => {
  fixture.values = [true, false, '', null, '']; fixture.refs = []; fixture.effects = []; fixture.cleanups = []; fixture.pending = [];
  fixture.change.mockReset(); fixture.fetch.mockReset(); fixture.report.mockReset();
  fixture.fetch.mockImplementation(async (url: string) => ({ ok: true, json: async () => url.endsWith('/config')
    ? { enabled: true } : { success: true, details: { name: 'Customer fixture', balance: '100' } } }));
  vi.stubGlobal('fetch', fixture.fetch);
});
afterEach(() => { fixture.cleanups.forEach(cleanup => cleanup?.()); vi.unstubAllGlobals(); });

it('loads and displays account details automatically after a confirmed operator switch', async () => {
  confirmMatch(); expect(fixture.change).toHaveBeenCalledExactlyOnceWith('airtel_dth');
  render('airtel_dth'); effects();
  await vi.waitFor(() => expect(fixture.values[3]?.details?.name).toBe('Customer fixture'));
  const calls = fixture.fetch.mock.calls.filter(([url]) => url === '/api/dth-lookup');
  expect(calls).toHaveLength(1);
  expect(JSON.parse(calls[0][1].body)).toEqual({ operator: 'airtel_dth', subscriberId: '3012012012', consent: true, detectOperator: false });
  const tree = render('airtel_dth'); effects();
  expect(tree.some(node => node.type === 'dd' && node.props.children === 'Customer fixture')).toBe(true);
  expect(fixture.fetch.mock.calls.filter(([url]) => url === '/api/dth-lookup')).toHaveLength(1);
  expect(fixture.report.mock.calls.map(([event]) => event.status)).toEqual(['checking', 'verified']);
});

it('reports the detected mismatch to block recharge for the entered subscriber', async () => {
  fixture.fetch.mockImplementation(async (url: string) => ({ ok: true, json: async () => url.endsWith('/config')
    ? { enabled: true } : { success: false, details: null, operatorMatches: [{ operator: 'airtel_dth', name: 'Airtel DTH' }], error: 'Wrong operator' } }));
  render(); effects();
  const button = render().find(node => node.type === 'button' && node.props.children === 'Check');
  button!.props.onClick();
  await vi.waitFor(() => expect(fixture.report).toHaveBeenCalledWith({ operator: 'tata_play', subscriberId: '3012012012', uid: 'customer', status: 'mismatch' }));
});

it.each([
  ['a different subscriber ID', '3012999999', 'customer'],
  ['a different signed-in customer', '3012012012', 'other-customer'],
])('discards the pending lookup for %s', async (_label, id, uid) => {
  confirmMatch(); render('airtel_dth', id, uid); effects();
  await Promise.resolve();
  expect(fixture.fetch.mock.calls.filter(([url]) => url === '/api/dth-lookup')).toHaveLength(0);
});
