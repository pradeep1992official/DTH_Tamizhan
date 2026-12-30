import { clientRechargeEnabled } from '../lib/rechargeFeature';
import { ShoppingBag } from '../lib/icons';
import { Link } from 'react-router-dom';
import { House, Lightning, SquaresFour, Television, Lifebuoy, Wrench } from '../lib/icons';
import React, { useState, useRef, useEffect } from 'react';
import {
  User,
  LogOut,
  ShieldCheck,
  ChevronDown,
  ChevronRight,
  UserCheck,
  Sliders,
  Clock,
  Ticket,
  Calendar,
  Layers,
  Menu,
  X
} from '../lib/icons';
import { Language, UserProfile } from '../types';
import { AdminNavigationError, verifyAdminNavigationAccess } from '../lib/adminNavigationAccess';
import { translations } from '../lib/translations';
import { OperatorTheme } from '../lib/theme';
import { hasSeenTechnicianReview, technicianApi } from '../lib/technicianApi';

interface HeaderProps {
  recharge?: boolean;
  showRechargeAssistant?: boolean;
  showTechnicianReviewNotice?: boolean;
  currentLang: Language;
  onLanguageChange: (lang: Language) => void;
  user: UserProfile | null;
  onOpenAuth: () => void;
  onUpdateProfile: (updates: Pick<UserProfile, 'displayName' | 'phoneNumber'>) => Promise<void>;
  onSignOut: () => void;
  activeTab: string;
  onTabChange: (tab: string) => void;
  currentTheme: OperatorTheme;
}

