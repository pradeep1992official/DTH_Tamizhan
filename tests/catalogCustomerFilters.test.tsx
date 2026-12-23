import React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { seedCatalog } from './fixtures/newConnectionCatalog';
import { visibleCatalog } from '../src/lib/newConnectionBrowse';
import { packPackageType } from '../src/lib/newConnectionCatalog';
const state = vi.hoisted(() => ({ values: [] as any[], cursor: 0 }));
vi.mock('react', async original => ({ ...await original<any>(),
  useState: (initial: any) => { const index = state.cursor++; if (!(index in state.values)) state.values[index] = typeof initial === 'function' ? initial() : initial; return [state.values[index], (value: any) => { state.values[index] = typeof value === 'function' ? value(state.values[index]) : value; }]; },
  useMemo: (compute: () => unknown) => compute(), useId: () => 'catalog-filters',
  useRef: (initial: any) => ({ current: initial }),
  useEffect: () => {},
}));
import { CatalogPage } from '../src/components/NewConnection/CatalogPage';
const data = seedCatalog(); data.packs[0].boxType = 'Android'; const items = visibleCatalog(data);
const props = { data, items, lang: 'en' as const, selected: [], limit: false, onToggle: vi.fn(), onRemove: vi.fn(), onValidity: vi.fn(), onClear: vi.fn() };
function nodes(tree: any): any[] { if (Array.isArray(tree)) return tree.flatMap(nodes); if (!React.isValidElement(tree)) return []; return [tree, ...nodes((tree.props as any).children)]; }
function text(tree: any): string { return Array.isArray(tree) ? tree.map(text).join('') : React.isValidElement(tree) ? text((tree.props as any).children) : typeof tree === 'string' || typeof tree === 'number' ? String(tree) : ''; }
const render = () => { state.cursor = 0; return nodes(CatalogPage(props)); };
const select = (name: string, value: string) => render().find(n => n.type === 'select' && n.props['aria-label'] === name)!.props.onChange({ target: { value } });
const count = () => render().filter(n => n.type === 'article' && n.props.className === 'connection-pack').length;
const choose = (label: string) => render().find(n => n.type === 'button' && n.props.className?.includes('connection-dish-option') && text(n).includes(label))!.props.onClick();
beforeEach(() => { state.values = []; state.cursor = 0; });

it('asks about the dish before showing packs, maps the answer to package type, and allows changing it', () => {
  expect(count()).toBe(0);
  const question = render().find(n => n.props.className === 'connection-dish-question');
  expect(text(question)).toContain('Do you already have a dish at home?');
  expect(nodes(question).find(n => n.type === 'img' && n.props.src === '/dish-antenna.png')).toBeDefined();
  expect(text(question)).toContain('Keep your dish; add a new set-top box.');
  expect(text(question)).not.toContain('Check compatibility');
  choose('Yes, I have a dish');
  const onlyBoxItems = items.filter(item => packPackageType(item.pack) === 'only_box');
  expect(count()).toBe(onlyBoxItems.length);
  expect(render().some(n => n.type === 'select' && n.props['aria-label'] === 'Box type')).toBe(false);
  select('Brand', data.brands[0].id);
  expect(count()).toBe(onlyBoxItems.filter(item => item.brand.id === data.brands[0].id).length);
  select('Brand', '');
  expect(count()).toBe(onlyBoxItems.length);
  expect(render().find(n => n.type === 'select' && n.props['aria-label'] === 'Brand').props.value).toBe('');
  render().find(n => n.type === 'button' && n.props.className === undefined && text(n) === 'Change answer')!.props.onClick();
  expect(count()).toBe(0);
  choose("I'm not sure");
  expect(count()).toBe(items.length);
  render().find(n => n.type === 'button' && n.props.className === undefined && text(n) === 'Change answer')!.props.onClick();
  choose('No, I need everything');
  expect(count()).toBe(items.filter(item => packPackageType(item.pack) === 'full_set').length);
});

it('resets catalog filters without discarding the dish answer', () => {
  choose('Yes, I have a dish');
  select('Brand', data.brands[1].id); select('Picture quality', 'unavailable');
  expect(count()).toBe(0);
  render().find(n => n.type === 'button' && n.props.onClick && text(n).toLowerCase().includes('reset'))!.props.onClick();
  expect(count()).toBe(items.filter(item => packPackageType(item.pack) === 'only_box').length);
  expect(render().find(n => n.type === 'button' && text(n) === 'Change answer')).toBeDefined();
});
