import { verifyRechargeSubscriber } from './lib/rechargeVerification';
const FaqPage = React.lazy(() => import('./components/FaqPage').then(module => ({ default: module.FaqPage })));
const TechnicianJobs = React.lazy(() => import('./components/TechnicianJobs').then(module => ({ default: module.TechnicianJobs })));
import { LaunchHome } from './components/NewConnection/LaunchHome';
import { useSignupReferral } from './lib/useRewards';
const TechnicianSignup = React.lazy(() => import('./components/TechnicianSignup').then(module => ({ default: module.TechnicianSignup })));
import { clientRechargeEnabled, setClientRechargeEnabled, rechargeReturnTarget } from './lib/rechargeFeature';
import { paymentAuthHeaders } from './lib/paymentAuth';
const MyBookings = React.lazy(() => import('./components/NewConnection/MyBookings').then(module => ({ default: module.MyBookings })));
import { connectionCacheKey, ownedConnections, readConnectionCache } from './lib/connectionCache';
import { RouteEffects } from './components/RouteEffects';
import { SiteTraffic } from './components/SiteTraffic';
import { isUserAdmin } from './types';
const AccountPage = React.lazy(() => import('./components/AccountPage').then(module => ({ default: module.AccountPage })));
const CustomerHistoryPage = React.lazy(() => import('./components/CustomerHistoryPage').then(module => ({ default: module.CustomerHistoryPage })));
const SupportTicketsPage = React.lazy(() => import('./components/SupportTicketsPage').then(module => ({ default: module.SupportTicketsPage })));
const HelpPage = React.lazy(() => import('./components/HelpPage').then(module => ({ default: module.HelpPage })));
const EmailLinkSignInPage = React.lazy(() => import('./components/EmailLinkSignInPage').then(module => ({ default: module.EmailLinkSignInPage })));
import { ErrorPage } from './components/ErrorPages';
import { pageMetadata } from './lib/pageMetadata';
const PolicyPage = React.lazy(() => import('./components/PolicyPage').then(module => ({ default: module.PolicyPage })));
import { LegalFooterLinks } from './components/LegalFooterLinks';
import { BUSINESS_DETAILS, POLICY_ROUTES } from './lib/trustContent';
import { businessDetails } from './lib/policyTranslations';
import { normalizeSubscriberId, subscriberError } from './lib/subscriberValidation';
import { calculateConnectionExpiry, getPackDuration } from './lib/connectionExpiry';
import type { PreviousRecharge } from './lib/rechargeRecommendations';
import React, { useState, useEffect, useRef } from 'react';
import { House, Television, History, User } from './lib/icons';
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Link,
  useNavigate,
  useLocation,
  useParams
} from 'react-router-dom';
import { Header } from './components/Header';
const RechargeFlow = React.lazy(() => import('./components/RechargeFlow').then(module => ({ default: module.RechargeFlow })));
const AuthModal = React.lazy(() => import('./components/AuthModal').then(module => ({ default: module.AuthModal })));
const PaymentModal = React.lazy(() => import('./components/PaymentModal').then(module => ({ default: module.PaymentModal })));
const RechargeAssistant = React.lazy(() => import('./components/RechargeAssistant').then(module => ({ default: module.RechargeAssistant })));
const ReceiptModal = React.lazy(() => import('./components/ReceiptModal').then(module => ({ default: module.ReceiptModal })));
const SavedConnections = React.lazy(() => import('./components/SavedConnections').then(module => ({ default: module.SavedConnections })));
const ShopPage = React.lazy(() => import('./components/shop/ShopPage').then(m => ({default:m.ShopPage})));
const AdminPortal = React.lazy(() => import('./components/AdminPortal').then(module => ({ default: module.AdminPortal })));
const NewConnectionModal = React.lazy(() => import('./components/NewConnectionModal').then(module => ({ default: module.NewConnectionModal })));
const NewConnectionPages = React.lazy(() => import('./components/NewConnection/NewConnectionPages').then(module => ({ default: module.NewConnectionPages })));
const BrowsePlansView = React.lazy(() => import('./components/BrowsePlans/BrowsePlansView').then(module => ({ default: module.BrowsePlansView })));
import {
  Language,
  UserProfile,
  DthConnection,
  DthPlan,
  DthOperator,
  SubscriberDetails,
  RechargeOrder,
  DthOperatorId,
  BrowsePlan,
  AdminTabId,
  canonicalizeDthOperatorId,
  isSameDthOperatorGroup,
} from './types';
import { translations } from './lib/translations';
import { getOperatorTheme, OPERATOR_THEMES } from './lib/theme';
import { auth, db, isFirebaseConfigured, sanitizePayload } from './lib/firebase';
import { saveAccountProfile } from './lib/accountProfile';
import { observeAccountSession, signOutAccount } from './lib/accountSession';
import { collection, doc, onSnapshot, setDoc, deleteDoc, query, where, QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import {
  Tv,
} from './lib/icons';

function AdminRouteWrapper({
  authChecking,
  currentLang,
  user,
  onOpenAuth,
  onUpdateUserRole,
  currentTheme,
}: {
  authChecking: boolean;
  currentLang: Language;
  user: UserProfile | null;
  onOpenAuth: () => void;
  onUpdateUserRole?: (updated: UserProfile) => void;
  currentTheme: any;
}) {
  const { tab } = useParams<{ tab?: string }>();
  const routeLocation = useLocation();
  const navigate = useNavigate();

  const mapSubTab = (param?: string): AdminTabId => {
    if (param === 'new-connections') return 'new-connections';
    if (param === 'catalog') return 'catalog';
    if (param === 'shop') return 'shop';
    if (param === 'tickets') return 'tickets';
    if (param === 'rewards') return 'rewards';
    if (param === 'technicians') return 'technicians';
    if (param === 'api-test') return 'api-test';
    if (!param) return 'pending';
    if (param === 'ai') return 'ai';
    if (param === 'customer' || param === 'customers') return 'customers';
    if (param === 'pending' || param === 'worker' || param === 'dealer') return 'pending';
    if (param === 'overview') return 'overview';
    if (param === 'recharge' || param === 'recharges' || param === 'orders') return 'recharges';
    if (param === 'pack' || param === 'packs' || param === 'plan' || param === 'plans') return 'packs';
    if (param === 'payment' || param === 'payments') return 'payments';
    if (param === 'report' || param === 'reports' || param === 'audit') return 'reports';
    if (param === 'operator' || param === 'operators') return 'operators';
    if (param === 'approval' || param === 'approvals' || param === 'admin-access') return 'approvals';
    return 'customers';
  };

  const currentTab = mapSubTab(tab);
  if (pageMetadata(routeLocation.pathname).status === 404) return <ErrorPage status={404} currentLang={currentLang} />;

  return (
    <AdminPortal
      authChecking={authChecking}
      currentLang={currentLang}
      user={user}
      onOpenAuth={onOpenAuth}
      onUpdateUserRole={onUpdateUserRole}
      onBackToCustomerFlow={() => navigate('/')}
      initialTab={currentTab}
      initialSearch={routeLocation.search}
      currentTheme={currentTheme}
      onPathChange={(newTab) => {
        navigate(`/admin/${newTab}`);
      }}
    />
  );
}


export function MainApp() {
  const [recharge, setRecharge] = useState(clientRechargeEnabled);
  useEffect(() => {
    let active = true;
    fetch('/api/auth/config', { cache: 'no-store' }).then(async response => { if (!response.ok) return; const data = await response.json(); if (active) { setClientRechargeEnabled(data.rechargeEnabled === true); setRecharge(data.rechargeEnabled === true); } }).catch(() => { /* Bootstrap remains authoritative; missing configuration fails closed. */ });
    return () => { active = false; };
  }, []);

  const navigate = useNavigate();
  const location = useLocation();
  const requestCustomTopUp = new URLSearchParams(location.search).get('topup') === '1';
  const rechargeAnotherConnection = new URLSearchParams(location.search).get('connection') === 'new';
  const chooseAnotherConnection = new URLSearchParams(location.search).get('connection') === 'another';
  const requestedPublicPlan = location.pathname === '/recharge' ? new URLSearchParams(location.search).get('plan') : null;
  useEffect(() => {
    const operator = new URLSearchParams(location.search).get('operator');
    if (['sun_direct', 'tata_play', 'airtel_dth', 'dish_tv', 'd2h'].includes(operator || '')) handleSelectOpId(operator as DthOperatorId);
  }, [location.search]);

  // Language state
  const [currentLang, setCurrentLang] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('dth_tamizhan_lang');
      if (saved === 'ta' || saved === 'en') return saved;
    } catch {}
    return 'en';
  });

  const handleLanguageChange = (lang: Language) => {
    setCurrentLang(lang);
    try {
      localStorage.setItem('dth_tamizhan_lang', lang);
    } catch {}
  };

  // User Authentication State
  const [user, setUser] = useState<UserProfile | null>(null);
  useSignupReferral(/^\/admin(?:\/|$)/.test(location.pathname) ? undefined : user?.uid);
  const [authInitializing, setAuthInitializing] = useState(!!auth);
  const [sessionError, setSessionError] = useState('');
  const [pastOrders, setPastOrders] = useState<{ uid: string; has: boolean } | null>(null);
  const hasPastRecharges = !!user && pastOrders?.uid === user.uid && pastOrders.has;
  useEffect(() => {
    let active = true; setPastOrders(null);
    if (user && !recharge) void (async () => { try {
      const response = await fetch('/api/my/history-presence', { headers: await paymentAuthHeaders(), cache: 'no-store' });
      if (!response.ok) return; const data = await response.json();
      if (active) setPastOrders({ uid: user.uid, has: data.hasOrders === true });
    } catch { /* Historical shortcut is optional, never expose another account's state. */ } })();
    return () => { active = false; };
  }, [user?.uid, recharge]);

  const signingOut = useRef(false);


  // Selected Operator / Theme
  const [selectedOpId, setSelectedOpId] = useState<DthOperatorId>(() => {
    try {
      const saved = localStorage.getItem('dth_selected_operator');
      if (saved && OPERATOR_THEMES[saved as DthOperatorId]) {
        return canonicalizeDthOperatorId(saved as DthOperatorId);
      }
    } catch {}
    return 'sun_direct';
  });

  const handleSelectOpId = (opId: DthOperatorId) => {
    const canonicalOpId = canonicalizeDthOperatorId(opId);
    setSelectedOpId(canonicalOpId);
    try {
      localStorage.setItem('dth_selected_operator', canonicalOpId);
    } catch {}
  };

  const currentTheme = getOperatorTheme(selectedOpId);

  // Saved Connections
  const [connectionOwner, setConnectionOwner] = useState(user?.uid || null);
  const [storedConnections, setConnections] = useState<DthConnection[]>(() => readConnectionCache(localStorage, user?.uid));
  const connections = ownedConnections(storedConnections, user?.uid);
  useEffect(() => {
    setConnections(readConnectionCache(localStorage, user?.uid));
    setConnectionOwner(user?.uid || null);
    setConnectionError('');
  }, [user?.uid]);

  // Modals
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);
  const [isNewDishOpen, setIsNewDishOpen] = useState(false);

  // Active Transaction Data
  const [activePaymentPlan, setActivePaymentPlan] = useState<any>(null);
  const [activeSubscriber, setActiveSubscriber] = useState<SubscriberDetails | null>(null);
  const [activeOperator, setActiveOperator] = useState<DthOperator | null>(null);
  const [activeSmartCard, setActiveSmartCard] = useState<string>('');
  const [activeVerificationProof, setActiveVerificationProof] = useState<string>();
  const reviewRequest = useRef<AbortController | null>(null);
  const reviewContext = useRef('');
  reviewContext.current = JSON.stringify([location.key, user?.uid || 'guest']);
  const [activeSaveBox, setActiveSaveBox] = useState<boolean>(true);

  const [lastCompletedOrder, setLastCompletedOrder] = useState<RechargeOrder | null>(null);
  const rechargeEntry = location.state?.rechargeEntry as {
    uid: string | null; connection: Pick<DthConnection, 'operator' | 'smartCardNumber' | 'packName'>; quickRecharge?: boolean;
  } | undefined;
  const prefillConn = rechargeEntry && rechargeEntry.uid === (user?.uid ?? null) ? rechargeEntry.connection : null;
  const repeatOrder = location.state?.previousRecharge as PreviousRecharge | undefined;
  const previousRecharge = user && repeatOrder?.user_id === user.uid ? repeatOrder : undefined;
  const [connectionError, setConnectionError] = useState('');

  useEffect(() => {
    try { localStorage.removeItem('dth_tamizhan_user'); } catch {}
    if (!auth) { setAuthInitializing(false); return; }
    return observeAccountSession(auth, db, profile => {
      setAuthInitializing(!profile && !!auth?.currentUser); setSessionError(''); setUser(profile);
      if (!profile) {
        setConnections([]); setConnectionOwner(null); setConnectionError('');
        setIsPaymentOpen(false); setIsReceiptOpen(false); setIsNewDishOpen(false);
        setActivePaymentPlan(null); setActiveSubscriber(null); setActiveOperator(null); setActiveSmartCard('');
        setLastCompletedOrder(null);
      }
    }, error => { setAuthInitializing(false); setSessionError(error); });
  }, []);

  // Load saved connections only for the active Firebase-backed account.
  useEffect(() => {
    let cancelled = false; let unsubscribe: (() => void) | undefined;
    if (user && recharge) {
      if (isFirebaseConfigured && db && user.uid) {
        const q = query(collection(db, 'dth_connections'), where('user_id', '==', user.uid));
        unsubscribe = onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
          if (cancelled || auth?.currentUser?.uid !== user.uid) return;
          if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites) {
            const remoteConns: DthConnection[] = [];
            snap.forEach((docSnap: QueryDocumentSnapshot<DocumentData>) => {
              const d = docSnap.data();
              if (d && d.smartCardNumber) {
                remoteConns.push({
                  id: d.id || docSnap.id,
                  user_id: d.user_id || user.uid,
                  operator: d.operator || 'sun_direct',
                  operatorName: d.operatorName || d.operator || 'DTH',
                  smartCardNumber: d.smartCardNumber,
                  nickname: d.nickname || `${d.operatorName || 'DTH'} Box`,
                  customerName: d.customerName || 'Subscriber',
                  balance: typeof d.balance === 'number' ? d.balance : 0,
                  expiryDate: d.expiryDate || undefined,
                  nextRechargeDate: d.nextRechargeDate || d.expiryDate || undefined,
                  lastRechargeDate: d.lastRechargeDate,
                  rechargeCompletedAt: d.rechargeCompletedAt,
                  packDurationMonths: d.packDurationMonths,
                  monthlyPackPrice: typeof d.monthlyPackPrice === 'number' ? d.monthlyPackPrice : 299,
                  packName: d.packName || 'Active Pack',
                  createdAt: d.createdAt || new Date().toISOString(),
                });
              }
            });
            setConnections(remoteConns);
          }
        }, (err) => {
          console.warn('[Firestore] Connections query note:', err);
        });
      }
    } else {
      localStorage.removeItem('dth_tamizhan_user');
    }
    return () => { cancelled = true; unsubscribe?.(); };
  }, [user?.uid, recharge]);

  // Persist Connections
  useEffect(() => {
    if (!user?.uid || connectionOwner !== user.uid) return;
    try {
      localStorage.setItem(connectionCacheKey(user.uid), JSON.stringify(ownedConnections(storedConnections, user.uid)));
    } catch {
      // Browser persistence is optional; the current React state stays usable.
    }
  }, [storedConnections, connectionOwner, user?.uid]);

  const handleAuthSuccess = () => {
    setIsAuthOpen(false);
  };

  const handleUpdateProfile = async (updates: Pick<UserProfile, 'displayName' | 'phoneNumber'>) => {
    if (!user) throw new Error(t.uiSignInEdit);

    if (!isFirebaseConfigured || !db || !auth) throw new Error(t.uiUnableToSaveProfilePleaseTryAgain);
    await saveAccountProfile(db, auth, user.uid, updates, t.uiSignInEdit);
    if (auth?.currentUser?.uid === user.uid) setUser(previous => previous?.uid === user.uid ? { ...previous, ...updates } : previous);
  };

  const handleSignOut = async () => {
    if (signingOut.current) return;
    signingOut.current = true; setSessionError('');
    try {
      await signOutAccount(auth);
      try { if (user?.uid) localStorage.removeItem(connectionCacheKey(user.uid)); } catch {}
      setConnections([]);
      setConnectionOwner(null);
      setConnectionError('');
      setIsPaymentOpen(false);
      setIsReceiptOpen(false);
      setLastCompletedOrder(null);
      setUser(null);
      try { localStorage.removeItem('dth_tamizhan_user'); } catch {}
      navigate('/');
    } catch {
      setSessionError(currentLang === 'ta' ? 'வெளியேற முடியவில்லை. மீண்டும் முயற்சிக்கவும்.' : 'Sign-out did not complete. Please try again.');
    } finally { signingOut.current = false; }
  };

  const handleInitiatePayment = async (
    plan: DthPlan | { name: string; price: number; validityDays: number; pack_type?: string; duration_months?: number },
    subscriber: SubscriberDetails | null,
    operator: DthOperator,
    smartCard: string,
    saveBox: boolean,
    stillCurrent: () => boolean = () => true
  ) => {
    if (user && (!auth?.currentUser || auth.currentUser.uid !== user.uid)) {
      setIsAuthOpen(true);
      return;
    }
    if (subscriberError(operator.id, smartCard)) {
      navigate('/recharge', { state: { rechargeEntry: {
        uid: user?.uid ?? null, connection: { operator: operator.id, smartCardNumber: smartCard },
      } } });
      return;
    }
    if (reviewRequest.current) throw new Error(currentLang === 'ta' ? 'சரிபார்ப்பு நடைபெறுகிறது. காத்திருக்கவும்.' : 'Verification is in progress. Please wait.');
    const controller = new AbortController();
    reviewRequest.current = controller;
    const context = reviewContext.current;
    const timeout = setTimeout(() => controller.abort(), 35_000);
    let proof: string | undefined;
    try { proof = await verifyRechargeSubscriber(operator.id, smartCard, operator.name, currentLang, controller.signal); }
    catch (error) {
      if (context !== reviewContext.current || !stillCurrent()) return;
      if (controller.signal.aborted) throw new Error(currentLang === 'ta' ? 'சரிபார்க்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்.' : 'Verification timed out. Please try again.');
      throw error;
    } finally { clearTimeout(timeout); if (reviewRequest.current === controller) reviewRequest.current = null; }
    if (context !== reviewContext.current || !stillCurrent() || controller.signal.aborted) return;
    setActiveVerificationProof(proof);
    setActivePaymentPlan(plan);
    setActiveSubscriber(subscriber);
    setActiveOperator(operator);
    setActiveSmartCard(smartCard);
    setActiveSaveBox(saveBox);
    setIsPaymentOpen(true);
  };

  const handlePaymentSuccess = async (completedOrder: RechargeOrder) => {
    setIsPaymentOpen(false);
    setLastCompletedOrder(completedOrder);
    setIsReceiptOpen(true);

    const existingBox = connections.find(connection => isSameDthOperatorGroup(connection.operator, completedOrder.operator) &&
      normalizeSubscriberId(connection.smartCardNumber) === normalizeSubscriberId(completedOrder.smartCardNumber));
    if (user && completedOrder.user_id === user.uid && (activeSaveBox || existingBox)) {
      const rechargeDate = completedOrder.createdAt;
      const packDurationMonths = Number(activePaymentPlan?.duration_months) || getPackDuration(completedOrder.packValidity) || (Number(activePaymentPlan?.validityDays) / 30) || undefined;
      const newConn: DthConnection = {
        id: existingBox?.id || `conn-${Date.now()}`,
        user_id: user?.uid || 'guest_user',
        operator: completedOrder.operator,
        operatorName: completedOrder.operatorName,
        smartCardNumber: completedOrder.smartCardNumber,
        nickname: existingBox?.nickname || `${completedOrder.operatorName} Box`,
        customerName: completedOrder.customerName,
        balance: existingBox?.balance,
        lastRechargeDate: rechargeDate,
        rechargeCompletedAt: completedOrder.rechargeStatus === 'completed' ? completedOrder.completedAt || completedOrder.updatedAt : undefined,
        packDurationMonths,
        nextRechargeDate: existingBox?.nextRechargeDate,
        expiryDate: existingBox?.expiryDate || (completedOrder.rechargeStatus === 'completed' && packDurationMonths
          ? calculateConnectionExpiry(completedOrder.completedAt || completedOrder.updatedAt, packDurationMonths) : undefined),
        monthlyPackPrice: completedOrder.amount,
        packName: completedOrder.packName,
        createdAt: new Date().toISOString(),
      };

      await handleAddConnection(newConn);
    }
  };

  const handleQuickRechargeFromSaved = (conn: DthConnection) => {
    if (!user || conn.user_id !== user.uid) return;
    handleSelectOpId(conn.operator);
    navigate('/recharge', { state: { rechargeEntry: {
      uid: user.uid, quickRecharge: true, connection: { operator: conn.operator, smartCardNumber: conn.smartCardNumber, packName: conn.packName },
    } } });
  };

  const handleAddConnection = async (conn: Omit<DthConnection, 'id' | 'createdAt'> | DthConnection) => {
    if (!user || conn.user_id !== user.uid) return;
    const fullConn: DthConnection = {
      ...conn,
      user_id: user.uid,
      id: 'id' in conn && conn.id ? conn.id : `conn-${Date.now()}`,
      createdAt: 'createdAt' in conn && conn.createdAt ? conn.createdAt : new Date().toISOString(),
    };
    if (subscriberError(fullConn.operator, fullConn.smartCardNumber)) return;
    const uid = user.uid;
    setConnectionError('');
    try {
      if (isFirebaseConfigured && db) await setDoc(doc(db, 'dth_connections', fullConn.id), sanitizePayload(fullConn));
      if (auth?.currentUser?.uid !== uid) return false;
      if (!isFirebaseConfigured || !db) setConnections(prev => [fullConn, ...ownedConnections(prev, uid).filter(c => c.id !== fullConn.id)]);
      return true;
    } catch {
      if (auth?.currentUser?.uid === uid) setConnectionError(currentLang === 'ta' ? '\u0b9a\u0bc7\u0bae\u0bbf\u0b95\u0bcd\u0b95 \u0bae\u0bc1\u0b9f\u0bbf\u0baf\u0bb5\u0bbf\u0bb2\u0bcd\u0bb2\u0bc8. \u0bae\u0bc0\u0ba3\u0bcd\u0b9f\u0bc1\u0bae\u0bcd \u0bae\u0bc1\u0baf\u0bb1\u0bcd\u0b9a\u0bbf\u0b95\u0bcd\u0b95\u0bb5\u0bc1\u0bae\u0bcd.' : 'Your connection could not be saved. Please try again.');
      return false;
    }
  };

  const handleDeleteConnection = async (id: string) => {
    if (!user || !connections.some(conn => conn.id === id && conn.user_id === user.uid)) return false;
    const uid = user.uid;
    setConnectionError('');
    try {
      if (isFirebaseConfigured && db) await deleteDoc(doc(db, 'dth_connections', id));
      if (auth?.currentUser?.uid !== uid) return false;
      if (!isFirebaseConfigured || !db) setConnections(prev => ownedConnections(prev, uid).filter(c => c.id !== id));
      return true;
    } catch {
      if (auth?.currentUser?.uid === uid) setConnectionError(currentLang === 'ta' ? '\u0ba8\u0bc0\u0b95\u0bcd\u0b95 \u0bae\u0bc1\u0b9f\u0bbf\u0baf\u0bb5\u0bbf\u0bb2\u0bcd\u0bb2\u0bc8. \u0bae\u0bc0\u0ba3\u0bcd\u0b9f\u0bc1\u0bae\u0bcd \u0bae\u0bc1\u0baf\u0bb1\u0bcd\u0b9a\u0bbf\u0b95\u0bcd\u0b95\u0bb5\u0bc1\u0bae\u0bcd.' : 'Your connection could not be removed. Please try again.');
      return false;
    }
  };

  const handleApplyPlanFromBrowse = (plan: BrowsePlan, connection: DthConnection) => {
    if (!user || connection.user_id !== user.uid) return;
    handleSelectOpId(plan.operator);
    navigate('/recharge?' + new URLSearchParams({ operator: plan.operator, plan: plan.id }), {
      state: { rechargeEntry: { uid: user.uid, connection: { operator: connection.operator, smartCardNumber: connection.smartCardNumber } } },
    });
  };
  const handleChooseBrowsePlan = (plan: BrowsePlan) => {
    handleSelectOpId(plan.operator);
    navigate('/recharge?' + new URLSearchParams({ operator: plan.operator, plan: plan.id }));
  };

  const handleAddNewConnectionAndApply = async (
    plan: BrowsePlan,
    newConnData: { smartCardNumber: string; nickname: string; customerName?: string }
  ) => {
    const operator = plan.operator;
    const operatorName = operator === 'dish_tv' ? 'Dish TV' : operator === 'd2h' ? 'D2H' : plan.operatorName || plan.operator;
    const newConn: DthConnection = {
      id: `conn-${Date.now()}`,
      user_id: user?.uid || 'guest_user',
      operator,
      operatorName,
      smartCardNumber: newConnData.smartCardNumber,
      nickname: newConnData.nickname || `${plan.name}`,
      customerName: newConnData.customerName || 'DTH Subscriber',
      balance: 0,
      expiryDate: new Date().toISOString().split('T')[0],
      monthlyPackPrice: plan.price,
      packName: plan.name,
      createdAt: new Date().toISOString(),
    };
    if (!await handleAddConnection(newConn)) return false;
    handleApplyPlanFromBrowse(plan, newConn);
    return true;
  };

  // Determine active tab name for header navigation highlighting
  const getActiveNavTab = () => {
    const path = location.pathname;
    if (path === '/') return 'home';
    if (path === '/technician/jobs') return 'technician-jobs';
    if (path === '/help' || path === '/service-request' || path === '/my-tickets') return 'help';
    if (pageMetadata(path).status !== 200) return 'error';
    if (POLICY_ROUTES.some(route => route.path === path)) return 'policies';
    if (path.startsWith('/admin') || path === '/worker' || path === '/dealer') return 'admin-portal';
    if (path.startsWith('/shop')) return 'shop';
    if (path.startsWith('/new-connection')) return 'new-connection';
    if (path.startsWith('/plans')) return 'plans';
    if (path.startsWith('/connections')) return 'connections';
    if (path === '/account/bookings') return 'bookings';
    if (path === '/account' || path.startsWith('/account/')) return 'account';
    if (path === '/history') return 'history';
    return 'recharge';
  };

  const handleNavTabChange = (tab: string) => {
    if (tab === 'recharge') navigate('/recharge');
    else if (tab === 'bookings') navigate('/account/bookings');
    else if (tab === 'new-connection') navigate('/new-connection');
    else if (tab === 'plans') navigate('/plans');
    else if (tab === 'connections') navigate('/connections');
    else if (tab === 'account') navigate('/account');
    else if (tab === 'history') navigate('/history');
    else if (tab === 'admin-portal') navigate('/admin/overview');
    else if (tab === 'new-dish') setIsNewDishOpen(true);
  };

  const t = translations[currentLang];
  const isLight = currentTheme.isLightMode;
  const activeTab = getActiveNavTab();
  const showTechnicianDashboard = activeTab === 'technician-jobs';
  const showCustomerNavigation = activeTab !== 'admin-portal' && !location.pathname.startsWith('/technician');
  const activeMobileTab = ['recharge', 'plans'].includes(activeTab) ? 'recharge'
    : ['account', 'connections', 'bookings'].includes(activeTab) ? 'account'
    : activeTab === 'new-connection' ? 'home' : activeTab;

  return (
    <div className={`app-shell min-h-screen flex flex-col ${currentTheme.pageBg} ${currentTheme.pageText}${showCustomerNavigation ? ' has-customer-mobile-nav' : ''}`}>
      <RouteEffects recharge={recharge} currentLang={currentLang} />
      <a href="#main-content" className="skip-link">{t.uiSkipContent}</a>
      {!showTechnicianDashboard && <Header
        recharge={recharge}
        showRechargeAssistant={recharge && showCustomerNavigation}
        showTechnicianReviewNotice={location.pathname !== '/technician/signup'}
        currentLang={currentLang}
        onLanguageChange={handleLanguageChange}
        user={user}
        onOpenAuth={() => setIsAuthOpen(true)}
        onUpdateProfile={handleUpdateProfile}
        onSignOut={handleSignOut}
        activeTab={activeTab}
        onTabChange={handleNavTabChange}
        currentTheme={currentTheme}
      />}

      <SiteTraffic excluded={authInitializing || Boolean(user && (user.role !== 'customer' || user.is_worker || user.is_plan_admin || isUserAdmin(user)))} lang={currentLang} />
      {/* Main Content View Container */}
      <main id="main-content" className={`app-main${showTechnicianDashboard ? ' app-main-technician' : ''}`}>
        {connectionError && <p role="alert" className="border border-rule rounded-lg p-3 my-3 text-error">{connectionError}</p>}
        {sessionError && <p role="alert" className="border border-rule rounded-lg p-3 my-3 text-error">{sessionError}</p>}
        {recharge && showCustomerNavigation && <React.Suspense fallback={null}><RechargeAssistant key={user?.uid || 'guest'} currentLang={currentLang} displayName={user?.displayName}
          isAuthenticated={!!user} onOpenAuth={() => setIsAuthOpen(true)}
          onCheckout={(plan, box, operator) => { setSessionError(''); void handleInitiatePayment(plan, null, operator, box.smartCardNumber, false).catch(error => setSessionError(error instanceof Error ? error.message : 'Account verification unavailable.')); }} /></React.Suspense>}
        <React.Suspense fallback={<section><h1>{pageMetadata(location.pathname, currentLang, recharge).title.split(' | ')[0]}</h1><p role="status">{translations[currentLang].loadingCatalog}</p></section>}>
        <Routes>
          <Route path="/shop/*" element={pageMetadata(location.pathname).status === 404 ? <ErrorPage status={404} currentLang={currentLang} /> : <ShopPage currentLang={currentLang} user={user} onOpenAuth={() => setIsAuthOpen(true)} />} />
          <Route path="/faq" element={<FaqPage path={location.pathname} currentLang={currentLang} />} />
          <Route path="/faq/:slug" element={pageMetadata(location.pathname).status === 404 ? <ErrorPage status={404} currentLang={currentLang} /> : <FaqPage path={location.pathname} currentLang={currentLang} />} />
          <Route path="/new-connection/*" element={<NewConnectionPages currentLang={currentLang} user={user} onOpenAuth={() => setIsAuthOpen(true)} />} />
          <Route path="/" element={rechargeReturnTarget(location.search).startsWith('/history')
            ? <Navigate to={rechargeReturnTarget(location.search)} replace />
            : authInitializing ? <section className="home-session-placeholder" aria-busy="true">
              <p role="status">{currentLang === 'ta' ? 'முகப்பு ஏற்றப்படுகிறது…' : 'Loading your home page…'}</p>
            </section>
              : <LaunchHome currentLang={currentLang} user={user} isSignedIn={!!user} recharge={recharge} connections={connections} onOpenAuth={() => setIsAuthOpen(true)} onRechargeConnection={handleQuickRechargeFromSaved} />} />
          <Route
            path="/recharge"
            element={
              recharge ? chooseAnotherConnection ? (
                <section className="recharge-page">
                  <div className="recharge-workbench">
                    <h1>{currentLang === 'ta' ? 'வேறு இணைப்புக்கு ரீசார்ஜ் செய்யவும்' : 'Recharge another connection'}</h1>
                    <div className="recharge-repeat-options">
                      {connections.filter(connection => connection.id !== location.state?.excludedConnectionId).map(connection => (
                        <button key={connection.id} type="button" className="recharge-repeat-option" onClick={() => handleQuickRechargeFromSaved(connection)}>
                          <span>{connection.nickname || connection.operatorName}</span>
                          <bdi className="customer-subscriber-id">{connection.smartCardNumber}</bdi>
                        </button>
                      ))}
                      <Link to="/recharge?connection=new" className="account-primary">{currentLang === 'ta' ? 'புதிய வாடிக்கையாளர் எண்ணை உள்ளிடவும்' : 'Enter a new customer ID'}</Link>
                    </div>
                  </div>
                </section>
              ) : (
              <RechargeFlow
                key={`${user?.uid || 'guest'}:${location.key}`}
                onOpenAuth={() => setIsAuthOpen(true)}
                currentLang={currentLang}
                user={user}
                savedConnections={connections}
                onInitiatePayment={handleInitiatePayment}
                requestCustomTopUp={requestCustomTopUp}
                quickRecharge={!!prefillConn && rechargeEntry?.quickRecharge === true}
                prefillConnection={rechargeAnotherConnection || previousRecharge ? null : prefillConn}
                previousRecharge={rechargeAnotherConnection ? undefined : previousRecharge}
                initialPlanId={rechargeAnotherConnection || previousRecharge ? null : requestedPublicPlan}
                selectedOpId={selectedOpId}
                onSelectOpId={handleSelectOpId}
                currentTheme={currentTheme}
              />
              ) : <Navigate to={rechargeReturnTarget(location.search)} replace />
            }
          />
          <Route
            path="/plans"
            element={
              recharge ? (
              <BrowsePlansView
                currentTheme={currentTheme}
                currentLang={currentLang}
                user={user}
                connections={connections}
                onOpenAuth={() => setIsAuthOpen(true)}
                onApplyPlanToBox={handleApplyPlanFromBrowse}
                onChoosePlan={handleChooseBrowsePlan}
                onAddNewConnectionAndApply={handleAddNewConnectionAndApply}
              />
              ) : <Navigate to={rechargeReturnTarget(location.search)} replace />
            }
          />
          <Route
            path="/connections"
            element={
              recharge ? (
              <SavedConnections
                connections={connections}
                currentLang={currentLang}
                user={user}
                onQuickRecharge={handleQuickRechargeFromSaved}
                onAddConnection={handleAddConnection}
                onDeleteConnection={handleDeleteConnection}
                onOpenAuth={() => setIsAuthOpen(true)}
                currentTheme={currentTheme}
              />
              ) : <Navigate to={rechargeReturnTarget(location.search)} replace />
            }
          />
          {!recharge && ['/recharge/*', '/plans/*', '/connections/*'].map(path => <Route key={path} path={path} element={<Navigate to={rechargeReturnTarget(location.search)} replace />} />)}
          {POLICY_ROUTES.map(route => <Route key={route.key} path={route.path} element={<PolicyPage policy={route.key} currentLang={currentLang} />} />)}
          <Route path="/account/bookings" element={<MyBookings key={user?.uid || 'guest'} user={user} lang={currentLang} onOpenAuth={() => setIsAuthOpen(true)} />} />
          <Route path="/technician/signup" element={<TechnicianSignup key={user?.uid || 'guest'} user={user} lang={currentLang} onLanguageChange={handleLanguageChange} onSignOut={handleSignOut} onOpenAuth={() => setIsAuthOpen(true)} />} />
          <Route path="/technician/jobs" element={<TechnicianJobs key={user?.uid || 'guest'} user={user} lang={currentLang} onLanguageChange={handleLanguageChange} onSignOut={handleSignOut} onOpenAuth={() => setIsAuthOpen(true)} />} />
          <Route path="/technician" element={<Navigate to="/technician/jobs" replace />} />
          <Route path="/account" element={<AccountPage recharge={recharge} hasPastRecharges={hasPastRecharges} key={user?.uid || 'guest'} user={user} connections={connections} currentLang={currentLang} onOpenAuth={() => setIsAuthOpen(true)} onSignOut={handleSignOut} onUpdateProfile={handleUpdateProfile} />} />
          <Route path="/history" element={<CustomerHistoryPage user={user} currentLang={currentLang} onOpenAuth={() => setIsAuthOpen(true)} />} />
          <Route path="/help" element={<HelpPage key={`${user?.uid || 'guest'}-${location.key}`} user={user} currentLang={currentLang} onOpenAuth={() => setIsAuthOpen(true)} />} />
          <Route path="/support" element={<Navigate to="/help" replace state={location.state} />} />
          <Route path="/service-request" element={<Navigate to={`/help${location.search}`} replace state={location.state} />} />
          <Route path="/my-tickets" element={<SupportTicketsPage key={user?.uid || 'guest'} user={user} list onOpenAuth={() => setIsAuthOpen(true)} />} />
          <Route path="/auth/email-link" element={<EmailLinkSignInPage user={user} currentLang={currentLang} onOpenAuth={() => setIsAuthOpen(true)} />} />
          <Route path="/500" element={<ErrorPage status={500} currentLang={currentLang} />} />

          {/* Admin Routes with react-router parameterization */}
          <Route
            path="/admin"
            element={
              <Navigate to="/admin/overview" replace />
            }
          />
          <Route
            path="/admin/:tab"
            element={
              <AdminRouteWrapper
                authChecking={authInitializing}
                currentLang={currentLang}
                user={user}
                onOpenAuth={() => setIsAuthOpen(true)}
                onUpdateUserRole={(updated) => setUser(updated)}
                currentTheme={currentTheme}
              />
            }
          />

          {/* Legacy route redirects */}
          <Route path="/worker" element={<Navigate to="/admin/pending" replace />} />
          <Route path="/dealer" element={<Navigate to="/admin/pending" replace />} />
          <Route path="*" element={<ErrorPage status={404} currentLang={currentLang} />} />
        </Routes>
        </React.Suspense>
      </main>

      {/* Footer */}
      {location.pathname !== '/' && !showTechnicianDashboard && <footer id="site-footer" tabIndex={-1} className={`app-footer ${currentTheme.footerBg} ${currentTheme.footerText}`}>
        <div className="app-footer-inner">
          <div className="footer-overview">
            <Link to="/" className="footer-brand" aria-label={t.uiDTHTamizhanHome}>
              <span className="brand-logo-mark" aria-hidden="true"><img className="brand-logo-image" src="/dth-tamizhan-logo-64.webp?v=brand-20261230" srcSet="/dth-tamizhan-logo-64.webp?v=brand-20261230 64w, /dth-tamizhan-logo-128.webp?v=brand-20261230 128w" sizes="48px" width="128" height="128" alt="" /></span>
              <span className="footer-brand-title">{t.brandTitle}</span>
            </Link>
            <p className="footer-tagline">{recharge ? t.brandTagline : t.launchTagline}</p>
            <div className="footer-support">
              <Link to="/help">{currentLang === 'ta' ? 'உதவி பெற' : 'Get Help'}</Link>
              <p>{businessDetails(currentLang).supportHours}</p>
            </div>
          </div>
          <LegalFooterLinks currentLang={currentLang} />
        </div>
        <div className="footer-bottom">
          <p className="footer-copyright">© {new Date().getFullYear()} {BUSINESS_DETAILS.legalName} · {t.brandTitle}</p>
          <p className="footer-disclaimer">{recharge ? t.footerDisclaimer : t.launchFooter}</p>
        </div>
      </footer>}

      {showCustomerNavigation && <div className="customer-mobile-dock">
        <nav className="customer-mobile-nav" aria-label={t.uiMainNavigation}>
          <Link to="/" aria-current={activeMobileTab === 'home' ? 'page' : undefined}><House size={21} aria-hidden="true" /><span>{currentLang === 'ta' ? 'முகப்பு' : 'Home'}</span></Link>
          {recharge && <Link to="/recharge" aria-current={activeMobileTab === 'recharge' ? 'page' : undefined}><Television size={21} aria-hidden="true" /><span>{currentLang === 'ta' ? 'ரீசார்ஜ்' : 'Recharge'}</span></Link>}
          {recharge && <div id="mobile-assistance-control" className="mobile-assistance-slot" />}
          <Link to="/history" aria-label={currentLang === 'ta' ? 'வரலாறு' : 'Recharge History'} aria-current={activeMobileTab === 'history' ? 'page' : undefined}><History size={21} aria-hidden="true" /><span>{currentLang === 'ta' ? 'வரலாறு' : 'History'}</span></Link>
          <Link to="/account" aria-current={activeMobileTab === 'account' ? 'page' : undefined}><User size={21} aria-hidden="true" /><span>{currentLang === 'ta' ? 'கணக்கு' : 'Account'}</span></Link>
        </nav>
      </div>}

      {/* Global Modals */}
      <React.Suspense fallback={null}>
      {isAuthOpen && <AuthModal
        currentUser={user}
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        currentLang={currentLang}
        onSuccess={handleAuthSuccess}
      />}
      </React.Suspense>

      <React.Suspense fallback={null}>
      {recharge && activeOperator && (
        <PaymentModal
          isOpen={isPaymentOpen}
          onClose={() => setIsPaymentOpen(false)}
          currentLang={currentLang}
          currentTheme={currentTheme}
          user={user}
          plan={activePaymentPlan}
          subscriber={activeSubscriber}
          operator={activeOperator}
          smartCard={activeSmartCard}
          verificationProof={activeVerificationProof}
          saveBox={activeSaveBox}
          onPaymentSuccess={handlePaymentSuccess}
        />
      )}

      {lastCompletedOrder && <ReceiptModal
        order={lastCompletedOrder}
        onClose={() => setIsReceiptOpen(false)}
        currentLang={currentLang}
      />}

      {recharge && isNewDishOpen && <NewConnectionModal
        isOpen={isNewDishOpen}
        onClose={() => setIsNewDishOpen(false)}
        currentLang={currentLang}
      />}
      </React.Suspense>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <MainApp />
    </BrowserRouter>
  );
}
