import type { Language } from '../types';

export interface FaqGuide { slug: string; title: string; description: string; questions: { question: string; answer: string }[] }
// Keep answers independent of changing catalog prices, service areas and payment settings.
export const faqGuides: FaqGuide[] = [
  { slug: 'new-dth-connection', title: 'How to book a new DTH connection', description: 'Learn how to compare DTH connection packs, check what is included and track your installation booking.', questions: [
    { question: 'How do I book a new DTH connection?', answer: 'Open New connections, choose an operator and pack, and review the box, channels, validity and installation details. Enter your contact and installation details, then check the booking summary before confirming. Available payment options and amounts are shown during booking.' },
    { question: 'What is included in a new connection pack?', answer: 'Inclusions vary by pack. Check whether the offer includes a set-top box, dish, remote, channel subscription and installation. Review the validity and any payment due at installation before confirming; do not assume every pack includes the same equipment.' },
    { question: 'Where can I track my booking?', answer: 'Sign in with the account used to book and open My Bookings. This shows booking and installation updates. Keep your booking reference available when contacting support.' },
  ] },
  { slug: 'dth-installation', title: 'DTH installation: timing, coverage and equipment', description: 'Find out how installation is arranged, how to confirm address coverage and whether you can reuse an existing dish.', questions: [
    { question: 'How long does DTH installation take?', answer: 'A technician will contact you within 24 to 48 hours after booking to arrange installation. This is the contact window, not a guaranteed installation completion time. Your visit depends on address coverage, availability and confirmation from the team.' },
    { question: 'Is installation available at my address?', answer: 'Check the service areas shown on the connection page and provide your full installation address and pincode when booking. Contact support to confirm availability for your location before paying if coverage is unclear.' },
    { question: 'Can I use my existing dish?', answer: 'Look for a Box only (existing dish) pack and contact the team before booking. Compatibility must be confirmed for your equipment and selected operator; an existing dish is not automatically suitable.' },
    { question: 'Is the set-top box owned or rented?', answer: 'The set-top box is provided on a rental basis. Review the selected pack and booking terms before confirming, and contact support if you need clarification about equipment conditions.' },
  ] },
  { slug: 'choose-dth-pack', title: 'How to choose a DTH pack and set-top box', description: 'Compare DTH packs by channels, validity, box type and equipment so you can choose a suitable connection.', questions: [
    { question: 'How do I choose a suitable DTH pack?', answer: 'Start with the channels and languages your household watches. Compare the available channel list, subscription validity, box type, equipment and total booking amount. Check the current catalog rather than relying on an old advertised price.' },
    { question: 'What is the difference between a full set and a box-only pack?', answer: 'A full-set offer includes the equipment listed in that pack; a box-only offer is intended for customers with a compatible existing dish. Confirm the exact inclusions and dish compatibility before booking.' },
    { question: 'How do I recharge after my new connection is activated?', answer: 'After activation, you can use your operator\'s official recharge app or website, or an authorized dealer. Keep your customer or subscriber ID ready. Contact support if you need help identifying the right account or recharge option.' },
  ] },
  { slug: 'dth-no-signal', title: 'DTH no signal: safe checks and getting help', description: 'Try safe indoor checks when your DTH TV shows no signal, then learn when to request technician support.', questions: [
    { question: 'What should I check when my TV shows no signal?', answer: 'Check that the TV and set-top box have power and that the TV is set to the correct HDMI or AV input. Switch off the equipment before checking accessible indoor cable connections. Restart the box once and note the exact error message if the problem remains.' },
    { question: 'Should I adjust the dish myself?', answer: 'Do not climb onto a roof or adjust outdoor wiring or the dish yourself. If the issue continues after safe indoor checks, request help so a technician can assess the equipment and alignment.' },
    { question: 'How do I request help for a DTH problem?', answer: 'Open Get Help and describe the operator, error message and checks you have tried. Include your booking reference if relevant. You can also contact the support team using the Contact page; never share an OTP, password or payment PIN.' },
  ] },
  { slug: 'booking-payments-refunds', title: 'DTH booking payments, cancellations and refunds', description: 'Understand booking payment amounts, what to do after a debit without confirmation and where to find cancellation and refund terms.', questions: [
    { question: 'Do I pay online or at installation?', answer: 'This depends on the current booking settings and selected offer. The Review step shows the amount due now and any remaining amount due at installation. Check both amounts before confirming and keep the payment or booking reference.' },
    { question: 'Money was debited but my booking is not confirmed. What should I do?', answer: 'Check your booking and payment status before trying again. Save the payment reference, amount and time, then contact support if the status remains unclear. Avoid making a duplicate payment while the first transaction is being checked.' },
    { question: 'Can I cancel or get a refund if installation is not possible?', answer: 'Review the cancellation and refund terms shown for your booking and the Refund policy page. Contact support with your booking reference so the team can check the installation and payment status. Eligibility and processing depend on the applicable terms; a refund is not automatic.' },
  ] },
];
export const faqLabels = (lang: Language) => lang === 'ta' ? {
  title: 'DTH கேள்விகள் மற்றும் வழிகாட்டிகள்', description: 'புதிய இணைப்பு, நிறுவல், பேக் தேர்வு, சிக்னல் மற்றும் கட்டணக் கேள்விகளுக்கான ஆங்கில வழிகாட்டிகள்.', home: 'முகப்பு', browse: 'புதிய இணைப்புகள்', help: 'உதவி பெறுங்கள்', all: 'அனைத்து வழிகாட்டிகள்', related: 'தொடர்புடைய வழிகாட்டிகள்', contact: 'தொடர்பு', language: 'இந்த வழிகாட்டிகளின் பதில்கள் ஆங்கிலத்தில் உள்ளன.',
} : {
  title: 'DTH questions and practical guides', description: 'Answers about new DTH connections, installation, choosing a pack, signal problems and booking payments.', home: 'Home', browse: 'Browse new connections', help: 'Get help', all: 'All guides', related: 'Related guides', contact: 'Contact', language: '',
};
export function findFaqGuide(path: string) { return faqGuides.find(guide => path === '/faq/' + guide.slug); }
export function isFaqPath(path: string) { return path === '/faq' || !!findFaqGuide(path); }
