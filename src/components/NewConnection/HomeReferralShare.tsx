import React, { useState } from 'react';
import { Copy, Gift, WhatsappLogo } from '../../lib/icons';
import { referralCodePattern } from '../../lib/rewards';
import type { Language } from '../../types';

const homepage = 'https://dthtamizhan.in/';
export function homepageReferralLink(code?: string) {
  return code && referralCodePattern.test(code) ? homepage + '?ref=' + encodeURIComponent(code.toUpperCase()) : homepage;
}

export type HomeReferralState = {
  rewardsEnabled: boolean;
  pending?: boolean;
  unavailable?: boolean;
  code?: string;
  retry?: () => void;
};

export function HomeReferralShare({ lang, referral, isSignedIn, onOpenAuth }: {
  lang: Language;
  referral?: HomeReferralState;
  isSignedIn?: boolean;
  onOpenAuth?: () => void;
}) {
  const ta = lang === 'ta';
  const say = (en: string, tamil: string) => ta ? tamil : en;
  const enabled = referral?.rewardsEnabled === true;
  const validCode = referral?.code && referralCodePattern.test(referral.code);
  const awaitingPersonalLink = !!isSignedIn && (!!referral?.pending || !!referral?.unavailable || (enabled && !validCode));
  const link = homepageReferralLink(enabled && isSignedIn && validCode ? referral?.code : undefined);
  const shareText = say('Recharge your DTH or get a new connection with DTH Tamizhan.', 'DTH தமிழன் மூலம் ரீசார்ஜ் செய்யுங்கள் அல்லது புதிய இணைப்பைப் பெறுங்கள்.');
  const whatsapp = 'https://wa.me/?text=' + encodeURIComponent(shareText + ' ' + link);
  const [copy, setCopy] = useState<{ link: string; status: 'copied' | 'manual' } | null>(null);
  const visibleCopy = copy?.link === link && !awaitingPersonalLink ? copy.status : null;
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setCopy({ link, status: 'copied' });
    } catch {
      setCopy({ link, status: 'manual' });
    }
  }

  return <section className="home-referral-card" aria-labelledby="home-referral-title">
    <div className="home-referral-heading">
      <Gift size={25} aria-hidden="true" />
      <div><h2 id="home-referral-title">{enabled ? say('Refer friends. Earn rewards.', 'நண்பர்களைப் பரிந்துரையுங்கள். வெகுமதி பெறுங்கள்.') : say('Share DTH Tamizhan', 'DTH தமிழனைப் பகிருங்கள்')}</h2>
        <p>{enabled && isSignedIn ? say('Share your personal link with friends and family. Earn rewards on eligible completed services.', 'உங்கள் இணைப்பை நண்பர்கள், குடும்பத்தினருடன் பகிருங்கள். தகுதியான சேவைகள் முடிந்த பிறகு வெகுமதி பெறுங்கள்.') : say('Help friends and family recharge easily.', 'நண்பர்களும் குடும்பத்தினரும் எளிதாக ரீசார்ஜ் செய்ய உதவுங்கள்.')}</p></div>
    </div>
    {awaitingPersonalLink ? <div className="home-referral-status" role="status">
      {referral?.unavailable ? say('Your referral link could not be loaded.', 'உங்கள் பரிந்துரை இணைப்பை ஏற்ற முடியவில்லை.') : say('Loading your referral link…', 'உங்கள் பரிந்துரை இணைப்பை ஏற்றுகிறது…')}
      {referral?.unavailable && referral.retry && <button type="button" onClick={referral.retry}>{say('Retry', 'மீண்டும் முயல்க')}</button>}
    </div> : <>
      <div className="home-referral-actions">
        <a className="home-referral-whatsapp" href={whatsapp} target="_blank" rel="noopener noreferrer"><WhatsappLogo size={22} aria-hidden="true" />{say('Share on WhatsApp', 'WhatsApp-ல் பகிரவும்')}</a>
        <button className="home-referral-copy" type="button" onClick={() => void copyLink()}><Copy size={21} aria-hidden="true" />{say('Copy link', 'இணைப்பை நகலெடு')}</button>
      </div>
      {visibleCopy === 'copied' && <p role="status">{say('Link copied!', 'இணைப்பு நகலெடுக்கப்பட்டது!')}</p>}
      {visibleCopy === 'manual' && <label className="home-referral-manual">{say('Select and copy this link:', 'இந்த இணைப்பைத் தேர்ந்தெடுத்து நகலெடுங்கள்:')}<input readOnly value={link} onFocus={event => event.target.select()} /></label>}
      {enabled && !isSignedIn && onOpenAuth && <button type="button" className="home-referral-signin" onClick={onOpenAuth}>{say('Sign in to earn referral rewards', 'வெகுமதி பெற உள்நுழையவும்')}</button>}
    </>}
  </section>;
}
