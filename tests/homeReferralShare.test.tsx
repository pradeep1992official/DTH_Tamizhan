import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';
import { HomeReferralShare, homepageReferralLink } from '../src/components/NewConnection/HomeReferralShare';
import { LaunchHomeContent } from '../src/components/NewConnection/LaunchHomeContent';

describe('homepage referral sharing', () => {
  it('uses only the canonical homepage and valid existing referral codes', () => {
    expect(homepageReferralLink()).toBe('https://dthtamizhan.in/');
    expect(homepageReferralLink('star2345')).toBe('https://dthtamizhan.in/?ref=STAR2345');
    expect(homepageReferralLink('DTABCDEF123456')).toBe('https://dthtamizhan.in/?ref=DTABCDEF123456');
    expect(homepageReferralLink('abc?ref=other')).toBe('https://dthtamizhan.in/');
  });
  it('keeps guest sharing separate from personal referral attribution', () => {
    const html = renderToStaticMarkup(<HomeReferralShare lang="en" isSignedIn={false} referral={{ rewardsEnabled: true, code: 'STAR2345' }} onOpenAuth={vi.fn()} />);
    expect(html).toContain('Share on WhatsApp');
    expect(html).toContain('Copy link');
    expect(html).toContain('Sign in to earn referral rewards');
    expect(html).toContain(encodeURIComponent('https://dthtamizhan.in/'));
    expect(html).not.toContain('STAR2345');
  });
  it('shares the signed-in customer link and does not show sign-in', () => {
    const html = renderToStaticMarkup(<HomeReferralShare lang="en" isSignedIn referral={{ rewardsEnabled: true, code: 'STAR2345' }} />);
    expect(html).toContain(encodeURIComponent('https://dthtamizhan.in/?ref=STAR2345'));
    expect(html).not.toContain('Sign in to earn');
  });
  it('does not silently share a non-referral link while the customer code loads or fails', () => {
    const loading = renderToStaticMarkup(<HomeReferralShare lang="en" isSignedIn referral={{ rewardsEnabled: true, pending: true }} />);
    expect(loading).toContain('Loading your referral link');
    expect(loading).not.toContain('wa.me');
    const failure = renderToStaticMarkup(<HomeReferralShare lang="en" isSignedIn referral={{ rewardsEnabled: true, unavailable: true, retry: vi.fn() }} />);
    expect(failure).toContain('Retry');
    expect(failure).not.toContain('wa.me');
  });
  it('honors paused rewards without promoting a referral or exposing old code', () => {
    const html = renderToStaticMarkup(<HomeReferralShare lang="ta" isSignedIn referral={{ rewardsEnabled: false, code: 'STAR2345' }} />);
    expect(html).toContain('DTH தமிழனைப் பகிருங்கள்');
    expect(html).not.toContain('STAR2345');
    expect(html).not.toContain('வெகுமதி');
  });
  it('renders one secondary share card on the homepage after all primary service cards', () => {
    const html = renderToStaticMarkup(<MemoryRouter><LaunchHomeContent currentLang="en" recharge catalog={null} /></MemoryRouter>);
    expect([...html.matchAll(/class="home-referral-card"/g)]).toHaveLength(1);
    expect(html.indexOf('home-referral-card')).toBeGreaterThan(html.indexOf('home-task-cards'));
    expect(html).toContain('Recharge DTH');
  });
});
