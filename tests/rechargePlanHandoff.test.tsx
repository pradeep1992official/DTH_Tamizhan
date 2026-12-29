import React from 'react';
vi.mock('../src/lib/useRewards', async () => { const { defaultRewardsSettings } = await import('../src/lib/rewards'); return { useRewardsSettings: () => ({ settings: defaultRewardsSettings, ready: f.rewardsReady }) }; });
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const f=vi.hoisted(()=>({states:[] as any[],refs:[] as any[],effects:[] as any[],pending:[] as any[],i:0,r:0,e:0,catalog:null as any,pay:vi.fn(),check:vi.fn(),rewardsReady:true,savedConnections:[] as any[],quickRecharge:false}));
vi.mock('react',async original=>({...await original<any>(),useState:(initial:any)=>{const i=f.i++;if(!(i in f.states))f.states[i]=typeof initial==='function'?initial():initial;return[f.states[i],(v:any)=>f.states[i]=typeof v==='function'?v(f.states[i]):v]},useRef:(initial:any)=>f.refs[f.r++]||={current:initial},useEffect:(fn:any,deps:any[])=>{const i=f.e++;if(!f.effects[i]||deps.some((d,j)=>!Object.is(d,f.effects[i][j]))){f.effects[i]=deps;f.pending.push(fn)}}}));
vi.mock('../src/lib/planCatalogService',async original=>({...await original<any>(),PlanCatalogService:{subscribeToPlans:(callback:any)=>{f.catalog=callback;return()=>{}},getRecommendedPlan:(plans:any[],operator:string,type:string,duration:number)=>plans.find(p=>p.operator===operator&&p.pack_type===type&&p.duration_months===duration)}}));
vi.mock('../src/lib/rechargeVerification', () => ({ checkRechargeSubscriber: f.check }));
import {RechargeCheckDetails} from '../src/components/RechargeCheckDetails';
import {RechargeFlow} from '../src/components/RechargeFlow';
import { Select, SelectContent } from '../src/components/ui/select';
import {getOperatorTheme} from '../src/lib/theme';
import { rechargeRecommendations, type PreviousRecharge } from '../src/lib/rechargeRecommendations';
import { defaultRewardsSettings } from '../src/lib/rewards';
import type { PlanCatalogItem } from '../src/types';
const prefillFixture = { operator: 'tata_play', smartCardNumber: '1234567890' } as any;
const base={operator:'tata_play',amount:300,plan_name:'Test pack',channel_list:[],genre_tags:['tamil'],channel_count:50,hd_channel_count:10};
const plans=[{...base,id:'default',pack_type:'HD',duration_months:6},{...base,id:'chosen-sd',plan_name:'Chosen SD pack',pack_type:'SD',duration_months:1},{...base,id:'chosen-hd',plan_name:'Chosen HD pack',pack_type:'HD',duration_months:3}];
const nodes=(t:any):any[]=>Array.isArray(t)?t.flatMap(nodes):React.isValidElement(t)?[t,...nodes((t.props as any).children)]:[];
function draw(id:string, previousRecharge?: PreviousRecharge){f.i=0;f.r=0;f.e=0;return nodes(RechargeFlow({currentLang:'en',user:{uid:'owner'} as any,savedConnections:f.savedConnections,initialPlanId:id,prefillConnection:prefillFixture,previousRecharge,quickRecharge:f.quickRecharge,selectedOpId:'tata_play',onSelectOpId:()=>{},onInitiatePayment:f.pay,currentTheme:getOperatorTheme('tata_play')}))}
function settle(id:string, previousRecharge?: PreviousRecharge){let tree=draw(id, previousRecharge);for(let n=0;n<6&&f.pending.length;n++){for(const fn of f.pending.splice(0))fn();tree=draw(id, previousRecharge)}return tree}
beforeEach(()=>{f.states=[];f.refs=[];f.effects=[];f.pending=[];f.rewardsReady=true;f.savedConnections=[];f.quickRecharge=false;vi.clearAllMocks();vi.stubGlobal('window',{addEventListener:()=>{},removeEventListener:()=>{}});vi.stubGlobal('fetch',vi.fn(async()=>({json:async()=>({success:true,operators:[{id:'tata_play',name:'Tata Play',isEnabled:true}]})})));});
afterEach(()=>vi.unstubAllGlobals());
it.each(['chosen-sd','chosen-hd'])('restores %s after async catalogue arrival and pays for that exact plan',async id=>{settle(id);await new Promise(resolve=>setTimeout(resolve,0));f.catalog(plans);const tree=settle(id);const button=tree.find(n=>n.props.id==='proceed-to-pay-btn');expect(button.props.disabled).toBe(false);button.props.onClick();expect(f.pay.mock.calls[0][0]).toMatchObject({id,price:300,duration_months:id==='chosen-sd'?1:3});expect(f.pay.mock.calls[0][3]).toBe('1234567890')});
it('does not substitute the default plan when the requested plan is missing',()=>{settle('removed-plan');f.catalog(plans);const tree=settle('removed-plan');expect(tree.find(n=>n.props.id==='proceed-to-pay-btn').props.disabled).toBe(true);expect(f.pay).not.toHaveBeenCalled()});
it('shows the discounted six-month total while preserving the original plan for server checkout',async()=>{
  settle('default');await new Promise(resolve=>setTimeout(resolve,0));f.catalog(plans);const tree=settle('default');
  const total=tree.find(n=>n.props.id==='total-payable');
  expect(total.props.children.props.children).toContain('270');
  tree.find(n=>n.props.id==='proceed-to-pay-btn').props.onClick();
  expect(f.pay.mock.calls[0][0]).toMatchObject({id:'default',price:300,duration_months:6});
});
it('switches from HD to SD in the compact selector and uses an available duration', async () => {
  settle(''); await new Promise(resolve => setTimeout(resolve, 0)); f.catalog(plans);
  let tree = settle('');
  expect(tree.some(node => node.props.id === 'recommended-packs-tab' || node.props.id === 'change-plan-tab')).toBe(false);
  const types = tree.find(node => node.props.className === 'recharge-simple-types');
  expect(tree.some(node => node.props.id === 'recharge-validity')).toBe(true);
  expect(tree.some(node => node.type === Select)).toBe(true);
  nodes(types).find(node => node.type === 'button' && node.props.children === 'SD').props.onClick();
  tree = settle('');
  expect(nodes(tree.find(node => node.props.id === 'recharge-validity')).find(node => node.props['data-duration'] === 1).props['aria-pressed']).toBe(true);
  tree.find(node => node.props.id === 'proceed-to-pay-btn').props.onClick();
  expect(f.pay.mock.calls[0][0]).toMatchObject({ id: 'chosen-sd', duration_months: 1 });
});
it('replaces validity with an amount input and sends the custom recharge amount', async () => {
  settle(''); await new Promise(resolve => setTimeout(resolve, 0)); f.catalog(plans);
  let tree = settle('');
  const types = tree.find(node => node.props.className === 'recharge-simple-types');
  nodes(types).find(node => node.type === 'button' && node.props.children === 'Enter amount').props.onClick();
  tree = settle('');
  expect(tree.some(node => node.props.id === 'recharge-validity')).toBe(false);
  expect(tree.find(node => node.props.id === 'proceed-to-pay-btn').props.disabled).toBe(true);
  tree.find(node => node.props.id === 'custom-amount-input').props.onChange({ target: { value: '350' } });
  tree = settle('');
  tree.find(node => node.props.id === 'proceed-to-pay-btn').props.onClick();
  expect(f.pay.mock.calls[0][0]).toMatchObject({ price: 350 });
});
it('checks on review, prevents double-clicks and displays a short mismatch beside Review', async () => {
  settle('default'); await new Promise(resolve => setTimeout(resolve, 0)); f.catalog(plans);
  let reject!: (error: Error) => void;
  f.pay.mockImplementationOnce(() => new Promise<void>((_resolve, fail) => { reject = fail; }));
  let tree = settle('default'); const button = tree.find(node => node.props.id === 'proceed-to-pay-btn');
  expect(tree.some(node => String(node.props.className || '').includes('recharge-review-notice'))).toBe(false);
  const pending = button.props.onClick();
  tree = settle('default');
  expect(tree.find(node => node.props.id === 'proceed-to-pay-btn').props.disabled).toBe(true);
  await button.props.onClick(); expect(f.pay).toHaveBeenCalledOnce();
  reject(new Error('This customer ID was not found with Tata Play. Check the ID and operator.'));
  await pending; tree = settle('default');
  expect(tree.some(node => node.props.role === 'alert' && String(node.props.children).includes('not found with Tata Play'))).toBe(true);
  expect(tree.find(node => node.props.id === 'proceed-to-pay-btn').props.disabled).toBe(false);
});
it('invalidates a pending verification when the customer changes the ID', async () => {
  settle('default'); await new Promise(resolve => setTimeout(resolve, 0)); f.catalog(plans);
  let resolve!: () => void;
  f.pay.mockImplementationOnce(() => new Promise<void>(done => { resolve = done; }));
  let tree = settle('default'); const pending = tree.find(node => node.props.id === 'proceed-to-pay-btn').props.onClick();
  const stillCurrent = f.pay.mock.calls[0][5]; expect(stillCurrent()).toBe(true);
  tree.find(node => node.props.id === 'smart-card-input').props.onChange({ target: { value: '1234567891' } });
  tree = settle('default'); expect(stillCurrent()).toBe(false);
  resolve(); await pending;
});
it('shows only available durations and changes the selected plan', async () => {
  settle(''); await new Promise(resolve => setTimeout(resolve, 0)); f.catalog(plans);
  let tree = settle('');
  const choices = nodes(tree.find(node => node.props.id === 'recharge-validity')).filter(node => node.type === 'button');
  expect(choices.map(node => node.props['data-duration'])).toEqual([3, 6]);
  expect(choices.find(node => node.props['data-duration'] === 6).props['aria-pressed']).toBe(true);
  choices.find(node => node.props['data-duration'] === 3).props.onClick();
  tree = settle(''); tree.find(node => node.props.id === 'proceed-to-pay-btn').props.onClick();
  expect(f.pay.mock.calls[0][0]).toMatchObject({ id: 'chosen-hd', duration_months: 3 });
});

