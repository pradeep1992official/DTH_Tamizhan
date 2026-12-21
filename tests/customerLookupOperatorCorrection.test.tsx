import React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ values: [] as any[], index: 0 }));
vi.mock('react', async original => ({ ...await original<any>(), useEffect: () => {}, useRef: (value: any) => ({ current: value }), useState: (value: any) => {
  const index = state.index++; if (!(index in state.values)) state.values[index] = value;
  return [state.values[index], (next: any) => { state.values[index] = next; }];
} }));
import { CustomerDthLookup } from '../src/components/CustomerDthLookup';
const change = vi.fn();
function render() { state.index = 0; return CustomerDthLookup({ operator: 'tata_play', subscriberId: '3012012012', user: { uid: 'customer' } as any, currentLang: 'en', onOperatorChange: change }); }
function nodes(tree: any): any[] { return React.isValidElement(tree) ? [tree, ...React.Children.toArray((tree.props as any).children).flatMap(nodes)] : []; }
beforeEach(() => { state.values = [true, false, 'Account check failed', null, '']; change.mockReset(); });
it('waits for confirmation before switching the operator and never changes the entered ID', () => {
  nodes(render()).find(node => node.type === 'select').props.onChange({ target: { value: 'airtel_dth' } });
  expect(change).not.toHaveBeenCalled();
  const confirm = nodes(render()).find(node => node.type === 'button' && node.props.children === 'Switch to Airtel DTH');
  expect(confirm).toBeDefined();
  confirm.props.onClick(); expect(change).toHaveBeenCalledExactlyOnceWith('airtel_dth');
});
it('shows a single detected match with one action and no duplicate selector or error', () => {
  state.values[3] = { success: false, details: null, operatorMatches: [{ operator: 'airtel_dth', name: 'Airtel DTH' }], operatorCheckComplete: false };
  const tree = nodes(render());
  expect(tree.some(node => node.type === 'select')).toBe(false);
  expect(tree.some(node => node.props.role === 'alert')).toBe(false);
  const switchButtons = tree.filter(node => node.type === 'button' && node.props.children === 'Switch to Airtel DTH');
  expect(switchButtons).toHaveLength(1);
  expect(change).not.toHaveBeenCalled();
  switchButtons[0].props.onClick(); expect(change).toHaveBeenCalledExactlyOnceWith('airtel_dth');
});
it('places the lookup action beside the supplied input without a checkbox row', () => {
  state.index = 0;
  const tree = nodes(CustomerDthLookup({ operator: 'tata_play', subscriberId: '3012012012', user: { uid: 'customer' } as any, currentLang: 'en', input: <input id="subscriber-fixture" /> }));
  const row = tree.find(node => node.props.className === 'customer-lookup-input-row');
  const controls = nodes(row);
  expect(controls.some(node => node.props.id === 'subscriber-fixture')).toBe(true);
  expect(controls.find(node => node.type === 'button').props.disabled).toBe(false);
  expect(tree.some(node => node.type === 'input' && node.props.type === 'checkbox')).toBe(false);
});
it('preserves the subscriber input for guests when lookup is unavailable', () => {
  state.values[0] = false; state.index = 0;
  const tree = nodes(CustomerDthLookup({ operator: 'tata_play', subscriberId: '3012012012', user: null, currentLang: 'en', input: <input id="subscriber-fixture" /> }));
  expect(tree.some(node => node.props.id === 'subscriber-fixture')).toBe(true);
  expect(tree.some(node => node.type === 'button')).toBe(false);
});
