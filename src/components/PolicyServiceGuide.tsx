import React from 'react';
import type { Language } from '../types';
import type { PolicyKey } from '../lib/trustContent';

export function PolicyServiceGuide({ policy, lang, recharge }: { policy: PolicyKey; lang: Language; recharge: boolean }) {
  const ta = lang === 'ta';
  const copy = {
    terms: ta
      ? 'பேக் விவரப் பக்கங்களில் காட்டப்படும் புதிய இணைப்பு விலையும் ரீசார்ஜ் விலையும் வேறுபடலாம். நகர வழிகாட்டி மட்டும் உங்கள் முகவரியில் சேவை கிடைப்பதை உறுதிசெய்யாது. தேர்ந்தெடுத்த பேக், கால அளவு, சாதனங்கள் மற்றும் இறுதிக் கட்டணத்தை உறுதிசெய்யும் முன் சரிபார்க்கவும்.'
      : 'Connection pack prices and recharge tariffs are separate. A town or district guide does not confirm availability at your address. Check the selected pack, validity, equipment and final payment summary before confirming.',
    refund: ta
      ? 'புதிய இணைப்பை ரத்து செய்ய எனது பதிவுகளைத் திறக்கவும்; ரத்து வசதி இல்லையெனில் உதவியை அணுகவும். ரீசார்ஜ் மற்றும் சேவைக் கோரிக்கைகளுக்கு சம்பந்தப்பட்ட ஆர்டர் அல்லது கோரிக்கை எண்ணைத் தெரிவிக்கவும். ரத்து கோரிக்கை, பணத்திருப்பல் ஒப்புதல் மற்றும் வங்கியில் பணம் வரவு ஆகியவை தனித்தனி நிலைகள்; கீழுள்ள விதிமுறைகள் பொருந்தும்.'
      : 'For a new-connection cancellation, open My Bookings; contact support if cancellation is unavailable there. For recharge or service-request issues, quote the relevant order or ticket reference. A cancellation request, refund approval and bank credit are separate stages; the existing terms below apply.',
    privacy: ta
      ? 'பொதுப் பேக் மற்றும் நகர வழிகாட்டிகளை உள்நுழையாமல் படிக்கலாம். முன்பதிவு, கட்டணம் அல்லது சேவைக் கோரிக்கைக்காக நீங்கள் வழங்கும் தனிப்பட்ட தகவல்கள் கீழே விவரிக்கப்பட்டுள்ள நோக்கங்களுக்குப் பயன்படுத்தப்படும். தகவல் திருத்தம் அல்லது நீக்கத்திற்குத் தொடர்பு பக்கத்தைப் பயன்படுத்தவும்.'
      : 'Public pack and town guides can be read without signing in. Personal information you provide for bookings, payments or service requests is used for the purposes described below. Use the contact page to request a correction or deletion.',
    contact: ta
      ? 'புதிய இணைப்புக்கு எனது முன்பதிவுகள், கட்டண மற்றும் ரீசார்ஜ் நிலைக்கு ரீசார்ஜ் விவரங்கள், சேவைக் கோரிக்கைக்கு எனது ஆதரவுக் கோரிக்கைகள் ஆகியவற்றைப் பயன்படுத்தவும். பொதுவான உதவிக்கு கட்டணச் சேவையை வாங்க வேண்டியதில்லை.'
      : 'Use My Bookings for a new connection, Recharge History for payment and recharge updates, and My Support Requests for service requests. General account, website and order support does not require buying optional paid assistance.',
  };
  return <section className="space-y-3" aria-label={ta ? 'சேவை மற்றும் கொள்கை வழிகாட்டி' : 'Service and policy guide'}>
    <h2 className="text-lg font-semibold">{ta ? 'சேவை மற்றும் கொள்கை வழிகாட்டி' : 'Using these policies with your service'}</h2>
    <p className="text-sm leading-relaxed">{copy[policy]}</p>
    <nav className="flex flex-wrap gap-x-5 gap-y-3 text-sm underline" aria-label={ta ? 'சேவை இணைப்புகள்' : 'Service links'}>
      <a href="/packs">{ta ? 'பேக் விவரங்கள்' : 'Connection packs'}</a>
      <a href="/locations">{ta ? 'நகர வழிகாட்டிகள்' : 'Town guides'}</a>
      <a href="/new-connection">{ta ? 'புதிய இணைப்பு பதிவு' : 'Start a booking'}</a>
      <a href="/account/bookings">{ta ? 'எனது முன்பதிவுகள்' : 'My Bookings'}</a>
      {recharge && <><a href="/recharge">{ta ? 'ரீசார்ஜ்' : 'Recharge'}</a><a href="/history">{ta ? 'ரீசார்ஜ் விவரங்கள்' : 'Recharge History'}</a></>}
      <a href="/my-tickets">{ta ? 'எனது ஆதரவுக் கோரிக்கைகள்' : 'My Support Requests'}</a>
      <a href="/help">{ta ? 'உதவி பெறுங்கள்' : 'Get help'}</a>
      {policy !== 'contact' && <a href="/contact">{ta ? 'தொடர்பு மற்றும் குறைதீர்ப்பு' : 'Contact and grievances'}</a>}
    </nav>
  </section>;
}