it('hides the save prompt for a saved subscriber and shows it after entering a new ID', async () => {
  f.savedConnections = [{ ...prefillFixture, user_id: 'owner' }];
  settle(''); await new Promise(resolve => setTimeout(resolve, 0)); f.catalog(plans);
  const tree = settle('');
  expect(tree.some(node => node.props.className === 'checkout-save-connection')).toBe(false);
  tree.find(node => node.props.id === 'proceed-to-pay-btn').props.onClick();
  expect(f.pay.mock.calls[0][4]).toBe(false);
  tree.find(node => node.props.id === 'smart-card-input').props.onChange({ target: { value: '1234567891' } });
  expect(settle('').some(node => node.props.className === 'checkout-save-connection')).toBe(true);
});

it('starts with a collapsed connection editor for a saved box and keeps the subscriber input mounted', async () => {
  settle(''); await new Promise(resolve => setTimeout(resolve, 0));
  const tree = settle('');
  const fields = tree.find(node => node.type === 'details' && node.props.id === 'recharge-connection-details');
  expect(fields).toBeDefined();
  expect(fields.props.open).toBeUndefined();
  expect(nodes(fields).some(node => node.props.id === 'smart-card-input')).toBe(true);
  expect(tree.some(node => node.props.className === 'task-language')).toBe(false);
});
it('uses a viewport-constrained dropdown and preserves the selected pack at checkout', async () => {
  settle('default'); await new Promise(resolve => setTimeout(resolve, 0));
  f.catalog([...plans, { ...plans[0], id: 'alternate-hd', plan_name: 'Another HD pack with a long name', amount: 350 }]);
  let tree = settle('default');
  const menu = tree.find(node => node.type === SelectContent);
  expect(menu.props.position).toBe('popper'); expect(menu.props.collisionPadding).toBe(12);
  expect(nodes(menu).some(node => node.type === 'span' && React.Children.toArray(node.props.children).some(value => typeof value === 'string' && value.trim() === '?'))).toBe(false);
  tree.find(node => node.type === Select).props.onValueChange('alternate-hd');
  tree = settle('default'); tree.find(node => node.props.id === 'proceed-to-pay-btn').props.onClick();
  expect(f.pay.mock.calls[0][0]).toMatchObject({ id: 'alternate-hd', price: 350 });
});

