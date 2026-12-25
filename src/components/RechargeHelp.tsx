import React from 'react';
import { ArrowRight, ChevronDown, HelpCircle, PhoneCall, Receipt, Smartphone, Tv } from '../lib/icons';
import type { DthOperatorId, Language } from '../types';

type Copy = readonly [string, string];
type Guide = {
  name: string;
  id: string;
  steps: readonly [Copy, Copy];
  visual: 'remote' | 'sms' | 'call' | 'receipt';
  number?: string;
  message?: string;
  example: string;
  source: string;
};

// Use operator-published guidance rather than guessing where a particular box's label is.
// Illustrations are diagrams, not screenshots of particular devices.
const guides: Record<DthOperatorId, Guide> = {
  airtel_dth: {
    name: 'Airtel DTH', id: 'Customer ID', visual: 'remote', example: '••••••••••',
    steps: [
      ['Press MENU on the TV remote.', 'டிவி ரிமோட்டில் MENU அழுத்துங்கள்.'],
      ['Open My Account. Look for Customer ID.', 'My Account திறந்து Customer ID எண்ணைப் பாருங்கள்.'],
    ],
    source: 'https://www.airtel.in/new-connection/dth/',
  },
  tata_play: {
    name: 'Tata Play', id: 'Subscriber ID', visual: 'sms', number: '56677', message: 'SUB', example: '••••••••••',
    steps: [
      ['From your registered phone, send SUB to 56677.', 'பதிவு செய்த மொபைலில் இருந்து 56677 எண்ணுக்கு SUB என SMS அனுப்புங்கள்.'],
      ['Find your Subscriber ID in the reply.', 'வரும் SMS-ல் Subscriber ID எண்ணைப் பாருங்கள்.'],
    ],
    source: 'https://www.tataplay.com/dth/help/videos/how-to-find-your-subscriber-id',
  },
  sun_direct: {
    name: 'Sun Direct', id: 'CDSN / Smart Card No.', visual: 'receipt', number: '7601012345', example: '•••••••••••',
    steps: [
      ['Check your previous Sun Direct recharge receipt or SMS.', 'பழைய சன் டைரக்ட் ரீசார்ஜ் ரசீது அல்லது SMS-ஐ பாருங்கள்.'],
      ['Look for the CDSN / Smart Card number (11 digits).', 'CDSN / Smart Card என்ற 11 இலக்க எண்ணைப் பாருங்கள்.'],
    ],
    source: 'https://www.sundirect.in/blog/sundirect-dth-issues',
  },
  dish_tv: {
    name: 'Dish TV', id: 'VC No.', visual: 'receipt', number: '9501795017', example: '•••••••••••',
    steps: [
      ['Open your last Dish TV recharge receipt or SMS.', 'பழைய டிஷ் டிவி ரீசார்ஜ் ரசீது அல்லது SMS-ஐ பாருங்கள்.'],
      ['Look for the 11-digit VC number (Viewing Card).', 'VC No. என்ற 11 இலக்க எண்ணைப் பாருங்கள்.'],
    ],
    source: 'https://www.dishtv.in/get-help/technical-troubleshooting.html',
  },
  d2h: {
    name: 'd2h', id: 'Customer ID', visual: 'call', number: '9781897818', example: '••••••••',
    steps: [
      ['Call d2h account information from your registered phone.', 'பதிவு செய்த மொபைலில் இருந்து d2h கணக்கு உதவி எண்ணை அழையுங்கள்.'],
      ['Ask for your Customer ID, not the VC number.', 'VC எண் வேண்டாம். Customer ID எண்ணைக் கேளுங்கள்.'],
    ],
    source: 'https://www.d2h.com/contact-us.html',
  },
};

