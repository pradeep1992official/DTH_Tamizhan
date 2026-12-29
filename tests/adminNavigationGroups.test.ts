import { expect, it } from 'vitest';
import { adminNavigationGroups } from '../src/lib/adminNavigationGroups';
it('keeps every admin destination reachable in exactly one group', () => {
  const tabs = adminNavigationGroups.flatMap(group => group.tabs);
  expect(new Set(tabs).size).toBe(tabs.length);
  expect([...tabs].sort()).toEqual(['shop', 'new-connections', 'catalog', 'tickets', 'rewards', 'technicians', 'customers', 'pending', 'recharges', 'packs', 'payments', 'reports', 'operators', 'api-test', 'approvals'].sort());
  expect(adminNavigationGroups.every(group => group.en && group.ta && group.tabs.length)).toBe(true);
});