const previous: PreviousRecharge = {
  orderId: 'previous', user_id: 'owner', operator: 'tata_play', operatorName: 'Tata Play',
  smartCardNumber: '1234567890', amount: 279, packId: 'pack-1', packName: 'Family SD',
  packValidity: '1 month', createdAt: '2026-12-01',
};
const repeatPlans: PlanCatalogItem[] = [
  { ...base, operator: 'tata_play', plan_name: 'Family SD', pack_type: 'SD', plan_family: 'family', updated_at: '', updated_by: '', is_recommended: false, id: 'pack-1', duration_months: 1, amount: 279 },
];
for (const [duration_months, amount] of [[3, 799], [6, 1396], [12, 2791]] as const) {
  repeatPlans.push({ ...repeatPlans[0], id: `pack-${duration_months}`, duration_months, amount });
}

it.each([[1, 6], [3, 6], [6, 12], [12, 12]])('uses %s-month history to recommend %s months', (previousMonths, expectedMonths) => {
  const result = rechargeRecommendations(repeatPlans, { ...previous, packId: `pack-${previousMonths}` }, defaultRewardsSettings);
  expect(result.recommendedId).toBe(`pack-${expectedMonths}`);
  expect(result.options.map(({ payable, savings, bestValue }) => [payable, savings, bestValue])).toEqual([
    [279, 0, false], [799, 38, false], [1366, 308, false], [2731, 617, true],
  ]);
});

