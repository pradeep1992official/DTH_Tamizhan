import type { Language } from '../types';
import type { VisiblePack } from './newConnectionBrowse';
import type { ServiceLocation } from './locationContent';

export interface PageFaq { question: string; answer: string }
export const newConnectionFaqs = (lang: Language = 'en'): PageFaq[] => lang === 'ta' ? [
  { question: 'புதிய இணைப்பை எப்படிப் பதிவு செய்வது?', answer: 'பேக்கைத் தேர்வு செய்து, நிறுவல் முகவரி மற்றும் கட்டண விவரங்களைச் சரிபார்த்துப் பதிவு செய்யுங்கள். வருகை நேரத்தை எங்கள் குழு உறுதிசெய்யும்.' },
  { question: 'பேக்கில் என்ன சேர்க்கப்பட்டுள்ளது?', answer: 'பெட்டி, டிஷ், சேனல்கள் மற்றும் கால அளவு பேக்கைப் பொறுத்து மாறும். பதிவு செய்வதற்கு முன் தேர்ந்தெடுத்த பேக்கின் விவரங்களைப் பாருங்கள்.' },
  { question: 'நிறுவல் என் முகவரியில் கிடைக்குமா?', answer: 'உங்கள் முழு முகவரி மற்றும் அஞ்சல் குறியீட்டை வழங்குங்கள். நிறுவல் கிடைப்பதையும் வருகை நேரத்தையும் எங்கள் குழு உறுதிசெய்யும்.' },
] : [
  { question: 'How do I book a new DTH connection?', answer: 'Choose a pack, enter the installation address and review the payment summary before confirming. Our team confirms the installation visit.' },
  { question: 'What is included in a connection pack?', answer: 'The box, dish, channel subscription and validity depend on the selected pack. Check its equipment details and booking summary before confirming.' },
  { question: 'Can you install at my address?', answer: 'Provide your full installation address and pincode. Our team checks exact address coverage and visit availability.' },
];
export const serviceRequestFaqs: PageFaq[] = [
  { question: 'How do I raise a DTH service request?', answer: 'Open Get Help, sign in and describe the operator, problem and requested location details. Keep your booking reference ready if the issue concerns a booking.' },
  { question: 'Is support or a technician visit free?', answer: 'General support is free. Any optional paid complaint assistance is explained before checkout. Confirm any technician work or visit charges before agreeing to the service.' },
  { question: 'Where can I follow the reply?', answer: 'Sign in with the same account and open My Support Requests to read replies and track the request. Payment confirmation and completion of service are separate updates.' },
];
export function packPageFaqs(item?: VisiblePack): PageFaq[] {
  if (!item) return newConnectionFaqs();
  return [
    { question: `What is included in ${item.pack.name}?`, answer: 'Check the listed channels, equipment type, price and subscription validity on this page. The booking summary confirms the selected pack and any amount due at installation.' },
    { question: 'Is this also my future recharge price?', answer: 'These are new-connection catalog prices. A renewal or recharge tariff may differ; confirm the required recharge pack after activation.' },
    { question: 'How do I confirm installation?', answer: 'Use Review this pack and book, enter your address and pincode, and check the payment summary. Our team confirms address coverage and the installation visit.' },
  ];
}
export function locationPageFaqs(location?: ServiceLocation): PageFaq[] {
  return [
    { question: location ? `Is DTH installation available everywhere in ${location.name}?` : 'How do I check address coverage?', answer: 'Share the full installation address and six-digit pincode. City coverage is not a guarantee for every building; our team confirms your exact location before arranging a visit.' },
    { question: 'Are pack prices different for each city?', answer: 'Use the published pack details and booking summary for the price. Confirm any additional work or installation charges before accepting them.' },
    { question: 'Can I reuse an existing dish?', answer: 'Ask the team to confirm compatibility with the chosen operator before selecting a box-only pack. Having a dish does not automatically make it suitable.' },
  ];
}
