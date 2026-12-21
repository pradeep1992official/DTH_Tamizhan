import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({ values: [] as any[], refs: [] as any[], index: 0, refIndex: 0, refresh: vi.fn(), toast: vi.fn() }));
vi.mock('react', async original => ({ ...await original<any>(),
  useState: (initial: any) => {
    const index = f.index++;
    if (!(index in f.values)) f.values[index] = initial;
    return [f.values[index], (value: any) => { f.values[index] = typeof value === 'function' ? value(f.values[index]) : value; }];
  },
  useRef: (initial: any) => f.refs[f.refIndex++] ||= { current: initial },
}));
vi.mock('react-router-dom', () => ({ useSearchParams: () => [new URLSearchParams(), vi.fn()] }));
import { CustomersTab } from '../src/components/Admin/tabs/CustomersTab';
import { Dialog } from '../src/components/ui/dialog';
const customer = { id: 'airtel_dth_3015222222', customerName: 'Customer', registeredMobile: '9876543210', smartCardNumber: '3015222222', operator: 'airtel_dth', activePackName: 'HD' } as any;
function nodes(tree: any): any[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return React.isValidElement(tree) ? [tree, ...nodes((tree.props as any).children)] : [];
}
function render() {
  f.index = 0; f.refIndex = 0;
  return nodes(CustomersTab({ customers: [customer], custLoading: false, customersError: null, onRefresh: f.refresh, getAuthHeaders: async () => ({ Authorization: 'Bearer fixture' }), currentTheme: { isLightMode: true } as any, currentLang: 'en', showToast: f.toast }));
}
function open() { render().find(node => node.type === 'button' && node.props.children === 'Delete').props.onClick(); return render(); }
const confirm = (tree: any[]) => tree.find(node => node.type === 'button' && node.props.children === 'Delete customer');
beforeEach(() => { f.values = []; f.refs = []; f.refresh.mockClear(); f.toast.mockClear(); });
afterEach(() => vi.unstubAllGlobals());
it('requires confirmation and allows cancellation without sending a request', () => {
  const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
  const tree = open(); expect(tree.find(node => node.type === Dialog).props.open).toBe(true);
  tree.find(node => node.type === 'button' && node.props.children === 'Cancel').props.onClick();
  expect(render().find(node => node.type === Dialog).props.open).toBe(false); expect(fetcher).not.toHaveBeenCalled();
});
it('sends the selected identifier with admin credentials and refreshes after success', async () => {
  const fetcher = vi.fn(async () => new Response(JSON.stringify({ success: true }))); vi.stubGlobal('fetch', fetcher);
  await confirm(open()).props.onClick();
  expect(fetcher).toHaveBeenCalledWith('/api/admin/customers/delete', expect.objectContaining({ method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer fixture' }), body: JSON.stringify({ customerId: customer.id }) }));
  expect(f.refresh).toHaveBeenCalledOnce(); expect(f.toast).toHaveBeenCalledOnce();
  expect(render().some(node => node.type === 'button' && node.props.children === 'Delete')).toBe(false);
});
it('retains the customer and dialog after a server failure', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>Unavailable</html>', { status: 503 })));
  await confirm(open()).props.onClick(); const tree = render();
  expect(tree.find(node => node.props.role === 'alert').props.children).toContain('HTTP 503');
  expect(tree.find(node => node.type === Dialog).props.open).toBe(true); expect(f.refresh).not.toHaveBeenCalled();
});
it('prevents duplicate requests before the first request completes', async () => {
  let finish!: (response: Response) => void;
  const fetcher = vi.fn(() => new Promise<Response>(resolve => { finish = resolve; })); vi.stubGlobal('fetch', fetcher);
  const button = confirm(open()); const first = button.props.onClick(); await button.props.onClick();
  expect(fetcher).toHaveBeenCalledOnce(); finish(new Response(JSON.stringify({ success: true }))); await first;
});