export const Header: React.FC<HeaderProps> = ({
  currentLang,
  recharge = clientRechargeEnabled(),
  showRechargeAssistant = false,
  showTechnicianReviewNotice = true,
  onLanguageChange,
  user,
  onOpenAuth,
  onSignOut,
  activeTab,
  onTabChange,
  currentTheme,
}) => {
  const t = translations[currentLang];
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isProfileDropdownOpen, setIsProfileDropdownOpen] = useState(false);
  const [technicianStatusRefresh, setTechnicianStatusRefresh] = useState(0);
  const [technicianStatus, setTechnicianStatus] = useState<{ uid: string; status: 'approved' | 'applicant' | 'none'; reviewedAt?: string } | null>(null);
  const [adminAccess, setAdminAccess] = useState<{ uid: string; status: 'checking' | 'allowed' | 'denied' | 'error' } | null>(null);
  const [adminAccessRetry, setAdminAccessRetry] = useState(0);
  const [adminAccessError, setAdminAccessError] = useState<'session' | 'server' | 'network'>('server');
  const dropdownRef = useRef<HTMLDivElement>(null);
  const supportRef = useRef<HTMLDetailsElement>(null);
  const isAdmin = !!user && adminAccess?.uid === user.uid && adminAccess.status === 'allowed';
  const status = technicianStatus?.uid === user?.uid ? technicianStatus?.status : undefined;
  const reviewAvailable = showTechnicianReviewNotice && user && technicianStatus?.uid === user.uid
    && technicianStatus.reviewedAt && !hasSeenTechnicianReview(user.uid, technicianStatus.reviewedAt);
  const myJobsLabel = currentLang === 'ta' ? 'என் பணிகள்' : 'My Jobs';
  const technicianLabel = status === 'applicant'
    ? (currentLang === 'ta' ? 'விண்ணப்ப நிலை' : 'Application status')
    : (currentLang === 'ta' ? 'தொழில்நுட்ப நிபுணர் தளம்' : 'Technician portal');

  useEffect(() => {
    if (!user?.uid) {
      setTechnicianStatus(null);
      return;
    }
    const uid = user.uid;
    const controller = new AbortController();
    technicianApi('/api/technician/application', undefined, controller.signal).then(({ application }) => {
      if (controller.signal.aborted) return;
      setTechnicianStatus({
        uid,
        status: application?.status === 'approved' ? 'approved' : application ? 'applicant' : 'none',
        reviewedAt: application?.status !== 'pending' ? application?.reviewedAt : undefined,
      });
    }).catch(() => {
      // The application page can retry when the status is unavailable.
    });
    return () => controller.abort();
  }, [user?.uid, technicianStatusRefresh]);

  useEffect(() => {
    if (!user || !isProfileDropdownOpen) { setAdminAccess(null); return; }
    let active = true;
    const controller = new AbortController();
    setAdminAccess({ uid: user.uid, status: 'checking' });
    const timeout = setTimeout(() => {
      if (!active) return;
      controller.abort();
      setAdminAccessError('network');
      setAdminAccess({ uid: user.uid, status: 'error' });
    }, 10000);
    verifyAdminNavigationAccess(user.uid, controller.signal).then(allowed => {
      if (active && !controller.signal.aborted) setAdminAccess({ uid: user.uid, status: allowed ? 'allowed' : 'denied' });
    }).catch(error => {
      if (active) {
        setAdminAccessError(error instanceof AdminNavigationError ? error.reason : 'server');
        setAdminAccess({ uid: user.uid, status: 'error' });
      }
    }).finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [user?.uid, isProfileDropdownOpen, adminAccessRetry]);

  useEffect(() => {
    if (!isProfileDropdownOpen) return;
    dropdownRef.current?.querySelector<HTMLButtonElement>('#profile-settings-panel button')?.focus();
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setIsProfileDropdownOpen(false);
      document.getElementById('profile-dropdown-trigger-btn')?.focus();
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isProfileDropdownOpen]);

  // Close dropdowns on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (supportRef.current && !supportRef.current.contains(event.target as Node)) supportRef.current.open = false;
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsProfileDropdownOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    return () => document.removeEventListener('pointerdown', handleClickOutside);
  }, []);

  useEffect(() => { if (supportRef.current) supportRef.current.open = false; }, [activeTab]);

  useEffect(() => { setIsMobileMenuOpen(false); }, [activeTab]);
  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMobileMenuOpen(false);
        document.getElementById('header-menu-trigger')?.focus();
      }
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [isMobileMenuOpen]);
  const firstName = user?.displayName?.trim().split(/\s+/)[0]
    ?.toLocaleLowerCase(currentLang === 'ta' ? 'ta-IN' : 'en-IN')
    .replace(/(^|[-'’])\p{L}/gu, letter => letter.toLocaleUpperCase(currentLang === 'ta' ? 'ta-IN' : 'en-IN'));
  const isLight = currentTheme.isLightMode;

  return (
    <header className={`app-header ${currentTheme.headerBg}`} data-recharge={recharge} data-home={activeTab === 'home'}>
      {/* Main Navigation Bar */}
      <div className="app-header-inner">
        {/* Brand Treatment: Official DTH Tamizhan Logo */}
        <Link
          to="/"
          className="flex items-center gap-3 text-left group focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-current rounded-xl"
          id="brand-logo-btn"
          aria-label={translations[currentLang].uiDTHTamizhanHome}
        >
          <span className="brand-logo-mark" aria-hidden="true">
            <img className="brand-logo-image" src="/dth-tamizhan-logo-64.webp?v=brand-20261230" srcSet="/dth-tamizhan-logo-64.webp?v=brand-20261230 64w, /dth-tamizhan-logo-128.webp?v=brand-20261230 128w" sizes="48px" width="128" height="128" alt="" />
          </span>
          <span className="brand-title">{t.brandTitle}</span>
        </Link>

        {/* Center Navigation Links: Dynamic Token Styling */}
        <nav aria-label={t.uiMainNavigation} className="desktop-navigation">
          <Link to="/" aria-current={activeTab === 'home' ? 'page' : undefined}>{currentLang === 'ta' ? 'முகப்பு' : 'Home'}</Link>
          {recharge && <Link to="/recharge" aria-current={activeTab === 'recharge' ? 'page' : undefined}>{t.navRecharge}</Link>}
          {recharge && <Link to="/plans" aria-current={activeTab === 'plans' ? 'page' : undefined}>{t.navPlans}</Link>}
          <Link to="/shop" aria-current={activeTab === 'shop' ? 'page' : undefined}>{currentLang === 'ta' ? 'கடை' : 'Shop'}</Link>
          <Link to="/new-connection" aria-current={activeTab === 'new-connection' ? 'page' : undefined}>{t.ncNav}</Link>
          {status === 'approved' && <Link to="/technician/jobs" reloadDocument aria-current={activeTab === 'technician-jobs' ? 'page' : undefined}>{myJobsLabel}</Link>}
          <Link to="/help" aria-current={activeTab === 'help' ? 'page' : undefined}>{currentLang === 'ta' ? '\u0b89\u0ba4\u0bb5\u0bbf \u0baa\u0bc6\u0bb1' : 'Get Help'}</Link>
        </nav>

        {/* Right Action: Unified Profile & Settings Dropdown */}
        <div className="header-actions" ref={dropdownRef} onBlur={event => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) setIsProfileDropdownOpen(false);
        }}>
          {showRechargeAssistant && <div id="desktop-assistance-control" />}
          <details ref={supportRef} className="header-support" onToggle={event => {
            if (event.currentTarget.open) {
              setIsProfileDropdownOpen(false);
              setTechnicianStatusRefresh(value => value + 1);
            }
          }} onBlur={event => {
            if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) event.currentTarget.open = false;
          }} onKeyDown={event => {
            if (event.key === 'Escape') {
              event.currentTarget.open = false;
              event.currentTarget.querySelector('summary')?.focus();
            }
          }}>
            <summary>{currentLang === 'ta' ? 'உதவி' : 'Help'} <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" /></summary>
            <div className="header-support-panel">
              <strong>{currentLang === 'ta' ? 'உதவி வேண்டுமா?' : 'Need a hand?'}</strong>
              <p className="header-support-hours">{currentLang === 'ta' ? 'கட்டணம், ரீசார்ஜ், டிவி மற்றும் புதிய இணைப்புக்கு உதவி பெறுங்கள்.' : 'Get help with payments, recharges, TV and new connections.'}</p>
              <Link className="header-support-contact" to="/help">{currentLang === 'ta' ? 'உதவி பெற' : 'Open Get Help'}<ChevronRight size={15} aria-hidden="true" /></Link>
              {status !== 'approved' && <Link className="header-technician-link" to="/technician/signup" reloadDocument onClick={() => { if (supportRef.current) supportRef.current.open = false; }}><Wrench size={18} aria-hidden="true" /><span>{technicianLabel}</span><ChevronRight size={15} aria-hidden="true" /></Link>}
            </div>
          </details>
          <div className="header-language" role="group" aria-label={t.uiLanguage}>
            <button type="button" lang="ta" aria-pressed={currentLang === 'ta'} onClick={() => onLanguageChange('ta')}>தமிழ்</button>
            <span aria-hidden="true">|</span>
            <button type="button" lang="en" aria-pressed={currentLang === 'en'} onClick={() => onLanguageChange('en')}>EN</button>
          </div>
          <div className="relative header-profile">
            <button
              id="profile-dropdown-trigger-btn"
              type="button"
              aria-label={[t.uiAccount, user?.displayName || user?.email].filter(Boolean).join(': ')}
              onClick={() => { if (supportRef.current) supportRef.current.open = false; setIsMobileMenuOpen(false); setIsProfileDropdownOpen(!isProfileDropdownOpen); }}
              onKeyDown={event => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setIsMobileMenuOpen(false);
                  setIsProfileDropdownOpen(true);
                  dropdownRef.current?.querySelector<HTMLButtonElement>('#profile-settings-panel button')?.focus();
                }
              }}
              aria-expanded={isProfileDropdownOpen}
              aria-controls="profile-settings-panel"
              className={`flex items-center gap-2.5 px-3 py-1.5 rounded-xl border transition-colors shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current ${
                isLight
                  ? 'bg-paper hover:bg-paper border-rule text-ink'
                  : 'bg-ink hover:bg-ink border-accent text-accent-ink'
              }`}
            >
              {user?.photoURL ? (
                <img className="header-avatar" src={user.photoURL} alt="" referrerPolicy="no-referrer" />
              ) : user ? (
                <div
                  className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shadow-inner"
                  style={{ backgroundColor: `color-mix(in oklab, ${currentTheme.primaryColor} 15%, transparent)`, color: currentTheme.primaryColor, border: `1px solid color-mix(in oklab, ${currentTheme.primaryColor} 31%, transparent)` }}
                >
                  {user.displayName ? user.displayName[0].toUpperCase() : (user.email ? user.email[0].toUpperCase() : 'U')}
                </div>
              ) : (
                <div className={`w-7 h-7 rounded-full flex items-center justify-center ${isLight ? 'bg-paper text-ink-2' : 'bg-ink text-muted'}`}>
                  <User className="w-3.5 h-3.5" />
                </div>
              )}

              <div className="text-left">
                <p className={`text-xs font-bold leading-tight ${isLight ? 'text-ink' : 'text-accent-ink'}`}>
                  {firstName ? `${currentLang === 'ta' ? 'வணக்கம்' : 'Hi'}, ${firstName}` : (user?.email || (currentLang === 'ta' ? 'சுயவிவரம்' : 'Profile'))}
                </p>

              </div>

              <ChevronDown className={`w-3.5 h-3.5 opacity-60 transition-transform duration-200 ${isProfileDropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {/* Floating Profile Dropdown Menu */}
            {isProfileDropdownOpen && (
              <div id="profile-settings-panel" className={`profile-menu absolute right-0 mt-2 w-72 rounded-2xl shadow-2xl text-xs z-50 divide-y border ${
                isLight
                  ? 'bg-paper border-rule text-ink-2 divide-rule'
                  : 'bg-ink border-accent text-accent-ink divide-accent'
              }`}>
                {!user && (
                  <div className="profile-signin-row">
                    <button id="dropdown-signin-btn" type="button" onClick={() => { setIsProfileDropdownOpen(false); onOpenAuth(); }}>
                      <User className="w-4 h-4" aria-hidden="true" />
                      <span>{t.uiSignIn}</span>
                    </button>
                  </div>
                )}
                {user && (
                <>
                {/* User Summary Header */}
                <div className="profile-menu-identity px-4 py-3">
                  <p className={`font-bold text-sm truncate ${isLight ? 'text-ink' : 'text-accent-ink'}`}>
                    {user ? (user.displayName || user.email || t.customer) : t.guestUser}
                  </p>
                  <p className={`text-xs truncate mt-0.5 ${isLight ? 'text-ink-2' : 'text-muted'}`}>
                    {user ? (user.email || translations[currentLang].uiDTHAccountVerified) : t.signInPrompt}
                  </p>
                </div>

                {/* Account links; recharge tools are grouped separately. */}
                <div className="profile-menu-group">
                  <button id="dropdown-account-btn" type="button" onClick={() => { setIsProfileDropdownOpen(false); onTabChange('account'); }} className="w-full px-4 py-2 text-left flex items-center gap-2.5"><User className="w-4 h-4" aria-hidden="true" /><span>{t.uiYourAccount}</span></button>
                  <button id="dropdown-bookings-btn" type="button" onClick={() => { setIsProfileDropdownOpen(false); onTabChange('bookings'); }} aria-current={activeTab === 'bookings' ? 'page' : undefined} className="w-full px-4 py-2 text-left flex items-center gap-2.5"><Calendar className="w-4 h-4" aria-hidden="true" /><span>{t.ctTitle}</span></button>
                  <Link to="/my-tickets" className="profile-tickets-link" onClick={() => setIsProfileDropdownOpen(false)}><Ticket className="w-4 h-4" aria-hidden="true" /><span>{currentLang === 'ta' ? 'எனது ஆதரவுக் கோரிக்கைகள்' : 'My Support Requests'}</span></Link>
                </div>
                {recharge && <div className="profile-menu-group profile-recharge-tools">
                  <button id="dropdown-plans-btn" type="button" onClick={() => { setIsProfileDropdownOpen(false); onTabChange('plans'); }} className="w-full px-4 py-2 text-left flex items-center gap-2.5"><Layers className="w-4 h-4" aria-hidden="true" /><span>{t.navPlans}</span></button>
                  <button id="dropdown-view-profile-btn" type="button" onClick={() => { setIsProfileDropdownOpen(false); if (!user) onOpenAuth(); else onTabChange('connections'); }} className="w-full px-4 py-2 text-left flex items-center gap-2.5"><UserCheck className="w-4 h-4" aria-hidden="true" /><span>{t.navConnections}</span></button>
                  <button id="dropdown-history-btn" type="button" onClick={() => { setIsProfileDropdownOpen(false); onTabChange('history'); }} className="w-full px-4 py-2 text-left flex items-center gap-2.5"><Clock className="w-4 h-4" aria-hidden="true" /><span>{currentLang === 'ta' ? 'ரீசார்ஜ் விவரங்கள்' : 'Recharge History'}</span></button>
                </div>}

                </>
                )}

                <div className="profile-language-row">
                  <span className="text-sm text-ink-2">{translations[currentLang].uiLanguage}</span>
                  <div className="profile-language-options" role="group" aria-label={t.language}>
                    <button type="button" onClick={() => onLanguageChange('en')} aria-pressed={currentLang === 'en'}>{translations[currentLang].uiEnglish}</button>
                    <button type="button" onClick={() => onLanguageChange('ta')} aria-pressed={currentLang === 'ta'}>தமிழ்</button>
                  </div>
                </div>

                {/* Admin Operations Console - Restricted to authenticated admins */}
                {user && adminAccess?.uid === user.uid && adminAccess.status === 'checking' && (
                  <p role="status" className="px-4 py-2 text-muted">{translations[currentLang].uiCheckingAdminAccess}</p>
                )}
                {user && adminAccess?.uid === user.uid && adminAccess.status === 'error' && (
                  <div className="px-4 py-2 space-y-2">
                    <p role="alert">{translations[currentLang].uiUnableToVerifyAdminAccess}</p>
                    <p className="text-xs text-muted">{currentLang === 'ta'
                      ? adminAccessError === 'session' ? 'வெளியேறி மீண்டும் உள்நுழையவும். சிக்கல் தொடர்ந்தால் சேவையக Firebase அமைப்பைச் சரிபார்க்கவும்.' : 'சேவையக இணைப்பு மற்றும் Firebase நிர்வாக அமைப்பைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.'
                      : adminAccessError === 'session' ? 'Sign out and sign in again. If this continues, check the server Firebase credentials.'
                      : adminAccessError === 'network' ? 'Check your connection and retry. The authentication server could not be reached.'
                      : 'The server could not confirm access. Check the server Firebase configuration and retry.'}</p>
                    <button type="button" onClick={() => setAdminAccessRetry(value => value + 1)}>{translations[currentLang].uiRetryAccessCheck}</button>
                  </div>
                )}
                {isAdmin && (
                  <div className="py-1 border-t border-b border-rule-strong">
                    <button
                      id="dropdown-admin-portal-btn"
                      onClick={() => {
                        setIsProfileDropdownOpen(false);
                        onTabChange('admin-portal');
                      }}
                      className={`w-full px-4 py-2.5 text-left flex items-center justify-between transition-colors ${
                        isLight ? 'hover:bg-paper hover:text-ink' : 'hover:bg-ink hover:text-accent-ink'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <ShieldCheck className="w-4 h-4" style={{ color: currentTheme.primaryColor }} />
                        <span className="profile-admin-label"><span>{t.adminConsole}</span><small>{t.adminBadge}</small></span>
                      </span>
                      <ChevronRight className="w-4 h-4 shrink-0" />
                    </button>
                  </div>
                )}

                {user && (
                  <div className="py-1">
                    <button
                      id="dropdown-logout-btn"
                      onClick={() => {
                        setIsProfileDropdownOpen(false);
                        onSignOut();
                      }}
                      className="w-full px-4 py-2 text-left text-error hover:bg-error-soft hover:text-error flex items-center gap-2.5 transition-colors font-medium"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>{t.signOut}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
          <button id="header-menu-trigger" type="button" className="header-menu-trigger" aria-expanded={isMobileMenuOpen} aria-controls="header-mobile-navigation" aria-label={currentLang === 'ta' ? 'வழிசெலுத்தல் பட்டி' : 'Navigation menu'} onClick={() => { setIsProfileDropdownOpen(false); if (supportRef.current) supportRef.current.open = false; setIsMobileMenuOpen(open => !open); }}><span aria-hidden="true">{isMobileMenuOpen ? <X size={22} /> : <Menu size={22} />}</span></button>
        </div>
      </div>

      {/* Mobile Navigation Tab Bar */}
      <nav id="header-mobile-navigation" aria-label={t.uiMainNavigation} className={`mobile-navigation header-mobile-menu ${isMobileMenuOpen ? 'is-open' : ''}`}>
        <Link to="/" onClick={() => setIsMobileMenuOpen(false)} aria-current={activeTab === 'home' ? 'page' : undefined}><House size={20} aria-hidden="true" />{currentLang === 'ta' ? 'முகப்பு' : 'Home'}</Link>
        {recharge && <Link to="/recharge" onClick={() => setIsMobileMenuOpen(false)} aria-current={activeTab === 'recharge' ? 'page' : undefined}><Lightning size={20} aria-hidden="true" />{currentLang === 'ta' ? 'ரீசார்ஜ்' : t.navRecharge}</Link>}
        {recharge && <Link to="/plans" onClick={() => setIsMobileMenuOpen(false)} aria-current={activeTab === 'plans' ? 'page' : undefined}><SquaresFour size={20} aria-hidden="true" />{currentLang === 'ta' ? 'பேக்குகள்' : t.navPlans}</Link>}
        <Link to="/shop" onClick={() => setIsMobileMenuOpen(false)} aria-current={activeTab === 'shop' ? 'page' : undefined}><ShoppingBag size={20} aria-hidden="true" />{currentLang === 'ta' ? 'கடை' : 'Shop'}</Link>
        <Link to="/new-connection" onClick={() => setIsMobileMenuOpen(false)} aria-current={activeTab === 'new-connection' ? 'page' : undefined}><Television size={20} aria-hidden="true" />{currentLang === 'ta' ? 'புதிய இணைப்பு' : t.ncNav}</Link>
        <Link to="/help" onClick={() => setIsMobileMenuOpen(false)} aria-current={activeTab === 'help' ? 'page' : undefined}><Lifebuoy size={20} aria-hidden="true" />{currentLang === 'ta' ? 'உதவி' : 'Get Help'}</Link>
        {status === 'approved' ? (
          <Link to="/technician/jobs" reloadDocument onClick={() => setIsMobileMenuOpen(false)} aria-current={activeTab === 'technician-jobs' ? 'page' : undefined}><Wrench size={20} aria-hidden="true" />{myJobsLabel}</Link>
        ) : <Link className="mobile-technician-link" to="/technician/signup" reloadDocument onClick={() => setIsMobileMenuOpen(false)}><Wrench size={20} aria-hidden="true" />{technicianLabel}</Link>}
      </nav>
      {reviewAvailable && <div className="technician-review-update" role="status">
        <Link to="/technician/signup" reloadDocument>{currentLang === 'ta' ? 'உங்கள் விண்ணப்பம் பரிசீலிக்கப்பட்டது. நிலையைப் பார்க்கவும்.' : 'Your technician application was reviewed. View status.'}<ChevronRight size={16} aria-hidden="true" /></Link>
      </div>}
    </header>
  );
};
