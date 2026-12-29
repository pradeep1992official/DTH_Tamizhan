import type { AdminTabId } from '../types';

export const adminNavigationGroups: { id: string; en: string; ta: string; tabs: AdminTabId[] }[] = [
  { id: 'shop', en: 'Online Shop', ta: 'இணையக் கடை', tabs: ['shop'] },
  { id: 'orders', en: 'Orders & Support', ta: 'ஆர்டர்கள் & உதவி', tabs: ['new-connections', 'pending', 'recharges', 'tickets'] },
  { id: 'people', en: 'People & Rewards', ta: 'பயனர்கள் & வெகுமதிகள்', tabs: ['customers', 'technicians', 'rewards', 'approvals'] },
  { id: 'catalog', en: 'Catalog & Tools', ta: 'பட்டியல் & கருவிகள்', tabs: ['catalog', 'packs', 'operators', 'api-test'] },
  { id: 'finance', en: 'Finance & Reports', ta: 'நிதி & அறிக்கைகள்', tabs: ['payments', 'reports'] },
];
