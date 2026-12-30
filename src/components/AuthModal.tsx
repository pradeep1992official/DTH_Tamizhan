import { ConsentNotice } from './ConsentNotice';
import { savedReferralCode, saveReferralCode } from '../lib/useRewards';
import { authModalCopy } from '../lib/authModalCopy';
﻿import React, { useEffect, useRef, useState } from 'react';
import { Smartphone, ArrowRight, ArrowLeft, Mail, LoaderCircle, Eye, EyeOff } from '../lib/icons';
import type { Language, UserProfile } from '../types';
import { auth, db, isFirebaseConfigured } from '../lib/firebase';
import { signInWithPopup, GoogleAuthProvider, RecaptchaVerifier, sendEmailVerification, reload, type ConfirmationResult } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { emailSignIn, emailSignUp, linkEmailPassword, loginError, normalizeLoginPhone, resetLoginPassword, sendPhoneCode, confirmPhoneCode, isLocalPhoneAuthHost } from '../lib/signInMethods';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from './ui/dialog';
import './AuthModal.css';
import { requestEmailSignInLink, emailLinkStorage } from '../lib/emailLinkAuth';

interface AuthModalProps { isOpen: boolean; onClose: () => void; currentLang: Language; onSuccess: () => void; currentUser?: UserProfile | null }
export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, currentLang, onSuccess, currentUser }) => {
  const [method, setMethod] = useState<'email' | 'phone'>('email');
  const [methodExpanded, setMethodExpanded] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const providersRef = useRef<HTMLDivElement>(null);
  const localPhoneBlocked = typeof window !== 'undefined' && isLocalPhoneAuthHost(window.location?.hostname ?? '') && !auth?.emulatorConfig;
  const [mode, setMode] = useState<'link' | 'signin' | 'signup' | 'reset'>('signin');
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [name, setName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [phone, setPhone] = useState(''); const [code, setCode] = useState(''); const [codeSent, setCodeSent] = useState(false);
  const [phoneEnabled, setPhoneEnabled] = useState<boolean | null>(null);
  const [cooldown, setCooldown] = useState(0); const [busy, setBusy] = useState(false);
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [emailSignInFailed, setEmailSignInFailed] = useState(false);
  const [error, setError] = useState(''); const [message, setMessage] = useState('');
  const [linkingUid, setLinkingUid] = useState<string | null>(null);
  const [createdAccount, setCreatedAccount] = useState(false);
  const [referralCode, setReferralCode] = useState(savedReferralCode);
  const verifier = useRef<RecaptchaVerifier | null>(null); const confirmation = useRef<ConfirmationResult | null>(null);
  const locked = useRef(false); const generation = useRef(0);
  const text = (en: string, ta: string) => currentLang === 'ta' ? ta : en;
  const previousFocus = useRef<HTMLElement | null>(null);
  function clearCaptcha() { verifier.current?.clear(); verifier.current = null; }
  useEffect(() => {
    generation.current++; locked.current = false; setBusy(false); setEmailSignInFailed(false); setError(''); setMessage(''); setMethod('email'); setMethodExpanded(false); setGooglePending(false); setMode('signin'); setEmailCooldown(0);
    setEmail(currentUser?.email || ''); setPassword(''); setConfirmPassword(''); setShowPassword(false); setShowConfirmPassword(false); setName(currentUser?.displayName || '');
    setPhone(currentUser?.phoneNumber || ''); setCode(''); setCodeSent(false); setCooldown(0); confirmation.current = null;
    setLinkingUid(currentUser && auth?.currentUser?.uid === currentUser.uid ? currentUser.uid : null);
    setCreatedAccount(false);
    if (!isOpen) return;
    const controller = new AbortController(); setPhoneEnabled(null);
    fetch('/api/auth/config', { signal: controller.signal, cache: 'no-store' }).then(async response => {
      if (!response.ok) throw new Error('Unavailable'); const config = await response.json();
      if (!controller.signal.aborted) setPhoneEnabled(config.phoneEnabled === true);
    }).catch(() => { if (!controller.signal.aborted) setPhoneEnabled(false); });
    return () => { generation.current++; controller.abort(); clearCaptcha(); confirmation.current = null; };
  }, [isOpen]);
  useEffect(() => () => clearCaptcha(), [method]);
  useEffect(() => {
    if (!isOpen || cooldown <= 0) return;
    const timeout = setTimeout(() => setCooldown(value => Math.max(0, value - 1)), 1000); return () => clearTimeout(timeout);
  }, [isOpen, cooldown]);
  useEffect(() => {
    if (!isOpen || emailCooldown <= 0) return;
    const timeout = setTimeout(() => setEmailCooldown(value => Math.max(0, value - 1)), 1000); return () => clearTimeout(timeout);
  }, [isOpen, emailCooldown]);
  async function run(action: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError(''); setMessage(''); const version = generation.current;
    try {
      if (!isFirebaseConfigured || !auth) throw new Error(text('Sign-in is unavailable. Please try later.', 'உள்நுழைவு தற்போது கிடைக்கவில்லை.'));
      await action();
    } catch (e) {
      const code = (e as { code?: unknown })?.code;
      if (typeof code === 'string' && /^auth\/[a-z-]+$/.test(code)) console.warn('[auth] Verification/sign-in failed:', code);
      if (version === generation.current) setError(loginError(e, currentLang === 'ta'));
    }
    finally { if (version === generation.current) { locked.current = false; setBusy(false); } }
  }
  const done = () => { setPassword(''); setConfirmPassword(''); setShowPassword(false); setShowConfirmPassword(false); setCode(''); onSuccess(); onClose(); };
  async function continueWithGoogle() {
    if (locked.current) return;
    const version = generation.current;
    setGooglePending(true);
    await run(async () => {
      const provider = new GoogleAuthProvider(); provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth!, provider);
      if (version === generation.current) done();
    });
    if (version === generation.current) setGooglePending(false);
  }

  async function submitEmail(event: React.FormEvent) {
    event.preventDefault();
    await run(async () => {
      if (mode === 'link') {
        if (emailCooldown > 0) return;
        auth!.languageCode = currentLang === 'ta' ? 'ta' : 'en';
        await requestEmailSignInLink(auth!, email, window.location.origin, emailLinkStorage(), linkingUid);
        setEmailCooldown(60);
        setMessage(text('Check your email and open the sign-in link. No password needed. You can close this window.', 'உங்கள் மின்னஞ்சலில் உள்ள உள்நுழைவு இணைப்பைத் திறக்கவும். கடவுச்சொல் தேவையில்லை. இந்தச் சாளரத்தை மூடலாம்.'));
      } else if (linkingUid) {
        if (password !== confirmPassword) throw new Error(text('Passwords do not match.', 'கடவுச்சொற்கள் பொருந்தவில்லை.'));
        const result = await linkEmailPassword(auth!, email, password, linkingUid);
        if (db && auth!.currentUser?.uid === linkingUid) {
          try { await setDoc(doc(db, 'users', linkingUid), { lastLoginAt: new Date().toISOString() }, { merge: true }); } catch { /* Method linking already succeeded. */ }
        }
        setPassword(''); setConfirmPassword(''); setShowPassword(false); setShowConfirmPassword(false);
        setMessage(result.verificationSent ? text('Email/password sign-in is ready. Verify your email if a verification message was sent.', 'மின்னஞ்சல் உள்நுழைவு தயாராக உள்ளது. சரிபார்ப்பு மின்னஞ்சல் வந்தால் அதைப் பயன்படுத்தவும்.') : text('Password saved. Use Resend verification email to verify your address.', 'கடவுச்சொல் சேமிக்கப்பட்டது. மின்னஞ்சலைச் சரிபார்க்கவும்.'));
      } else if (mode === 'reset') {
        await resetLoginPassword(auth!, email);
        setMessage(text('If an account can use password reset, an email will arrive shortly. Check your inbox and spam folder.', 'கணக்கு இருந்தால் கடவுச்சொல் மீட்டமைப்பு மின்னஞ்சல் வரும். உங்கள் மின்னஞ்சலைச் சரிபார்க்கவும்.'));
      } else if (mode === 'signup') {
        if (password !== confirmPassword) throw new Error(text('Passwords do not match.', 'கடவுச்சொற்கள் பொருந்தவில்லை.'));
        const result = await emailSignUp(auth!, db, name, email, password);
        setMode('signin'); setPassword(''); setConfirmPassword(''); setShowPassword(false); setShowConfirmPassword(false); setLinkingUid(result.user.uid); setCreatedAccount(true);
        setMessage(result.verificationSent ? text('Account created. Check your email to verify your address. You can close this window and continue.', 'கணக்கு உருவாக்கப்பட்டது. மின்னஞ்சலைச் சரிபார்த்து இந்தச் சாளரத்தை மூடலாம்.') : text('Account created. Use Resend verification email below to verify your email.', 'கணக்கு உருவாக்கப்பட்டது. கீழே உள்ள பொத்தான் மூலம் சரிபார்ப்பு மின்னஞ்சலை அனுப்பவும்.'));
      } else {
        const version = generation.current;
        setEmailSignInFailed(false);
        try { await emailSignIn(auth!, email, password); if (version === generation.current) done(); }
        catch (error) {
          const code = (error as { code?: string })?.code;
          if (version === generation.current && ['auth/invalid-credential', 'auth/user-not-found', 'auth/wrong-password'].includes(code || '')) setEmailSignInFailed(true);
          throw error;
        }
      }
    });
  }
  async function sendCode() {
    if (!phoneEnabled || cooldown > 0) return;
    await run(async () => {
      const version = generation.current;
      const number = normalizeLoginPhone(phone);
      if (linkingUid && auth!.currentUser?.uid !== linkingUid) throw new Error('Your account changed. Please sign in again.');
      clearCaptcha(); auth!.languageCode = currentLang === 'ta' ? 'ta' : 'en';
      try {
        // Let Firebase run one on-demand check for this SMS request.
        verifier.current = new RecaptchaVerifier(auth!, 'phone-recaptcha', { size: 'invisible' });
        const result = await sendPhoneCode(auth!, number, verifier.current!, linkingUid);
        if (version !== generation.current) return;
        clearCaptcha();
        confirmation.current = result;
        setPhone(number); setCodeSent(true); setCooldown(60); setCode('');
        setMessage(text('Enter the 6-digit code sent to your phone.', 'உங்கள் தொலைபேசிக்கு அனுப்பிய 6 இலக்கக் குறியீட்டை உள்ளிடவும்.'));
      } catch (e) { clearCaptcha(); throw e; }
    });
  }
  async function verifyCode(event: React.FormEvent) {
    event.preventDefault();
    await run(async () => {
      if (!confirmation.current || !/^\d{6}$/.test(code)) throw new Error(text('Enter the 6-digit verification code.', '6 இலக்கக் குறியீட்டை உள்ளிடவும்.'));
      if (linkingUid && auth!.currentUser?.uid !== linkingUid) throw new Error('Your account changed. Please sign in again.');
      const result = await confirmPhoneCode(auth!, confirmation.current, code, linkingUid);
      if (db && auth!.currentUser?.uid === result.user.uid) {
        try { await setDoc(doc(db, 'users', result.user.uid), { uid: result.user.uid, phoneNumber: result.user.phoneNumber || '' }, { merge: true }); }
        catch { /* Sign-in succeeded; profile details can be updated later. */ }
      }
      done();
    });
  }
  function changeFlow(next: 'signin' | 'signup') {
    if (locked.current) return;
    setMode(next); setMethod('email'); setMethodExpanded(false); setPassword(''); setConfirmPassword(''); setShowPassword(false); setShowConfirmPassword(false);
    setCode(''); setCodeSent(false); confirmation.current = null; clearCaptcha();
    setEmailSignInFailed(false); setError(''); setMessage('');
  }
  function changeMethod(next: 'email' | 'phone') {
    if (locked.current) return;
    setMethod(next); setMethodExpanded(true); setPassword(''); setConfirmPassword(''); setShowPassword(false); setShowConfirmPassword(false);
    setCode(''); setCodeSent(false); confirmation.current = null; clearCaptcha();
    setEmailSignInFailed(false); setError(''); setMessage('');
  }
  const formVisible = methodExpanded || !!linkingUid || createdAccount || mode === 'reset' || mode === 'link';
  const modalCopy = googlePending
    ? { title: text('Continue with Google', 'Google மூலம் தொடரவும்'), description: text('Complete sign-in in the Google window.', 'Google சாளரத்தில் உள்நுழைவை முடிக்கவும்.') }
    : mode === 'signin' && formVisible && method === 'email' && !linkingUid && !createdAccount
      ? { title: text('Continue with email', 'மின்னஞ்சல் மூலம் தொடரவும்'), description: text('Enter your email address and password.', 'உங்கள் மின்னஞ்சல் மற்றும் கடவுச்சொல்லை உள்ளிடவும்.') }
      : authModalCopy(mode, formVisible ? method : 'email', !!linkingUid, createdAccount, currentLang);
  useEffect(() => {
    if (!isOpen || googlePending) return;
    if (formVisible) panelRef.current?.querySelector<HTMLInputElement>('input:not(:disabled)')?.focus();
    else providersRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [isOpen, formVisible, method, mode, googlePending]);
  if (!isOpen) return null;
  return <Dialog open={isOpen} onOpenChange={open => { if (!open && !locked.current) onClose(); }}>
    <DialogContent className="signin-dialog" closeLabel={text('Close', '\u0bae\u0bc2\u0b9f\u0bb5\u0bc1\u0bae\u0bcd')} closeDisabled={busy}
      onInteractOutside={event => event.preventDefault()}
      onEscapeKeyDown={event => { if (locked.current) event.preventDefault(); }}
      onOpenAutoFocus={() => { previousFocus.current = document.activeElement as HTMLElement; }}
      onCloseAutoFocus={event => { event.preventDefault(); previousFocus.current?.focus(); }}>
      <DialogHeader className="signin-header">
        {!createdAccount && (formVisible || googlePending) ? <Button type="button" variant="ghost" size="icon" className="signin-back" disabled={busy} aria-label={text('Back to sign in', '\u0b89\u0bb3\u0bcd\u0ba8\u0bc1\u0bb4\u0bc8\u0bb5\u0bc1\u0b95\u0bcd\u0b95\u0bc1\u0ba4\u0bcd \u0ba4\u0bbf\u0bb0\u0bc1\u0bae\u0bcd\u0baa\u0bb5\u0bc1\u0bae\u0bcd')} title={text('Back to sign in', '\u0b89\u0bb3\u0bcd\u0ba8\u0bc1\u0bb4\u0bc8\u0bb5\u0bc1\u0b95\u0bcd\u0b95\u0bc1\u0ba4\u0bcd \u0ba4\u0bbf\u0bb0\u0bc1\u0bae\u0bcd\u0baa\u0bb5\u0bc1\u0bae\u0bcd')} onClick={() => changeFlow('signin')}><ArrowLeft size={20} aria-hidden="true" /></Button> : <span className="signin-brand-mark" aria-hidden="true"><img src="/dth-tamizhan-logo-64.webp?v=brand-20261230" alt="" width="38" height="38" /></span>}
        <DialogTitle>{modalCopy.title}</DialogTitle>
        <DialogDescription>{modalCopy.description}</DialogDescription>
      </DialogHeader>
      <div className="signin-flow">
        <div className="signin-flow-panel">
      <div className="signin-body">
        {error && <p role="alert" className="signin-alert">{error}</p>}{message && <p role="status" className="signin-message">{message}</p>}
        {!linkingUid && !createdAccount && !formVisible && !googlePending && mode === 'signin' && <div ref={providersRef} className="signin-providers"><Button type="button" variant="outline" className="signin-google" disabled={busy} onClick={() => void continueWithGoogle()}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18v2.84L5.84 14.09z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/></svg><span className="signin-provider-label">{text('Continue with Google', 'Google மூலம் தொடரவும்')}</span><ArrowRight className="signin-provider-chevron" size={18} aria-hidden="true" /></Button><Button type="button" variant="outline" className="signin-phone" disabled={busy} aria-expanded={methodExpanded && method === 'phone'} aria-controls="auth-method-panel" onClick={() => changeMethod('phone')}><span className="signin-phone-logo" aria-hidden="true"><Smartphone size={18} /></span><span className="signin-provider-label">{text('Continue with phone', '\u0ba4\u0bca\u0bb2\u0bc8\u0baa\u0bc7\u0b9a\u0bbf \u0bae\u0bc2\u0bb2\u0bae\u0bcd \u0ba4\u0bca\u0b9f\u0bb0\u0bb5\u0bc1\u0bae\u0bcd')}</span><ArrowRight className="signin-provider-chevron" size={18} aria-hidden="true" /></Button><Button type="button" variant="outline" className="signin-email" disabled={busy} aria-expanded={methodExpanded && method === 'email'} aria-controls="auth-method-panel" onClick={() => changeMethod('email')}><span className="signin-email-logo" aria-hidden="true"><Mail size={18} aria-hidden="true" /></span><span className="signin-provider-label">{text('Continue with email', '\u0bae\u0bbf\u0ba9\u0bcd\u0ba9\u0b9e\u0bcd\u0b9a\u0bb2\u0bcd \u0bae\u0bc2\u0bb2\u0bae\u0bcd \u0ba4\u0bca\u0b9f\u0bb0\u0bb5\u0bc1\u0bae\u0bcd')}</span><ArrowRight className="signin-provider-chevron" size={18} aria-hidden="true" /></Button>{mode === 'signin' && <details className="signin-other-options"><summary>{text('Other ways to sign in', '\u0bae\u0bb1\u0bcd\u0bb1 \u0b89\u0bb3\u0bcd\u0ba8\u0bc1\u0bb4\u0bc8\u0bb5\u0bc1 \u0bae\u0bc1\u0bb1\u0bc8\u0b95\u0bb3\u0bcd')}</summary>
            <Button type="button" variant="link" className="signin-text" disabled={busy} onClick={() => { changeMethod('email'); setMode('link'); setPassword(''); setConfirmPassword(''); setShowPassword(false); setShowConfirmPassword(false); setError(''); setMessage(''); }}><Mail size={18} aria-hidden="true" /><span>{text('Email me a sign-in link', '\u0b89\u0bb3\u0bcd\u0ba8\u0bc1\u0bb4\u0bc8\u0bb5\u0bc1 \u0b87\u0ba3\u0bc8\u0baa\u0bcd\u0baa\u0bc8 \u0b85\u0ba9\u0bc1\u0baa\u0bcd\u0baa\u0bb5\u0bc1\u0bae\u0bcd')}</span><ArrowRight size={16} aria-hidden="true" /></Button>
          </details>}</div>}
        {googlePending && <p className="signin-google-pending" role="status"><LoaderCircle size={20} aria-hidden="true" />{text('Waiting for Google…', 'Google பதிலுக்குக் காத்திருக்கிறது…')}</p>}
        <div ref={panelRef} id="auth-method-panel" hidden={!formVisible}>
        {formVisible && (method === 'email' ? <div className="signin-panel">
          {!createdAccount && <form className="signin-form" onSubmit={event => void submitEmail(event)}>
            {!linkingUid && mode === 'signup' && <label>{text('Full name', 'முழுப் பெயர்')}<Input autoComplete="name" value={name} onChange={event => setName(event.target.value)} required minLength={2} maxLength={100} disabled={busy} /></label>}
            <label>{text('Email address', 'மின்னஞ்சல் முகவரி')}<Input type="email" autoComplete="email" value={email} onChange={event => { setEmail(event.target.value); setEmailSignInFailed(false); setError(''); }} required disabled={busy || (!!linkingUid && !!auth?.currentUser?.email)} /></label>
            {mode !== 'reset' && mode !== 'link' && <label htmlFor="auth-password"><span className="signin-password-label"><span>{text('Password', 'கடவுச்சொல்')}</span>{!linkingUid && mode === 'signin' && <Button type="button" variant="link" disabled={busy} onClick={() => { setMode('reset'); setPassword(''); setConfirmPassword(''); setShowPassword(false); setShowConfirmPassword(false); setError(''); setMessage(''); }}>{text('Forgot password?', '\u0b95\u0b9f\u0bb5\u0bc1\u0b9a\u0bcd\u0b9a\u0bca\u0bb2\u0bcd \u0bae\u0bb1\u0ba8\u0bcd\u0ba4\u0bc1\u0bb5\u0bbf\u0b9f\u0bcd\u0b9f\u0ba4\u0bbe?')}</Button>}</span><span className="signin-password-field"><Input id="auth-password" type={showPassword ? 'text' : 'password'} autoComplete={mode === 'signup' || linkingUid ? 'new-password' : 'current-password'} value={password} onChange={event => setPassword(event.target.value)} required minLength={mode === 'signup' || linkingUid ? 6 : undefined} maxLength={4096} disabled={busy} /><button type="button" className="signin-password-toggle" disabled={busy} aria-label={showPassword ? text('Hide password', '\u0b95\u0b9f\u0bb5\u0bc1\u0b9a\u0bcd\u0b9a\u0bca\u0bb2\u0bcd\u0bb2\u0bc8 \u0bae\u0bb1\u0bc8') : text('Show password', '\u0b95\u0b9f\u0bb5\u0bc1\u0b9a\u0bcd\u0b9a\u0bca\u0bb2\u0bcd\u0bb2\u0bc8\u0b95\u0bcd \u0b95\u0bbe\u0b9f\u0bcd\u0b9f\u0bc1')} aria-controls="auth-password" aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}</button></span></label>}
            {mode !== 'link' && (mode === 'signup' || linkingUid) && <label htmlFor="auth-confirm-password">{text('Confirm password', 'கடவுச்சொல்லை உறுதிப்படுத்தவும்')}<span className="signin-password-field"><Input id="auth-confirm-password" type={showConfirmPassword ? 'text' : 'password'} autoComplete="new-password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} required disabled={busy} /><button type="button" className="signin-password-toggle" disabled={busy} aria-label={showConfirmPassword ? text('Hide confirm password', '\u0b95\u0b9f\u0bb5\u0bc1\u0b9a\u0bcd\u0b9a\u0bca\u0bb2\u0bcd\u0bb2\u0bc8 \u0bae\u0bb1\u0bc8') : text('Show confirm password', '\u0b95\u0b9f\u0bb5\u0bc1\u0b9a\u0bcd\u0b9a\u0bca\u0bb2\u0bcd\u0bb2\u0bc8\u0b95\u0bcd \u0b95\u0bbe\u0b9f\u0bcd\u0b9f\u0bc1')} aria-controls="auth-confirm-password" aria-pressed={showConfirmPassword} onClick={() => setShowConfirmPassword(value => !value)}>{showConfirmPassword ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}</button></span></label>}
            <Button type="submit" className="signin-primary" disabled={busy || (mode === 'link' && emailCooldown > 0)} aria-busy={busy}>{busy ? text('Please wait…', 'காத்திருக்கவும்…') : mode === 'link' ? emailCooldown ? `${text('Resend in', 'மீண்டும் அனுப்ப')} ${emailCooldown}s` : text('Email me a sign-in link', 'உள்நுழைவு இணைப்பை அனுப்பவும்') : linkingUid ? text('Save email/password', 'மின்னஞ்சல் கடவுச்சொல்லைச் சேமிக்கவும்') : mode === 'reset' ? text('Send reset email', 'மீட்டமைப்பு மின்னஞ்சல் அனுப்பவும்') : mode === 'signup' ? text('Create account', 'கணக்கு உருவாக்கவும்') : text('Continue', '\u0ba4\u0bca\u0b9f\u0bb0\u0bb5\u0bc1\u0bae\u0bcd')}</Button>
          </form>}
          {emailSignInFailed && mode === 'signin' && !linkingUid && <div className="signin-new-customer">
            <p>{text('New here? You can create an account with this email.', '\u0baa\u0bc1\u0ba4\u0bbf\u0baf\u0bb5\u0bb0\u0bbe? \u0b87\u0ba8\u0bcd\u0ba4 \u0bae\u0bbf\u0ba9\u0bcd\u0ba9\u0b9e\u0bcd\u0b9a\u0bb2\u0bbf\u0bb2\u0bcd \u0b95\u0ba3\u0b95\u0bcd\u0b95\u0bc8 \u0b89\u0bb0\u0bc1\u0bb5\u0bbe\u0b95\u0bcd\u0b95\u0bb2\u0bbe\u0bae\u0bcd.')}</p>
            <Button type="button" variant="outline" disabled={busy} onClick={() => { changeFlow('signup'); setMethodExpanded(true); }}>{text('Create account with this email', '\u0b87\u0ba8\u0bcd\u0ba4 \u0bae\u0bbf\u0ba9\u0bcd\u0ba9\u0b9e\u0bcd\u0b9a\u0bb2\u0bbf\u0bb2\u0bcd \u0b95\u0ba3\u0b95\u0bcd\u0b95\u0bc8 \u0b89\u0bb0\u0bc1\u0bb5\u0bbe\u0b95\u0bcd\u0b95\u0bb5\u0bc1\u0bae\u0bcd')}</Button>
          </div>}
          {createdAccount && <Button type="button" className="signin-primary" disabled={busy} onClick={done}>{text('Continue', 'எனது கணக்கிற்குத் தொடரவும்')}</Button>}
          {linkingUid && auth?.currentUser?.email && !auth.currentUser.emailVerified && <div className="signin-links"><Button variant="link" type="button" disabled={busy} onClick={() => void run(async () => { if (auth!.currentUser?.uid !== linkingUid) throw new Error('Please sign in again.'); await sendEmailVerification(auth!.currentUser!); setMessage(text('Verification email sent. Check your inbox.', 'சரிபார்ப்பு மின்னஞ்சல் அனுப்பப்பட்டது.')); })}>{text('Resend verification email', 'சரிபார்ப்பு மின்னஞ்சலை மீண்டும் அனுப்பவும்')}</Button><Button variant="link" type="button" disabled={busy} onClick={() => void run(async () => { const account = auth!.currentUser; if (account?.uid !== linkingUid) throw new Error('Please sign in again.'); await reload(account); await account.getIdToken(true); setMessage(account.emailVerified ? text('Email verified. You can continue.', 'மின்னஞ்சல் சரிபார்க்கப்பட்டது. தொடரலாம்.') : text('Email is not verified yet. Open the verification link in your inbox.', 'உங்கள் மின்னஞ்சலில் உள்ள சரிபார்ப்பு இணைப்பைத் திறக்கவும்.')); })}>{text('Check verification', 'சரிபார்ப்பைச் சரிபார்க்கவும்')}</Button></div>}
        </div> : <div className="signin-panel">
          <form className="signin-form" onSubmit={event => { if (codeSent) void verifyCode(event); else { event.preventDefault(); void sendCode(); } }}>
            <label>{text('Mobile number', 'மொபைல் எண்')}<Input type="tel" inputMode="tel" autoComplete="tel" placeholder="+91 98765 43210" value={phone} onChange={event => setPhone(event.target.value)} required disabled={busy || codeSent} maxLength={22} /></label>
            {codeSent && <label>{text('6-digit code', '6 இலக்கக் குறியீடு')}<Input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={event => setCode(event.target.value.replace(/\D/g, ''))} required disabled={busy} /></label>}
            <div id="phone-recaptcha" />
            {!phoneEnabled && <p className="text-sm text-muted">{phoneEnabled === null ? text('Checking phone sign-in…', 'தொலைபேசி உள்நுழைவு சரிபார்க்கப்படுகிறது…') : text('Phone sign-in is not enabled yet. Please use email or Google.', 'தொலைபேசி உள்நுழைவு இன்னும் செயல்படுத்தப்படவில்லை. மின்னஞ்சல் அல்லது Google ஐப் பயன்படுத்தவும்.')}</p>}
            <Button type="submit" className="signin-primary" disabled={busy || !phoneEnabled || localPhoneBlocked || (!codeSent && cooldown > 0)}>{busy ? text('Please wait…', 'காத்திருக்கவும்…') : codeSent ? text('Verify & continue', 'சரிபார்த்துத் தொடரவும்') : text('Send verification code', 'சரிபார்ப்புக் குறியீட்டை அனுப்பவும்')}</Button>
            {codeSent && <div className="signin-links"><Button variant="link" type="button" disabled={busy || cooldown > 0} onClick={() => void sendCode()}>{cooldown ? `${text('Resend in', 'மீண்டும் அனுப்ப')} ${cooldown}s` : text('Resend code', 'குறியீட்டை மீண்டும் அனுப்பவும்')}</Button><Button variant="link" type="button" disabled={busy} onClick={() => { setCodeSent(false); confirmation.current = null; setCode(''); clearCaptcha(); }}>{text('Change number', 'எண்ணை மாற்றவும்')}</Button></div>}
          </form><p className="signin-consent">{text('By continuing, you agree to receive a verification SMS; standard rates may apply. Google sends and stores your number to help prevent spam and abuse. Keep access to your number; email and Google sign-in are also available.', 'தொடர்வதன் மூலம் சரிபார்ப்பு SMS பெற ஒப்புக்கொள்கிறீர்கள்; வழக்கமான கட்டணங்கள் பொருந்தலாம். தவறான பயன்பாட்டைத் தடுக்க Google உங்கள் எண்ணைச் சேமிக்கிறது. உங்கள் எண்ணின் அணுகலைப் பாதுகாக்கவும்; மின்னஞ்சல் அல்லது Google மூலமும் உள்நுழையலாம்.')}</p>
        </div>)}
        </div>
        {formVisible && !createdAccount && (mode === 'signin' || mode === 'signup') && linkingUid && <div className="signin-alternatives">
          {linkingUid && <Button type="button" variant="link" className="signin-text" disabled={busy} onClick={() => changeMethod(method === 'email' ? 'phone' : 'email')}>
            {method === 'email' ? text('Use phone instead', '\u0ba4\u0bca\u0bb2\u0bc8\u0baa\u0bc7\u0b9a\u0bbf\u0baf\u0bc8\u0baa\u0bcd \u0baa\u0baf\u0ba9\u0bcd\u0baa\u0b9f\u0bc1\u0ba4\u0bcd\u0ba4\u0bb5\u0bc1\u0bae\u0bcd') : text('Use email instead', '\u0bae\u0bbf\u0ba9\u0bcd\u0ba9\u0b9e\u0bcd\u0b9a\u0bb2\u0bc8\u0baa\u0bcd \u0baa\u0baf\u0ba9\u0bcd\u0baa\u0b9f\u0bc1\u0ba4\u0bcd\u0ba4\u0bb5\u0bc1\u0bae\u0bcd')}
          </Button>}
          {linkingUid && mode === 'signin' && method === 'email' && <details className="signin-other-options"><summary>{text('Other ways to sign in', '\u0bae\u0bb1\u0bcd\u0bb1 \u0b89\u0bb3\u0bcd\u0ba8\u0bc1\u0bb4\u0bc8\u0bb5\u0bc1 \u0bae\u0bc1\u0bb1\u0bc8\u0b95\u0bb3\u0bcd')}</summary>
            <Button type="button" variant="link" className="signin-text" disabled={busy} onClick={() => { setMode('link'); setPassword(''); setConfirmPassword(''); setShowPassword(false); setShowConfirmPassword(false); setError(''); setMessage(''); }}><Mail size={18} aria-hidden="true" /><span>{text('Email me a sign-in link', '\u0b89\u0bb3\u0bcd\u0ba8\u0bc1\u0bb4\u0bc8\u0bb5\u0bc1 \u0b87\u0ba3\u0bc8\u0baa\u0bcd\u0baa\u0bc8 \u0b85\u0ba9\u0bc1\u0baa\u0bcd\u0baa\u0bb5\u0bc1\u0bae\u0bcd')}</span><ArrowRight size={16} aria-hidden="true" /></Button>
          </details>}
        </div>}
        {!linkingUid && mode === 'signup' && !createdAccount && <details className="signin-referral-option"><summary>{text('Have a referral code?', '\u0baa\u0bb0\u0bbf\u0ba8\u0bcd\u0ba4\u0bc1\u0bb0\u0bc8 \u0b95\u0bc1\u0bb1\u0bbf\u0baf\u0bc0\u0b9f\u0bc1 \u0b89\u0bb3\u0bcd\u0bb3\u0ba4\u0bbe?')}</summary><label className="signin-referral">{text('Referral code (optional, for new accounts)', 'பரிந்துரை குறியீடு (புதிய கணக்குகளுக்கு மட்டும்)')}<Input value={referralCode} autoCapitalize="characters" maxLength={14} disabled={busy} onChange={event => { const value = event.target.value.toUpperCase(); setReferralCode(value); saveReferralCode(value); }} /></label></details>}
        {mode !== 'reset' && !createdAccount && <div className="signin-legal"><ConsentNotice currentLang={currentLang} /></div>}
      </div>
        </div>
      </div>
    </DialogContent>
  </Dialog>;
};

