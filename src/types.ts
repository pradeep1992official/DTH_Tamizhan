export type DthOperatorId = 'sun_direct' | 'tata_play' | 'airtel_dth' | 'dish_tv' | 'd2h';

export function canonicalizeDthOperatorId(operatorId: DthOperatorId): DthOperatorId {
  return operatorId;
}

export function isSameDthOperatorGroup(left: DthOperatorId, right: DthOperatorId): boolean {
  return canonicalizeDthOperatorId(left) === canonicalizeDthOperatorId(right);
}

export function resolveDishFamilyOperatorId(subscriberId: string): 'dish_tv' | 'd2h' {
  return /^0(?:15|25)/.test(subscriberId) ? 'dish_tv' : 'd2h';
}

export type OperatorDisableCondition =
  | 'scheduled_maintenance'
  | 'gateway_down'
  | 'transponder_outage'
  | 'high_failure_rate'
  | 'commercial_hold'
  | 'custom';

export interface DthOperator {
  id: DthOperatorId;
  name: string;
  tamilName: string;
  shortName?: string;
  smartCardLength?: number;
  sampleSmartCard?: string;
  sampleId?: string;
  cardName?: string;
  cardLengthDesc?: string;
  cardPattern?: string;
  primaryColor?: string;
  logoColor?: string;
  tollFreeNumber?: string;
  tollFree?: string;
  smsRefreshCode?: string;
  smsRefreshFormat?: string;
  isActive?: boolean;
  isEnabled?: boolean;
  condition?: OperatorDisableCondition;
  disableReason?: string;
  maintenanceMessage?: string;
  conditionLabel?: string;
  expectedRestoration?: string;
  plansCount?: number;
  popularPacksCount?: number;
  updatedAt?: string;
  updatedBy?: string;
}

export interface DthPlan {
  id: string;
  operatorId: DthOperatorId;
  name: string;
  tamilName: string;
  category: 'tamil_base' | 'cinema' | 'sports_kids' | 'annual' | 'addon';
  price: number;
  validityDays: number;
  channelsCount: number;
  hdChannelsCount: number;
  description: string;
  tamilChannelsHighlight: string[];
  popularTag?: string;
}

export interface SubscriberDetails {
  operator: DthOperatorId;
  operatorName: string;
  smartCardNumber: string;
  customerName: string;
  registeredMobile: string;
  currentBalance: number;
  packName: string;
  packMonthlyRent: number;
  expiryDate: string;
  isExpired: boolean;
  accountStatus: string;
}

export interface DthConnection {
  id: string;
  user_id: string;
  operator: DthOperatorId;
  operatorName: string;
  smartCardNumber: string;
  nickname: string;
  registeredMobile?: string;
  customerName?: string;
  balance?: number;
  expiryDate?: string;
  nextRechargeDate?: string;
  lastRechargeDate?: string;
  rechargeCompletedAt?: string;
  packDurationMonths?: number;
  monthlyPackPrice?: number;
  packName?: string;
  createdAt: string;
}

