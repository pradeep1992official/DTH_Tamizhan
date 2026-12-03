import React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ values: [] as boolean[], index: 0, mobile: true }));
vi.mock('react', async original => ({ ...await original<any>(), useSyncExternalStore: () => state.mobile, useState: (initial: boolean) => {
  const index = state.index++; if (!(index in state.values)) state.values[index] = initial;
  return [state.values[index], (value: boolean) => { state.values[index] = value; }];
} }));
import { HomeServiceCard } from '../src/components/NewConnection/HomeServiceCard';
function render() { state.index = 0; return HomeServiceCard({ id: 'test', title: 'Recharge', description: 'Summary', icon: null, children: 'Full details' }); }
function nodes(tree: any): any[] { return React.isValidElement(tree) ? [tree, ...React.Children.toArray((tree.props as any).children).flatMap(nodes)] : []; }
function button() { return nodes(render()).find(node => node.type === 'button')!; }
beforeEach(() => { state.values = []; state.mobile = true; });
it('starts compact with accessible disclosure controls', () => {
  expect(button().props['aria-expanded']).toBe(false);
  expect(button().props['aria-controls']).toBe('test-content');
  expect(nodes(render()).find(node => node.props.id === 'test-content').props.hidden).toBe(true);
});
it('keeps desktop content expanded without a collapse control', () => {
  state.mobile = false;
  expect(nodes(render()).some(node => node.type === 'button')).toBe(false);
  expect(nodes(render()).find(node => node.props.id === 'test-content').props.hidden).toBe(false);
  render().props.onKeyDown({ key: 'Escape' } as any);
  expect(nodes(render()).find(node => node.props.id === 'test-content').props.hidden).toBe(false);
});
it('supports mobile tap toggling and Escape', () => {
  button().props.onClick();
  expect(button().props['aria-expanded']).toBe(true);
  button().props.onClick(); expect(button().props['aria-expanded']).toBe(false);
  button().props.onClick(); render().props.onKeyDown({ key: 'Escape' } as any);
  expect(button().props['aria-expanded']).toBe(false);
});
it('expands when resizing to desktop and restores the mobile disclosure', () => {
  expect(button().props['aria-expanded']).toBe(false);
  state.mobile = false;
  expect(nodes(render()).find(node => node.props.id === 'test-content').props.hidden).toBe(false);
  state.mobile = true;
  expect(button().props['aria-expanded']).toBe(false);
});