it('handles custom amounts and discontinued packs without using unrelated prices as a savings baseline', () => {
  expect(rechargeRecommendations(repeatPlans, { ...previous, packId: 'custom' }, defaultRewardsSettings).recommendedId).toBe('pack-6');
  const substitute = { ...repeatPlans[2], id: 'substitute', plan_name: 'Family Plus SD', plan_family: 'plus' };
  const unrelatedMonthly = { ...repeatPlans[0], plan_name: 'Sports SD', amount: 600 };
  const result = rechargeRecommendations([substitute, unrelatedMonthly], { ...previous, packId: 'removed', packValidity: '6 months', amount: 1366 }, defaultRewardsSettings);
  expect(result).toMatchObject({ unavailable: true, recommendedId: 'substitute' });
  expect(result.options.map(({ savings, bestValue }) => [savings, bestValue])).toEqual([[0, false], [0, false]]);
  const expensiveAnnual = { ...repeatPlans[3], amount: 3000 };
  expect(rechargeRecommendations([...repeatPlans.slice(0, 3), expensiveAnnual], previous, defaultRewardsSettings).options.at(-1)?.bestValue).toBe(false);
});

it('omits unverified discount prices and uses catalog pricing when discounts are disabled', () => {
  expect(rechargeRecommendations(repeatPlans, previous, null).options.map(({ payable }) => payable)).toEqual([279, 799, null, null]);
  const noDiscounts = rechargeRecommendations(repeatPlans, previous, { ...defaultRewardsSettings, enabled: false });
  expect(noDiscounts.options.at(-1)).toMatchObject({ payable: 2791, savings: 557 });
  const costlySixMonths = { ...repeatPlans[2], amount: 1800 };
  expect(rechargeRecommendations([repeatPlans[0], costlySixMonths], previous, defaultRewardsSettings).recommendedId).toBe('pack-1');
});

it('opens a saved connection with highlighted cards and leaves selection to the customer', async () => {
  f.quickRecharge = true;
  settle('');
  await new Promise(resolve => setTimeout(resolve, 0));
  f.catalog(repeatPlans);
  let tree = settle('');
  expect(tree.some(node => node.props.className === 'recharge-simple-types')).toBe(false);
  const cards = tree.filter(node => node.props.className === 'recharge-repeat-option');
  expect(cards[2].props['data-recommended']).toBe('true');
  expect(tree.filter(node => node.props.name === 'repeat-recharge-plan').every(node => !node.props.checked)).toBe(true);
  expect(tree.some(node => node.props.className === 'recharge-payment-actions is-pinned')).toBe(false);
  expect(tree.find(node => node.props.id === 'proceed-to-pay-btn').props.disabled).toBe(true);
  tree.find(node => node.type === 'button' && React.Children.toArray(node.props.children).includes('Browse all packs')).props.onClick();
  tree = settle('');
  expect(tree.some(node => node.props.className === 'recharge-simple-types')).toBe(true);
  tree.find(node => node.type === 'button' && node.props.children === 'Back to recommended packs').props.onClick();
  tree = settle('');
  tree.filter(node => node.props.name === 'repeat-recharge-plan')[2].props.onChange();
  tree = settle('');
  const summary = tree.find(node => node.props.className === 'recharge-payment-actions is-pinned');
  expect(nodes(summary).find(node => node.props.id === 'total-payable').props.children.props.children).toContain('1,366');
  expect(nodes(summary).filter(node => node.props.id === 'proceed-to-pay-btn')).toHaveLength(1);
  tree.find(node => node.props.id === 'proceed-to-pay-btn').props.onClick();
  expect(f.pay.mock.calls[0][0]).toMatchObject({ id: 'pack-6', duration_months: 6, price: 1396 });
  expect(f.pay.mock.calls[0].slice(3, 5)).toEqual(['1234567890', false]);
});