export interface RechargeOrder {
  manualVerificationRequired?: boolean;
  manualVerificationConfirmedAt?: string;
  rechargeFaceValue?: number;
  instantDiscount?: number;
  receiptPending?: boolean;
  completedAt?: string;
  testMode?: boolean;
  paymentId?: string;
  orderId: string;
  user_id: string;
  operator: DthOperatorId;
  operatorName: string;
  smartCardNumber: string;
  customerName?: string;
  registeredMobile?: string;
  amount: number;
  packId: string;
  packName: string;
  packValidity: string;
  paymentMethod: 'upi' | 'qr_code' | 'card' | 'netbanking' | 'wallet';
  paymentStatus: 'paid' | 'initiated' | 'failed';
  // 'processing' is accepted only for legacy saved orders; display it as pending.
  rechargeStatus: 'pending' | 'processing' | 'completed' | 'failed';
  operatorRefId: string;
  workerNotes?: string;
  signalRefreshRequested?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserProfile {
  uid: string;
  phoneNumber?: string;
  email?: string;
  displayName?: string;
  photoURL?: string;
  is_worker: boolean;
  is_plan_admin?: boolean;
  role: 'customer' | 'worker' | 'dealer' | 'admin';
  createdAt: string;
  lastLoginAt: string;
  authProviders: string[]; // e.g. ['phone', 'google.com']
}

export interface PlanCatalogItem {
  id: string;
  operator: DthOperatorId;
  pack_type: 'HD' | 'SD';
  plan_family?: string;
  duration_months: 1 | 3 | 6 | 12;
  plan_name: string;
  tamilName?: string;
  amount: number;
  price?: number;
  is_recommended: boolean;
  channel_count?: number;
  hd_channel_count?: number;
  channel_counts_unavailable?: boolean;
  channel_list_url?: string;
  channel_list: string[];
  channels?: string[];
  genre_tags?: string[];
  description?: string;
  updated_at?: string;
  updated_by?: string;
}

export interface PlanAuditLog {
  id: string;
  plan_id: string;
  plan_name: string;
  operator: DthOperatorId;
  action: 'create' | 'update' | 'delete';
  updated_at: string;
  updated_by: string;
  details?: string;
}

export interface BrowsePlan {
  id: string;
  operator: DthOperatorId;
  operatorName?: string;
  name: string;
  tamilName?: string;
  type: 'HD' | 'SD';
  duration_months: 1 | 3 | 6 | 12;
  price: number;
  monthly_equivalent_rate: number;
  channel_count?: number;
  hd_channel_count?: number;
  channel_counts_unavailable?: boolean;
  channel_list_url?: string;
  channels: string[];
  genre_tags: string[];
  is_recommended: boolean;
  description?: string;
  // Computed ranking metrics
  price_per_channel?: number;
  savings_pct?: number;
  is_best_value?: boolean;
  is_best_savings?: boolean;
}

export interface PlanFilters {
  operators: DthOperatorId[];
  type: 'all' | 'HD' | 'SD';
  durations: (1 | 3 | 6 | 12)[];
  priceRange: [number, number];
  channelRange: [number, number];
  genreTags: string[];
  sortBy: 'recommended' | 'price_asc' | 'price_desc' | 'price_per_channel_asc' | 'savings_pct_desc' | 'channels_desc';
  searchQuery: string;
}

export { ROOT_ADMIN_EMAIL } from './lib/adminPolicy';
import { ROOT_ADMIN_EMAIL } from './lib/adminPolicy';
export const SUPER_ADMIN_EMAIL = ROOT_ADMIN_EMAIL;

export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
}

export function isUserAdmin(user: UserProfile | null, approvedAdminEmails?: string[]): boolean {
  if (!user || !user.email) return false;
  if (isSuperAdminEmail(user.email)) return true;
  if (approvedAdminEmails && Array.isArray(approvedAdminEmails)) {
    const cleanEmail = user.email.trim().toLowerCase();
    return approvedAdminEmails.some((e) => e.toLowerCase() === cleanEmail);
  }
  return false;
}

export type AdminTabId = 'shop' | 'overview' | 'technicians' | 'rewards' | 'new-connections' | 'catalog' | 'tickets' | 'ai' | 'customers' | 'reports' | 'pending' | 'recharges' | 'packs' | 'payments' | 'operators' | 'approvals' | 'api-test';

export interface AdminAccount {
  uid: string;
  email: string;
  name?: string;
  displayName?: string;
  status: 'approved' | 'revoked' | 'pending';
  role: 'super_admin' | 'admin';
  approvedBy: string;
  approvedAt: string;
  notes?: string;
}

export interface AdminAccessRequest {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  userPhone?: string;
  reason?: string;
  notes?: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNotes?: string;
}

export interface CustomerRecord {
  boxCount?: number;
  testMode?: boolean;
  latestRechargeStatus?: RechargeOrder['rechargeStatus'];
  customerUid?: string;
  id: string;
  customerName: string;
  registeredMobile: string;
  smartCardNumber: string;
  operator: DthOperatorId;
  operatorName: string;
  activePackName: string;
  currentBalance?: number;
  expiryDate?: string;
  status?: 'active' | 'expired' | 'due_soon';
  accountStatus?: string;
  planQuality?: 'HD' | 'SD';
  registeredCity?: string;
  registeredPincode?: string;
  lastRechargeAmount?: number;
  nextRechargeDate?: string;
  nextRechargeDateSource?: 'estimated' | 'operator';
  nextRechargeDateCheckedAt?: string;
  totalRechargesCount?: number;
  totalSpent?: number;
  lastRechargeDate?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PaymentReportItem {
  transactionId: string;
  orderId: string;
  customerName: string;
  registeredMobile: string;
  smartCardNumber: string;
  operator: DthOperatorId;
  operatorName: string;
  packName: string;
  amount: number;
  paymentMethod: 'upi' | 'qr_code' | 'card' | 'netbanking' | 'wallet';
  paymentStatus: 'paid' | 'initiated' | 'failed' | 'refunded';
  gatewayRef: string;
  createdAt: string;
}

export type Language = 'en' | 'ta';
