import React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({ states: [] as any[], refs: [] as any[], cursor: 0, refCursor: 0, signin: vi.fn(), google: vi.fn(), signup: vi.fn(), close: vi.fn(), success: vi.fn() }));
vi.mock('react', async original => ({ ...await original<any>(),
  useState: (initial: any) => {
    const index = fixture.cursor++;
    if (!(index in fixture.states)) fixture.states[index] = typeof initial === 'function' ? initial() : initial;
    return [fixture.states[index], (value: any) => {
      fixture.states[index] = typeof value === 'function' ? value(fixture.states[index]) : value;
    }];
  },
  useRef: (initial: any) => fixture.refs[fixture.refCursor++] ||= { current: initial },
  useEffect: () => {},
}));
vi.mock('firebase/auth', async original => ({ ...await original<any>(), signInWithPopup: fixture.google, GoogleAuthProvider: class { setCustomParameters() {} } }));
vi.mock('../src/lib/firebase', () => ({ auth: { currentUser: null }, db: null, isFirebaseConfigured: true }));
vi.mock('../src/lib/signInMethods', async original => ({ ...await original<any>(), emailSignIn: fixture.signin, emailSignUp: fixture.signup }));
vi.mock('../src/lib/useRewards', () => ({ savedReferralCode: () => '', saveReferralCode: vi.fn() }));

import { AuthModal } from '../src/components/AuthModal';
import { Button } from '../src/components/ui/button';
import { Input } from '../src/components/ui/input';
import { DialogTitle } from '../src/components/ui/dialog';

function nodes(tree: any): any[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return React.isValidElement(tree) ? [tree, ...nodes((tree.props as any).children)] : [];
}
function text(tree: any): string {
  if (Array.isArray(tree)) return tree.map(text).join('');
  if (React.isValidElement(tree)) return (tree.props as any)['aria-hidden'] ? '' : text((tree.props as any).children);
  return typeof tree === 'string' ? tree : '';
}
function draw() {
  fixture.cursor = 0; fixture.refCursor = 0;
  return nodes(AuthModal({ isOpen: true, onClose: fixture.close, onSuccess: fixture.success, currentLang: 'en' }));
}
function click(label: string) {
  const button = draw().find(node => node.type === Button && (node.props['aria-label'] || text(node)) === label);
  expect(button, label).toBeDefined(); button.props.onClick();
}
const has = (label: string) => draw().some(node => text(node) === label);
function fill(type: string, value: string) {
  draw().find(node => node.type === Input && node.props.type === type).props.onChange({ target: { value } });
}
function submit() { draw().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); }
async function rejectedEmail(code = 'auth/invalid-credential') {
  fixture.signin.mockRejectedValueOnce({ code });
  click('Continue with email'); fill('email', 'customer@example.com'); fill('password', 'incorrect-password'); submit();
  await vi.waitFor(() => expect(fixture.signin).toHaveBeenCalled());
  await vi.waitFor(() => expect(draw().some(node => node.props.role === 'alert')).toBe(true));
}

beforeEach(() => { fixture.states = []; fixture.refs = []; vi.clearAllMocks(); });

it('starts with one continue screen and no sign-in or create-account tabs', () => {
  expect(text(draw().find(node => node.type === DialogTitle))).toBe('Continue to DTH Tamizhan');
  expect(draw().some(node => node.props.className === 'signin-methods')).toBe(false);
  for (const method of ['Google', 'phone', 'email']) expect(has(`Continue with ${method}`)).toBe(true);
  expect(has('Have a referral code?')).toBe(false); expect(has('Email address')).toBe(false);
  const tree = draw();
  expect(tree.findIndex(node => node.props.className === 'signin-other-options')).toBeGreaterThan(tree.findIndex(node => node.props.className === 'signin-email'));
});

it('uses one phone verification flow and switches back to email', () => {
  click('Continue with phone');
  expect(text(draw().find(node => node.type === DialogTitle))).toBe('Continue with your phone');
  expect(has('Mobile number')).toBe(true);
  expect(has('Continue with Google')).toBe(false); expect(has('Continue with email')).toBe(false);
  click('Back to sign in'); click('Continue with email'); expect(has('Mobile number')).toBe(false); expect(has('Email address')).toBe(true);
});