it('prefers the saved pack family when there is no previous transaction', () => {
  const cheaper = { ...repeatPlans[0], id: 'other', plan_family: 'other', plan_name: 'Other SD', amount: 100, is_recommended: true };
  const offer = rechargeRecommendations([cheaper, ...repeatPlans], undefined, defaultRewardsSettings, 'Family SD');
  expect(offer.options.map(({ plan }) => plan.id)).toEqual(['pack-1', 'pack-3', 'pack-6', 'pack-12']);
});

it('offers longer HD packs beside a monthly-only option and requires a new pack choice', async () => {
  f.quickRecharge = true;
  settle('');
  await new Promise(resolve => setTimeout(resolve, 0));
  f.catalog([repeatPlans[0], { ...plans[0], plan_family: 'another-hd-pack' }]);
  let tree = settle('');
  expect(tree.filter(node => node.props.name === 'repeat-recharge-plan')).toHaveLength(1);
  tree.find(node => node.props.className === 'recharge-hd-discovery').props.onClick();
  tree = settle('');
  expect(tree.filter(node => node.props['data-duration']).map(node => node.props['data-duration'])).toEqual([6]);
  const pack = tree.find(node => node.type === Select);
  expect(pack.props.value).toBe('');
  expect(pack.props.disabled).toBe(false);
  expect(tree.find(node => node.props.id === 'proceed-to-pay-btn').props.disabled).toBe(true);
  pack.props.onValueChange('default');
  tree = settle('');
  expect(tree.find(node => node.props.id === 'proceed-to-pay-btn').props.disabled).toBe(false);
  expect(f.pay).not.toHaveBeenCalled();
  tree.find(node => node.type === 'button' && node.props.children === 'Back to recommended packs').props.onClick();
  expect(settle('').filter(node => node.props.name === 'repeat-recharge-plan')).toHaveLength(1);
});

it('preselects the previous pack and lets the customer switch to the recommendation before review', async () => {
  settle('', previous);
  await new Promise(resolve => setTimeout(resolve, 0));
  f.catalog(repeatPlans);
  let tree = settle('', previous);
  const cards = tree.filter(node => node.props.className === 'recharge-repeat-option');
  const cardText = (node: React.ReactNode): string => Array.isArray(node) ? node.map(cardText).join(' ') :
    React.isValidElement<{ children?: React.ReactNode }>(node) ? cardText(node.props.children) :
      typeof node === 'string' ? node : '';
  expect(cardText(cards[2])).toContain('₹1,366');
  expect(cardText(cards[2])).toContain('₹227.67');
  expect(cardText(cards[2]).replace(/\s+/g, ' ')).toContain('Save ₹308');
  expect(cardText(cards[2])).toContain('Recommended');
  expect(cardText(cards[3])).toContain('₹2,731');
  expect(cardText(cards[3])).toContain('₹227.58');
  expect(cardText(cards[3]).replace(/\s+/g, ' ')).toContain('Save ₹617');
  expect(cardText(cards[3])).toContain('Best value');
  let choices = tree.filter(node => node.props.name === 'repeat-recharge-plan');
  expect(choices.map(node => node.props.checked)).toEqual([true, false, false, false]);
  choices[2].props.onChange();
  tree = settle('', previous);
  choices = tree.filter(node => node.props.name === 'repeat-recharge-plan');
  expect(choices[2].props.checked).toBe(true);
  expect(f.pay).not.toHaveBeenCalled();
  tree.find(node => node.props.id === 'proceed-to-pay-btn').props.onClick();
  expect(f.pay.mock.calls[0][0]).toMatchObject({ id: 'pack-6', duration_months: 6, price: 1396 });
  expect(f.pay.mock.calls[0][3]).toBe(previous.smartCardNumber);
});

