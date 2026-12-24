import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const h = vi.hoisted(() => ({ state: [] as any[], cursor: 0, portal: vi.fn((tree: any, _host: unknown) => tree) }));
vi.mock('react', async original => ({ ...await original<any>(),
  useState: (initial: any) => { const i = h.cursor++; if (!(i in h.state)) h.state[i] = typeof initial === 'function' ? initial() : initial;
    return [h.state[i], (value: any) => { h.state[i] = typeof value === 'function' ? value(h.state[i]) : value; }]; },
  useRef: (value: any) => ({ current: value }), useEffect: () => {},
}));
vi.mock('react-dom', () => ({ createPortal: h.portal }));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('../src/lib/firebase', () => ({ auth: null, db: null }));
import { RechargeAssistant } from '../src/components/RechargeAssistant';
function nodes(tree: any): any[] { if (Array.isArray(tree)) return tree.flatMap(nodes); if (!React.isValidElement(tree)) return []; return [tree, ...nodes((tree.props as any).children)]; }
function text(tree: any): string { if (Array.isArray(tree)) return tree.map(text).join(''); if (React.isValidElement(tree)) return text((tree.props as any).children); return typeof tree === 'string' ? tree : ''; }
const checkout = vi.fn();
const openAuth = vi.fn();
const render = (isAuthenticated = true) => { h.cursor = 0; return RechargeAssistant({ currentLang: 'en', isAuthenticated, onOpenAuth: openAuth, onCheckout: checkout }); };
beforeEach(() => {
  h.state = []; h.portal.mockClear(); checkout.mockReset(); openAuth.mockReset();
  vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
  vi.stubGlobal('document', { body: {}, getElementById: (id: string) => id });
});
afterEach(() => vi.unstubAllGlobals());
it.each([[true, 'mobile-assistance-control'], [false, 'desktop-assistance-control']] as const)(
  'renders one launcher in the %s viewport slot', (mobile, slot) => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: mobile }) });
    const tree = render();
    const launchers = nodes(tree).filter(node => node.props.className === 'recharge-chat-launcher');
    expect(launchers).toHaveLength(1);
    expect(h.portal).toHaveBeenCalledWith(launchers[0], slot);
    launchers[0].props.onClick();
    const open = render();
    expect(text(open)).toContain('Quick Recharge with AI');
    expect(text(open)).toContain('Ask in Tamil, English or Tanglish.');
  },
);
it('opens sign-in for guests instead of starting an unauthenticated assistant session', () => {
  const tree = render(false);
  nodes(tree).find(node => node.props.className === 'recharge-chat-launcher').props.onClick();
  expect(openAuth).toHaveBeenCalledOnce();
  expect(h.state[0]).toBe(false);
});
it('keeps the selected pack through Escape dismissal and reopening without triggering checkout', () => {
  let tree = render();
  nodes(tree).find(node => node.props.className === 'recharge-chat-launcher').props.onClick();
  h.state[4] = { language: 'en', state: 'awaiting_payment', plans: [{ id: 'pack-1', plan_name: 'Tamil HD', duration_months: 1, amount: 309 }],
    box: { id: 'box', nickname: 'Living room', operatorName: 'Tata Play', smartCardNumber: '1326748991' }, operator: { id: 'tata_play', name: 'Tata Play' } };
  tree = render(); nodes(tree).find(node => node.type === 'input' && node.props.type === 'radio').props.onChange();
  tree = render(); expect(text(tree)).toContain('Tamil HD'); expect(text(tree)).toContain('Ready for payment.');
  nodes(tree).find(node => node.type === 'dialog').props.onCancel();
  expect(h.state[0]).toBe(false); expect(checkout).not.toHaveBeenCalled();
  tree = render(); nodes(tree).find(node => node.props.className === 'recharge-chat-launcher').props.onClick();
  expect(text(render())).toContain('Tamil HD'); expect(h.state[7]).toBe('pack-1');
});
it('shows catalog clarification choices without offering payment or submitting an order', () => {
  render(); h.state[0] = true;
  h.state[4] = { state: 'choose_catalog_duration', language: 'en', text: 'How many months?', suggestions: ['1 months', '6 months'] };
  const tree = render();
  expect(nodes(tree).filter(node => node.type === 'button').map(node => text(node))).toContain('6 months');
  expect(nodes(tree).filter(node => node.type === 'button').some(node => /^Pay\s/.test(text(node)))).toBe(false);
  expect(checkout).not.toHaveBeenCalled();
});
it('offers an explicit support link without submitting a request or opening checkout', () => {
  render(); h.state[0] = true;
  h.state[4] = { state: 'support_help', language: 'en', text: 'Review a support request. Nothing submitted.' };
  const tree = render();
  expect(nodes(tree).find(node => node.type === 'a' && node.props.href === '/help')).toBeDefined();
  expect(checkout).not.toHaveBeenCalled();
});