it('offers guided registration after a credential failure, preserving email and clearing passwords', async () => {
  await rejectedEmail();
  expect(fixture.signup).not.toHaveBeenCalled();
  expect(has('Create account with this email')).toBe(true); expect(has('Forgot password?')).toBe(true);
  click('Create account with this email');
  expect(has('Full name')).toBe(true); expect(has('Confirm password')).toBe(true);
  expect(has('Have a referral code?')).toBe(true); expect(has('Forgot password?')).toBe(false);
  expect(draw().find(node => node.type === Input && node.props.type === 'email').props.value).toBe('customer@example.com');
  expect(draw().find(node => node.type === Input && node.props.type === 'password').props.value).toBe('');
  click('Back to sign in'); expect(has('Continue with Google')).toBe(true); expect(has('Full name')).toBe(false);
});

it('signs returning customers in without creating another account', async () => {
  fixture.signin.mockResolvedValueOnce({ user: { uid: 'returning' } });
  click('Continue with email'); fill('email', 'customer@example.com'); fill('password', 'correct-password'); submit();
  await vi.waitFor(() => expect(fixture.success).toHaveBeenCalledOnce());
  expect(fixture.close).toHaveBeenCalledOnce(); expect(fixture.signup).not.toHaveBeenCalled();
});

it('creates an account only after the customer chooses the guided registration step', async () => {
  await rejectedEmail(); click('Create account with this email');
  const nameLabel = draw().find(node => node.type === 'label' && text(node) === 'Full name');
  nodes(nameLabel).find(node => node.type === Input).props.onChange({ target: { value: 'New Customer' } });
  fill('password', 'new-password');
  const confirmationLabel = draw().find(node => node.type === 'label' && text(node) === 'Confirm password');
  nodes(confirmationLabel).find(node => node.type === Input).props.onChange({ target: { value: 'new-password' } });
  fixture.signup.mockResolvedValueOnce({ user: { uid: 'new-customer' }, verificationSent: true });
  submit();
  await vi.waitFor(() => expect(has('Account created')).toBe(true));
  expect(fixture.signup).toHaveBeenCalledWith(expect.anything(), null, 'New Customer', 'customer@example.com', 'new-password');
  expect(fixture.success).not.toHaveBeenCalled();
  click('Continue'); expect(fixture.success).toHaveBeenCalledOnce();
});

it('does not interpret a network failure as a new account', async () => {
  await rejectedEmail('auth/network-request-failed');
  expect(has('Create account with this email')).toBe(false); expect(fixture.signup).not.toHaveBeenCalled();
});

it('returns from password recovery to the unified continue screen', () => {
  click('Continue with email'); click('Forgot password?');
  expect(has('Send reset email')).toBe(true); expect(has('Continue with Google')).toBe(false);
  click('Back to sign in'); expect(has('Continue with Google')).toBe(true);
});

it('offers a clear return from passwordless email sign-in', () => {
  click('Email me a sign-in link');
  expect(has('Forgot password?')).toBe(false); expect(has('Continue with Google')).toBe(false);
  click('Back to sign in'); click('Continue with email'); expect(has('Forgot password?')).toBe(true);
});

it('shows only the selected form until the customer uses the back arrow', () => {
  click('Continue with email'); expect(has('Email address')).toBe(true);
  expect(text(draw().find(node => node.type === DialogTitle))).toBe('Continue with email');
  for (const method of ['Google', 'phone', 'email']) {
    expect(draw().some(node => node.type === Button && text(node) === `Continue with ${method}`)).toBe(false);
  }
  click('Back to sign in'); expect(has('Email address')).toBe(false);
  for (const method of ['Google', 'phone', 'email']) expect(has(`Continue with ${method}`)).toBe(true);
  click('Continue with phone'); expect(has('Mobile number')).toBe(true);
  click('Back to sign in'); expect(has('Mobile number')).toBe(false);
});

it('hides the choices while Google opens and restores them if the popup is cancelled', async () => {
  let cancel: (reason: unknown) => void = () => {};
  fixture.google.mockImplementationOnce(() => new Promise((_resolve, reject) => { cancel = reject; }));
  click('Continue with Google');
  expect(has('Continue with phone')).toBe(false); expect(has('Continue with email')).toBe(false);
  expect(draw().some(node => node.props.role === 'status')).toBe(true);
  cancel({ code: 'auth/popup-closed-by-user' });
  await vi.waitFor(() => expect(has('Continue with phone')).toBe(true));
  expect(fixture.success).not.toHaveBeenCalled();
});