it('prefills the exact previous custom recharge amount for review', async () => {
  const custom = { ...previous, packId: 'custom', amount: 345 };
  settle('', custom);
  await new Promise(resolve => setTimeout(resolve, 0));
  f.catalog(repeatPlans);
  const tree = settle('', custom);
  expect(tree.find(node => node.props.id === 'custom-amount-input').props.value).toBe('345');
  expect(f.pay).not.toHaveBeenCalled();
  tree.find(node => node.props.id === 'proceed-to-pay-btn').props.onClick();
  expect(f.pay.mock.calls[0][0]).toMatchObject({ price: 345 });
});

it('shows an invalid previous top-up as history and leaves the new amount empty', async () => {
  const custom = { ...previous, packId: 'custom', amount: 10 };
  settle('', custom);
  await new Promise(resolve => setTimeout(resolve, 0));
  f.catalog(repeatPlans);
  let tree = settle('', custom);
  const amount = tree.find(node => node.props.id === 'custom-amount-input');
  expect(amount.props.value).toBe('');
  expect(tree.some(node => React.Children.toArray(node.props.children).includes('Rs. 10'))).toBe(true);
  expect(tree.some(node => typeof node.props.children === 'string' && node.props.children.includes('₹50 minimum'))).toBe(true);
  expect(tree.some(node => node.props.children === 'Recommended')).toBe(true);
  expect(tree.find(node => node.props.id === 'proceed-to-pay-btn').props.disabled).toBe(true);
  amount.props.onChange({ target: { value: '50' } });
  tree = settle('', custom);
  expect(tree.find(node => node.props.id === 'proceed-to-pay-btn').props.disabled).toBe(false);
  tree.find(node => node.props.id === 'proceed-to-pay-btn').props.onClick();
  expect(f.pay.mock.calls[0][0]).toMatchObject({ price: 50 });
});

it('holds the custom amount and recommendations together until catalog and prices are ready', async () => {
  const custom = { ...previous, packId: 'custom', amount: 345 };
  f.rewardsReady = false;
  let tree = settle('', custom);
  expect(tree.some(node => node.props.className === 'recharge-options-placeholder')).toBe(true);
  expect(tree.some(node => node.props.id === 'custom-amount-input')).toBe(false);
  await new Promise(resolve => setTimeout(resolve, 0));
  f.catalog(repeatPlans);
  tree = settle('', custom);
  expect(tree.some(node => node.props.className === 'recharge-options-placeholder')).toBe(true);
  expect(tree.some(node => node.props.id === 'custom-amount-input')).toBe(false);
  f.rewardsReady = true;
  tree = settle('', custom);
  expect(tree.some(node => node.props.name === 'repeat-recharge-plan')).toBe(true);
  expect(tree.find(node => node.props.id === 'custom-amount-input').props.value).toBe('345');
});

it('shows provider details only after explicit Check and clears the display when the subscriber changes', async () => {
  settle('default'); await new Promise(resolve => setTimeout(resolve, 0)); f.catalog(plans);
  f.check.mockResolvedValueOnce({ proof: 'verified-proof', details: { name: 'Example customer', last_recharge_date: '25/12/2026' } });
  let tree = settle('default');
  expect(tree.some(node => node.type === RechargeCheckDetails)).toBe(false);
  await tree.find(node => node.props.className === 'recharge-id-check').props.onClick();
  tree = settle('default');
  const result = tree.find(node => node.type === RechargeCheckDetails);
  expect(result.props.details).toEqual({ name: 'Example customer', last_recharge_date: '25/12/2026' });
  expect(f.check).toHaveBeenCalledWith('tata_play', '1234567890', 'Tata Play', 'en', expect.any(AbortSignal));
  expect(f.pay).not.toHaveBeenCalled();
  tree.find(node => node.props.id === 'smart-card-input').props.onChange({ target: { value: '1234567891' } });
  expect(draw('default').some(node => node.type === RechargeCheckDetails)).toBe(false);
});
