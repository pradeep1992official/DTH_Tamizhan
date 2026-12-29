import { AdminShop } from './shop/AdminShop';
import { AdminOverview } from './Admin/AdminOverview';
import { adminNavigationGroups } from '../lib/adminNavigationGroups';
import { clientRechargeEnabled } from '../lib/rechargeFeature';
import { NewConnectionsTab } from './Admin/tabs/NewConnectionsTab';
import { CatalogTab } from './Admin/tabs/CatalogTab';
import { RewardsPanel } from './Admin/RewardsPanel';
import { TechniciansPanel } from './Admin/TechniciansPanel';
import { AdminAiPanel } from './Admin/AdminAiPanel';
import { DthLookupTestPanel } from './Admin/DthLookupTestPanel';
import { ServiceReceiptsPanel } from './Admin/ServiceReceiptsPanel';
import { TicketsPanel } from './Admin/TicketsPanel';
import React, { useState, useEffect, useRef } from 'react';
import {
  Users,
  BarChart3,
  Clock,
  RefreshCw,
  Layers,
  CreditCard,
  ArrowLeft,
  ShieldCheck,
  Ticket,
  MessageSquare,
  X,
  Radio,
  Menu
} from '../lib/icons';
import {
  Language,
  UserProfile,
  AdminTabId,
  isUserAdmin
} from '../types';
import { OperatorTheme } from '../lib/theme';
import { translations } from '../lib/translations';
import { useAdminData } from './Admin/hooks/useAdminData';
import { CustomersTab } from './Admin/tabs/CustomersTab';
import { PendingOrdersTab } from './Admin/tabs/PendingOrdersTab';
import { RechargesTab } from './Admin/tabs/RechargesTab';
import { PacksTab } from './Admin/tabs/PacksTab';
import { PaymentsTab } from './Admin/tabs/PaymentsTab';
import { ReportsTab } from './Admin/tabs/ReportsTab';
import { OperatorsTab } from './Admin/tabs/OperatorsTab';
import { ApprovalsTab } from './Admin/tabs/ApprovalsTab';