function GuidePicture({ guide, say }: { guide: Guide; say: (copy: Copy) => string }) {
  // Text labels are real HTML so they remain crisp and wrap on narrow screens.
  return <div className="id-guide-picture" aria-hidden="true">
    {guide.visual === 'remote' ? <>
      <div className="id-guide-remote">
        <span className="id-guide-power">⏻</span>
        <span className="id-guide-menu">MENU</span>
        <span className="id-guide-dpad">OK</span>
        <span className="id-guide-keypad">● ● ●<br />● ● ●</span>
      </div>
      <ArrowRight className="id-guide-picture-arrow" size={20} />
      <div className="id-guide-tv">
        <Tv size={22} />
        <strong>My Account</strong>
        <span className="id-guide-highlight">{guide.id}<b>{guide.example}</b></span>
      </div>
    </> : guide.visual === 'sms' ? <>
      <div className="id-guide-phone"><Smartphone size={20} />
        <span>{say(['To', 'பெறுநர்'])}: <b>{guide.number}</b></span>
        <strong className="id-guide-sms">{guide.message}</strong>
        <span className="id-guide-send">{say(['Send', 'அனுப்பு'])} ↗</span>
      </div>
      <ArrowRight className="id-guide-picture-arrow" size={20} />
      <div className="id-guide-reply"><span>{say(['Reply', 'பதில்'])}</span><span className="id-guide-highlight">{guide.id}<b>{guide.example}</b></span></div>
    </> : guide.visual === 'call' ? <>
      <div className="id-guide-phone"><PhoneCall size={28} /><strong className="id-guide-dial">{guide.number}</strong><span className="id-guide-send">{say(['Call', 'அழைப்பு'])}</span></div>
      <ArrowRight className="id-guide-picture-arrow" size={20} />
      <div className="id-guide-reply"><span className="id-guide-highlight">{guide.id}<b>{guide.example}</b></span></div>
    </> : <>
      <div className="id-guide-receipt">
        <Receipt size={25} />
        <strong>{guide.name}</strong>
        <span>{say(['Recharge receipt / SMS', 'ரீசார்ஜ் ரசீது / SMS'])}</span>
        <span className="id-guide-highlight">{guide.id}<b>{guide.example}</b></span>
      </div>
    </>}
  </div>;
}

export function RechargeHelp({ currentLang, fieldLabel, operator }: { currentLang: Language; fieldLabel?: string; operator?: DthOperatorId }) {
  const say = (copy: Copy) => copy[currentLang === 'ta' ? 1 : 0];
  const guide = operator ? guides[operator] : undefined;
  const label = operator === 'sun_direct' ? say(['CDSN / Smart Card number', 'CDSN / ஸ்மார்ட் கார்டு எண்']) : operator === 'dish_tv' ? say(['VC number', 'VC எண்']) : fieldLabel || say(['connection number', 'இணைப்பு எண்']);
  return <aside className="recharge-help">
    <details id="recharge-id-help" className="id-guide">
      <summary>
        <HelpCircle size={21} aria-hidden="true" />
        <span>{say([`Don't know your ${label}?`, `${label} தெரியவில்லையா?`])}</span>
        <ChevronDown className="id-guide-chevron" size={18} aria-hidden="true" />
      </summary>
      <div className="id-guide-content">
        {guide ? <>
          <h3 className="id-guide-title">{guide.name} <span>{guide.id}</span></h3>
          <figure className="id-guide-figure">
            <GuidePicture guide={guide} say={say} />
            <figcaption>{say(['Example only. Use your own number.', 'மாதிரி படம். உங்கள் சொந்த எண்ணைப் பயன்படுத்துங்கள்.'])}</figcaption>
          </figure>
          <ol className="id-guide-steps">
            {guide.steps.map((step, index) => <li key={index}><span className="id-guide-step" aria-hidden="true">{index + 1}</span><span>{say(step)}</span></li>)}
            <li><span className="id-guide-step" aria-hidden="true">3</span><span>{say(['Enter that number in the box above.', 'அந்த எண்ணை மேலே உள்ள பெட்டியில் எழுதுங்கள்.'])}</span></li>
          </ol>
          {guide.number && guide.visual !== 'sms' && <a className="id-guide-provider-call" href={`tel:${guide.number}`}><PhoneCall size={19} aria-hidden="true" />{say(['Call', 'அழைக்கவும்'])} {guide.name}: <b>{guide.number}</b></a>}
          <a className="id-guide-source" href={guide.source} target="_blank" rel="noopener noreferrer">{say(['Operator instructions', 'நிறுவனத்தின் வழிமுறை'])} ↗</a>
        </> : <p>{say(['Select your DTH company first to see its instructions.', 'முதலில் உங்கள் DTH நிறுவனத்தைத் தேர்வு செய்யுங்கள்.'])}</p>}
        <a className="id-guide-support" href="/contact"><PhoneCall size={21} aria-hidden="true" /><span>{say(['Still need help? Contact us', 'இன்னும் உதவி வேண்டுமா? எங்களை அழைக்கவும்'])}</span><ArrowRight size={17} aria-hidden="true" /></a>
      </div>
    </details>
  </aside>;
}