interface AdminPortalProps {
  currentLang: Language;
  user: UserProfile | null;
  authChecking?: boolean;
  onOpenAuth: () => void;
  onUpdateUserRole?: (updated: UserProfile) => void;
  onBackToCustomerFlow?: () => void;
  initialTab?: AdminTabId;
  initialSearch?: string;
  currentTheme: OperatorTheme;
  onPathChange?: (tab: AdminTabId) => void;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  currentLang,
  user,
  authChecking = false,
  onOpenAuth,
  onUpdateUserRole,
  onBackToCustomerFlow,
  initialTab = 'pending',
  initialSearch = '',
  currentTheme,
  onPathChange,
}) => {
  const t = translations[currentLang];
  const isLight = currentTheme.isLightMode;

  // Active Tab State
  const [activeTab, setActiveTab] = useState<AdminTabId>(initialTab === 'ai' ? 'tickets' : initialTab);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(initialTab === 'ai');
  const [aiMounted, setAiMounted] = useState(initialTab === 'ai');
  const aiTrigger = useRef<HTMLButtonElement>(null);
  const aiClose = useRef<HTMLButtonElement>(null);
  const [aiActions, setAiActions] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!aiOpen) return;
    aiClose.current?.focus();
    const mobile = window.matchMedia('(max-width: 767px)');
    const previousOverflow = document.body.style.overflow;
    const syncScroll = () => { document.body.style.overflow = mobile.matches ? 'hidden' : previousOverflow; };
    syncScroll();
    mobile.addEventListener('change', syncScroll);
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setAiOpen(false); aiTrigger.current?.focus(); }
    };
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('keydown', escape);
      mobile.removeEventListener('change', syncScroll);
      document.body.style.overflow = previousOverflow;
    };
  }, [aiOpen]);

  useEffect(() => {
    if (initialTab) {
      if (initialTab === 'ai') {
        setAiMounted(true);
        setAiOpen(true);
        onPathChange?.('tickets');
      } else setActiveTab(initialTab);
    }
  }, [initialTab]);

  const handleTabChange = (tab: AdminTabId) => {
    setMobileMenuOpen(false);
    setActiveTab(tab);
    onPathChange?.(tab);
  };

  // Toast notifications
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  // Unified Admin Data Hook
  const adminData = useAdminData(user, showToast);
  const {
    adminAuthorized,
    adminChecking,
    adminError,
    getAuthHeaders,
    customers,
    custLoading,
    customersError,
    fetchCustomers,
    orders,
    ordersLoading,
    ordersError,
    fetchOrders,
    plans,
    plansLoading,
    plansError,
    fetchPacks,
    setPlans,
    auditLogs,
    reportsLoading,
    fetchReports,
    payments,
    paymentsLoading,
    fetchPayments,
    paymentsNext,
    operators,
    operatorsLoading,
    operatorsError,
    fetchOperators,
    approvedAdmins,
    pendingRequests,
    accessLoading,
    fetchAccessList,
  } = adminData;

  // Fetch relevant tab data on tab switch or mount
  useEffect(() => {
    if (!user || !adminAuthorized) return;

    switch (activeTab) {
      case 'customers':
        fetchCustomers();
        break;
      case 'pending':
      case 'recharges':
        fetchOrders();
        break;
      case 'packs':
        fetchPacks();
        break;
      case 'payments':
        fetchPayments();
        break;
      case 'reports':
        fetchReports();
        fetchCustomers();
        fetchOrders();
        break;
      case 'operators':
        fetchOperators();
        break;
      case 'approvals':
        fetchAccessList();
        break;
    }
  }, [activeTab, user?.uid, adminAuthorized, fetchCustomers, fetchOrders, fetchPacks, fetchPayments, fetchReports, fetchOperators, fetchAccessList]);

  const isAdmin = adminAuthorized;

  if (authChecking || adminChecking) return <div className="admin-access" role="status" aria-live="polite" aria-busy="true">
    <h1 className="text-xl font-bold">{currentLang === 'ta' ? 'நிர்வாக அணுகல் சரிபார்க்கப்படுகிறது' : 'Checking administrator access...'}</h1>
  </div>;

  if (!user || !isAdmin) {
    return (
      <div className="admin-access">
        {adminError && <p role="alert" className="text-error">{adminError}</p>}
        <div className="admin-access-icon">
          <ShieldCheck className="w-7 h-7" />
        </div>
        <h1 className={`text-xl font-bold mb-2 ${isLight ? 'text-ink' : 'text-accent-ink'}`}>{t.restrictedAccess}</h1>
        <p className={`text-sm mb-6 ${isLight ? 'text-ink' : 'text-muted'}`}>
          {t.restrictedAccessDesc}
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={onOpenAuth}
            className="admin-primary w-full sm:w-auto"
          >
            {t.googleOption}
          </button>
          {onBackToCustomerFlow && (
            <button
              type="button"
              onClick={onBackToCustomerFlow}
              className="admin-quiet w-full sm:w-auto"
            >
              {t.backToCustomerPortal}
            </button>
          )}
        </div>
      </div>
    );
  }

  const pendingCount = orders.filter((o) => o.rechargeStatus === 'pending' || o.rechargeStatus === 'processing').length;

  const NAV_ITEMS: { id: AdminTabId; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'shop', label: currentLang === 'ta' ? 'கடை நிர்வாகம்' : 'Shop management', icon: <Layers className="w-4 h-4" /> },
    { id: 'overview', label: 'Operations overview', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'new-connections', label: currentLang === 'ta' ? 'புதிய இணைப்புகள்' : 'New Connections', icon: <Layers className="w-4 h-4" /> },
    { id: 'catalog', label: currentLang === 'ta' ? 'பட்டியல்' : 'Connection Catalog', icon: <Layers className="w-4 h-4" /> },
    { id: 'tickets', label: 'Tickets', icon: <Ticket className="w-4 h-4" /> },
    { id: 'rewards', label: 'Rewards & Discounts', icon: <CreditCard className="w-4 h-4" /> },
    { id: 'technicians', label: 'Technicians', icon: <Users className="w-4 h-4" /> },
    { id: 'customers', label: t.customersTab, icon: <Users className="w-4 h-4" /> },
    { id: 'pending', label: t.pendingOrdersTab, icon: <Clock className="w-4 h-4" />, badge: pendingCount },
    { id: 'recharges', label: t.rechargesTab, icon: <RefreshCw className="w-4 h-4" /> },
    { id: 'packs', label: t.packsTab, icon: <Layers className="w-4 h-4" /> },
    { id: 'payments', label: t.paymentsTab, icon: <CreditCard className="w-4 h-4" /> },
    { id: 'reports', label: t.reportsTab, icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'operators', label: t.operatorsTab, icon: <Radio className="w-4 h-4" /> },
    { id: 'api-test', label: 'DTH lookup', icon: <Radio className="w-4 h-4" /> },
    { id: 'approvals', label: t.approvalsTab, icon: <ShieldCheck className="w-4 h-4" /> },
  ];

  return (
    <div className={`admin-shell ${aiOpen ? 'has-ai-panel' : ''}`}>
      {adminError && <p role="alert" className="text-error">{adminError}</p>}
      {/* Toast */}
      {toastMsg && (
        <div role="status" className="admin-toast">
          {toastMsg}
        </div>
      )}

      <aside className="admin-rail" data-menu-open={mobileMenuOpen} onKeyDown={event => { if (event.key === 'Escape' && mobileMenuOpen) { setMobileMenuOpen(false); document.getElementById('admin-mobile-menu-trigger')?.focus(); } }}>
        <div className="admin-rail-heading">
          {onBackToCustomerFlow && (
            <button type="button" onClick={onBackToCustomerFlow} className="admin-back" title={t.backToCustomerPortal} aria-label={t.backToCustomerPortal}>
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div>
            <h1 className="admin-title">{t.adminOperations}</h1>
          </div>
          <button id="admin-mobile-menu-trigger" type="button" className="admin-mobile-menu-trigger" aria-expanded={mobileMenuOpen} aria-controls="admin-navigation-panel" onClick={() => setMobileMenuOpen(open => !open)}>{mobileMenuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}<span>{currentLang === 'ta' ? '\u0baa\u0b9f\u0bcd\u0b9f\u0bbf\u0baf\u0bb2\u0bcd' : 'Menu'}</span></button>
        </div>
        <div id="admin-navigation-panel" className="admin-navigation-panel">
        <div className="admin-account">
          <p className="admin-identity">
            <span className="admin-identity-label">{t.loggedInAs}</span>
            <strong className="admin-email" title={user.email}>{user.email}</strong>
          </p>
          <span className="admin-authorized"><ShieldCheck className="w-3.5 h-3.5" />{t.authorizedBadge}</span>
        </div>
        <nav aria-label="Admin sections" className="admin-nav admin-nav-grouped">
          <button type="button" aria-current={activeTab === 'overview' ? 'page' : undefined} className={`admin-nav-item ${activeTab === 'overview' ? 'is-active' : ''}`} onClick={() => handleTabChange('overview')}>Operations overview</button>
          {adminNavigationGroups.map(group => <details className="admin-nav-group" key={group.id} open={group.tabs.includes(activeTab)} data-active={group.tabs.includes(activeTab)}>
            <summary>{group.id === 'orders' ? <Ticket className="w-4 h-4" aria-hidden="true" /> : group.id === 'people' ? <Users className="w-4 h-4" aria-hidden="true" /> : group.id === 'catalog' ? <Layers className="w-4 h-4" aria-hidden="true" /> : <BarChart3 className="w-4 h-4" aria-hidden="true" />}<span>{currentLang === 'ta' ? group.ta : group.en}</span>{group.id === 'orders' && pendingCount > 0 && <span className="admin-count">{pendingCount}</span>}</summary>
            <div className="admin-nav-group-items">
          {group.tabs.map(id => NAV_ITEMS.find(item => item.id === id)!).map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabChange(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`admin-nav-item active:translate-y-px ${isActive ? 'is-active' : ''}`}
              >
                {item.icon}
                <span>{item.label}</span>
                {typeof item.badge === 'number' && item.badge > 0 && <span className="admin-count">{item.badge}</span>}
              </button>
            );
          })}
            </div>
          </details>)}
        </nav>
        </div>
      </aside>

      {/* Tab Contents */}
      <div className="admin-workspace">
        {!clientRechargeEnabled() && ['pending', 'recharges', 'packs', 'operators'].includes(activeTab) && <p role="status">{translations[currentLang].launchHistoryNotice}</p>}
        <div className="admin-workspace-heading"><h2>{NAV_ITEMS.find((item) => item.id === activeTab)?.label}</h2></div>
        {activeTab === 'shop' && <AdminShop key={user.uid} />}
        {activeTab === 'overview' && <AdminOverview getAuthHeaders={getAuthHeaders} />}
        {activeTab === 'tickets' && <TicketsPanel key={user.uid + initialSearch} initialSearch={initialSearch} getAuthHeaders={getAuthHeaders} />}
        {activeTab === 'rewards' && <RewardsPanel key={user.uid} getAuthHeaders={getAuthHeaders} />}
        {activeTab === 'technicians' && <TechniciansPanel key={user.uid} getAuthHeaders={getAuthHeaders} />}
        {activeTab === 'api-test' && <DthLookupTestPanel key={user.uid} getAuthHeaders={getAuthHeaders} />}
        {activeTab === 'customers' && (
          <CustomersTab
            customers={customers}
            custLoading={custLoading}
            customersError={customersError}
            onRefresh={() => void fetchCustomers()}
            getAuthHeaders={getAuthHeaders}
            currentTheme={currentTheme}
            currentLang={currentLang}
            showToast={showToast}
          />
        )}

        {activeTab === 'pending' && (
          <PendingOrdersTab
            orders={orders}
            ordersLoading={ordersLoading}
            ordersError={ordersError}
            onRefresh={() => void fetchOrders()}
            getAuthHeaders={getAuthHeaders}
            currentTheme={currentTheme}
            currentLang={currentLang}
            showToast={showToast}
          />
        )}

        {activeTab === 'recharges' && (
          <RechargesTab
            orders={orders}
            ordersLoading={ordersLoading}
            ordersError={ordersError}
            onRefresh={() => void fetchOrders()}
            getAuthHeaders={getAuthHeaders}
            currentTheme={currentTheme}
            currentLang={currentLang}
            showToast={showToast}
          />
        )}

        {activeTab === 'packs' && (
          <PacksTab
            plans={plans}
            plansLoading={plansLoading}
            plansError={plansError}
            onRefresh={fetchPacks}
            user={user}
            currentTheme={currentTheme}
            currentLang={currentLang}
            showToast={showToast}
            onPlansUpdated={(newPlans) => setPlans(newPlans)}
          />
        )}

        {activeTab === 'payments' && (
          <PaymentsTab
            getAuthHeaders={getAuthHeaders}
            payments={payments}
            paymentsLoading={paymentsLoading}
            onRefresh={() => void fetchPayments()}
            onLoadMore={() => { if (paymentsNext) void fetchPayments(paymentsNext); }}
            hasMore={Boolean(paymentsNext)}
            currentTheme={currentTheme}
            currentLang={currentLang}
          />
        )}

        {activeTab === 'payments' && <ServiceReceiptsPanel getAuthHeaders={getAuthHeaders} />}

        {activeTab === 'reports' && (
          <ReportsTab
            summary={adminData.reportSummary}
            getAuthHeaders={getAuthHeaders}
            auditLogs={auditLogs}
            customers={customers}
            orders={orders}
            reportsLoading={reportsLoading}
            onRefresh={fetchReports}
            currentTheme={currentTheme}
            currentLang={currentLang}
          />
        )}

        {activeTab === 'new-connections' && <NewConnectionsTab getAuthHeaders={getAuthHeaders} />}
        {activeTab === 'catalog' && <CatalogTab getAuthHeaders={getAuthHeaders} />}
        {activeTab === 'operators' && (
          <OperatorsTab
            operators={operators}
            operatorsLoading={operatorsLoading}
            operatorsError={operatorsError}
            onRefresh={fetchOperators}
            getAuthHeaders={getAuthHeaders}
            currentTheme={currentTheme}
            currentLang={currentLang}
            showToast={showToast}
          />
        )}

        {activeTab === 'approvals' && (
          <ApprovalsTab
            approvedAdmins={approvedAdmins}
            pendingRequests={pendingRequests}
            accessLoading={accessLoading}
            onRefresh={fetchAccessList}
            getAuthHeaders={getAuthHeaders}
            currentTheme={currentTheme}
            currentLang={currentLang}
            showToast={showToast}
            user={user}
          />
        )}
        {activeTab === 'customers' && adminData.customersNext && <button type="button" className="admin-primary" disabled={custLoading} onClick={() => void fetchCustomers(adminData.customersNext!)}>{currentLang === 'ta' ? 'மேலும் வாடிக்கையாளர்களை ஏற்றவும்' : 'Load more customers'}</button>}
        {['pending', 'recharges'].includes(activeTab) && adminData.ordersNext && <button type="button" className="admin-primary" disabled={ordersLoading} onClick={() => void fetchOrders(adminData.ordersNext!)}>{currentLang === 'ta' ? 'மேலும் ஆர்டர்களை ஏற்றவும்' : 'Load more orders'}</button>}
        {activeTab === 'payments' && adminData.paymentsNext && <button type="button" className="admin-primary" disabled={paymentsLoading} onClick={() => void fetchPayments(adminData.paymentsNext!)}>{currentLang === 'ta' ? 'மேலும் கட்டணங்களை ஏற்றவும்' : 'Load more payments'}</button>}
      </div>
      <button ref={aiTrigger} type="button" className="admin-ai-trigger" aria-label="Ask AI" aria-expanded={aiOpen} aria-controls="admin-ai-side-panel" onClick={() => { setAiMounted(true); setAiOpen(value => !value); }}>
        <MessageSquare className="w-5 h-5" aria-hidden="true" /><span>ASK AI</span>
      </button>
      <aside id="admin-ai-side-panel" className="admin-ai-side-panel" aria-labelledby="admin-ai-panel-title" hidden={!aiOpen}>
        <header className="admin-ai-panel-header">
          <h2 id="admin-ai-panel-title"><MessageSquare className="w-5 h-5" />{currentLang === 'ta' ? 'AI உதவியாளர்' : 'AI assistant'}</h2>
          <div className="admin-ai-header-actions"><div ref={setAiActions} /><button ref={aiClose} type="button" aria-label="Close AI assistant" title="Close AI assistant" onClick={() => { setAiOpen(false); aiTrigger.current?.focus(); }}><X className="w-4 h-4" /><span>{currentLang === 'ta' ? 'மூடு' : 'Close'}</span></button></div>
          {/* <p>{currentLang === 'ta' ? 'ரீசார்ஜ்கள் மற்றும் கோரிக்கைகள் பற்றி கேளுங்கள்.' : 'Ask about recharges and tickets.'}</p> */}
        </header>
        <div className="admin-ai-panel-body">{aiMounted && <AdminAiPanel key={user.uid} getAuthHeaders={getAuthHeaders} currentLang={currentLang} toolbarTarget={aiActions} />}</div>
      </aside>
    </div>
  );
};
