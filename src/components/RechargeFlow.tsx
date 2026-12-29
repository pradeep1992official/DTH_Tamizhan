import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { PaymentEnvironmentBanner } from './PaymentEnvironmentBanner';
import { RechargeDiscountOffers } from './RechargeDiscount';
import { useRewardsSettings } from '../lib/useRewards';
import { rechargeDiscountPaise } from '../lib/rewards';
import '../recharge-heading.css';
import { deduplicateBrowsePlans, catalogItemToBrowsePlan } from '../lib/browsePlansData';
import { formatMessage, localizeCustomerError } from '../lib/customerMessages';
import { TOP_UP_LIMITS, parseTopUpAmount, validateTopUpAmount } from '../lib/topUpAmount';
import { RechargeHelp } from './RechargeHelp';
import { formatPrice, formatDuration, monthlyEquivalent } from '../lib/catalog';
import { isCustomRecharge, rechargeRecommendations, type PreviousRecharge } from '../lib/rechargeRecommendations';
import { subscriberError, subscriberRule, subscriberLabel, subscriberPlaceholder, normalizeSubscriberId } from '../lib/subscriberValidation';
import { checkRechargeSubscriber } from '../lib/rechargeVerification';
import type { RechargeLookupDetails } from '../lib/dthLookup';
import { RechargeCheckDetails } from './RechargeCheckDetails';
import React, { useState, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  CreditCard,
  SquaresFour,
} from '../lib/icons';
import {
  DthOperator,
  DthOperatorId,
  DthPlan,
  SubscriberDetails,
  Language,
  UserProfile,
  DthConnection,
  PlanCatalogItem,
  canonicalizeDthOperatorId,
  isSameDthOperatorGroup,
} from '../types';
import { translations } from '../lib/translations';
import { PlanCatalogService } from '../lib/planCatalogService';
import { getOperatorTheme, OperatorTheme } from '../lib/theme';
import { HeroIllustrativeGraphic, OperatorCardLogo } from './BrandAssets';

interface RechargeFlowProps {
  currentLang: Language;
  user: UserProfile | null;
  savedConnections?: readonly DthConnection[];
  onOpenAuth?: () => void;
  onInitiatePayment: (plan: DthPlan | { name: string; price: number; validityDays: number; pack_type?: string; duration_months?: number }, subscriber: SubscriberDetails | null, operator: DthOperator, smartCard: string, saveBox: boolean, stillCurrent?: () => boolean) => void | Promise<void>;
  prefillConnection?: Pick<DthConnection, 'operator' | 'smartCardNumber' | 'packName'> | null;
  previousRecharge?: PreviousRecharge;
  initialPlanId?: string | null;
  requestCustomTopUp?: boolean;
  quickRecharge?: boolean;
  selectedOpId: DthOperatorId;
  onSelectOpId: (opId: DthOperatorId) => void;
  currentTheme: OperatorTheme;
}

export const RechargeFlow: React.FC<RechargeFlowProps> = ({
  currentLang,
  user,
  savedConnections = [],
  onOpenAuth,
  onInitiatePayment,
  prefillConnection,
  previousRecharge,
  initialPlanId: requestedPlanId,
  requestCustomTopUp = false,
  quickRecharge = false,
  selectedOpId,
  onSelectOpId,
  currentTheme,
}) => {
  const t = translations[currentLang];
  const [operators, setOperators] = useState<DthOperator[]>([]);
  const prefilledConnection = previousRecharge || prefillConnection;
  const [smartCardNumber, setSmartCardNumber] = useState(prefilledConnection?.smartCardNumber || '');
  const say = (en: string, ta: string) => currentLang === 'ta' ? ta : en;
  const ConnectionFields = prefilledConnection ? 'details' : 'div';
  function focusSubscriber() {
    const details = document.getElementById('recharge-connection-details');
    if (details instanceof HTMLDetailsElement) details.open = true;
    document.getElementById('smart-card-input')?.focus();
  }
  const [reviewPending, setReviewPending] = useState(false);
  const [reviewError, setReviewError] = useState<{ key: string; message: string } | null>(null);
  const reviewLocked = useRef(false);
  const selectionRef = useRef('');
  useEffect(() => () => { selectionRef.current = ''; }, []);
  const [validationError, setValidationError] = useState<string | null>(null);
  const idCheckKey = JSON.stringify([selectedOpId, smartCardNumber, currentLang, user?.uid]);
  const [idCheckState, setIdCheck] = useState<{ key: string; pending: boolean; verified?: boolean; message?: string; details?: RechargeLookupDetails } | null>(null);
  const idCheck = idCheckState?.key === idCheckKey ? idCheckState : null;
  const idCheckRequest = useRef<AbortController | null>(null);
  useEffect(() => {
    setIdCheck(null);
    return () => {
      idCheckRequest.current?.abort();
      idCheckRequest.current = null;
    };
  }, [selectedOpId, smartCardNumber, currentLang, user?.uid]);

  // Plan Catalog state with loading & error handling
  const [catalogPlans, setCatalogPlans] = useState<PlanCatalogItem[]>([]);
  const [isCatalogLoading, setIsCatalogLoading] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [planTab, setPlanTab] = useState<'recommended' | 'change_plan'>('recommended');
  // Default view state: 6 Months default selection
  const [hdDuration, setHdDuration] = useState<1 | 3 | 6 | 12>(6);
  const [sdDuration, setSdDuration] = useState<1 | 3 | 6 | 12>(6);
  const [selectedPackType, setSelectedPackType] = useState<'HD' | 'SD' | 'CUSTOM'>(requestCustomTopUp ? 'CUSTOM' : 'HD');
  useEffect(() => { if (requestCustomTopUp) { setPlanTab('recommended'); setSelectedPackType('CUSTOM'); } }, [requestCustomTopUp]);

  // Change Plan tab state
  const [customSelectedPlan, setCustomSelectedPlan] = useState<PlanCatalogItem | null>(null);

  // Custom amount support
  const previousCustom = previousRecharge && isCustomRecharge(previousRecharge);
  const validPreviousAmount = previousCustom ? parseTopUpAmount(previousRecharge.amount) : null;
  const previousCustomAmount = validPreviousAmount === null ? '' : String(validPreviousAmount);
  const [customAmount, setCustomAmount] = useState(previousCustomAmount);
  const [amountTouched, setAmountTouched] = useState(false);
  const amountError = validateTopUpAmount(customAmount, currentLang);
  const validCustomAmount = parseTopUpAmount(customAmount);
  const showAmountError = amountTouched && !!amountError;
  const [saveConnection, setSaveConnection] = useState(true);
  const [packBrowser, setPackBrowser] = useState<'all' | 'longer-hd' | null>(null);
  const rechargeHeading = useRef<HTMLHeadingElement>(null);
  const [repeatSelection, setRepeatSelection] = useState<string | null>(previousCustom ? 'custom' : null);
  const [dismissedPlanId, setDismissedPlanId] = useState<string | null>(null);
  const [prefillReady, setPrefillReady] = useState(!prefilledConnection);
  const initialPlanId = requestedPlanId === dismissedPlanId ? null : requestedPlanId;
  function changeOperator(opId: DthOperatorId) {
    if (!isSameDthOperatorGroup(opId, selectedOpId) && requestedPlanId) setDismissedPlanId(requestedPlanId);
    onSelectOpId(opId);
    setValidationError(null);
  }
  useEffect(() => {
    setCustomSelectedPlan(null);
    setCustomAmount(previousRecharge && isSameDthOperatorGroup(previousRecharge.operator, selectedOpId) ? previousCustomAmount : '');
    setAmountTouched(false);
    setPlanTab('recommended'); setSelectedPackType(requestCustomTopUp ? 'CUSTOM' : 'HD');
  }, [selectedOpId]);


  const visibleOperators = operators;

  // Fetch operators from backend API & listen for admin status toggles
  useEffect(() => {
    const loadOps = () => {
      fetch('/api/operators')
        .then((res) => res.json())
        .then((data) => {
          if (data.success && data.operators) {
            setOperators(data.operators);
          }
        })
        .catch((err) => console.error('Failed to load operators:', err));
    };

    loadOps();
    window.addEventListener('operators_updated', loadOps);
    return () => window.removeEventListener('operators_updated', loadOps);
  }, []);

  const fetchCatalog = () => {
    setIsCatalogLoading(true);
    setCatalogError(null);

    PlanCatalogService.getAllPlans({ allowFallback: false })
      .then((all) => {
        setCatalogPlans(all || []);
        if (all && all.length > 0) {
          setCatalogPlans(all);
          setCatalogError(null);
        } else {
          setCatalogError(t.catalogLoadError);
        }
        setIsCatalogLoading(false);
      })
      .catch((err) => {
        console.error('Failed to load plan catalog:', err);
        setCatalogError(err instanceof Error ? err.message : t.catalogLoadError);
        setIsCatalogLoading(false);
      });
  };

  // Live subscription to PlanCatalogService
  useEffect(() => {
    let isMounted = true;
    setIsCatalogLoading(true);

    const unsubscribe = PlanCatalogService.subscribeToPlans(
      (items) => {
        if (!isMounted) return;
        setCatalogPlans(items || []);
        if (items && items.length > 0) {
          setCatalogPlans(items);
          setCatalogError(null);
        }
        setIsCatalogLoading(false);
      },
      (err) => {
        if (!isMounted) return;
        console.error('Plan catalog subscription error:', err);
        setCatalogError(err.message || t.catalogLoadError);
        setIsCatalogLoading(false);
      }
    );


    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  // Handle prefill from saved connection
  useEffect(() => {
    const connection = prefilledConnection;
    if (connection) {
      onSelectOpId(canonicalizeDthOperatorId(connection.operator));
      setSmartCardNumber(connection.smartCardNumber);
      const error = subscriberError(connection.operator, connection.smartCardNumber, false, currentLang);
      setValidationError(error);
      if (error) focusSubscriber();
    }
    setPrefillReady(true);
  }, [prefillConnection, previousRecharge]);

  const currentOp = visibleOperators.find((o) => o.id === selectedOpId);



  // Filtered catalog for customer's selected operator
  const uniqueCatalogIds = new Set(deduplicateBrowsePlans(catalogPlans.map(catalogItemToBrowsePlan)).map(plan => plan.id));
  const operatorCatalog = catalogPlans.filter((p) => uniqueCatalogIds.has(p.id) && isSameDthOperatorGroup(p.operator, selectedOpId));
  const noCatalog = !isCatalogLoading && !catalogError && operatorCatalog.length === 0;
  const restoredPlan = useRef('');
  useEffect(() => {
    if (!initialPlanId) { restoredPlan.current = ''; return; }
    if (isCatalogLoading || catalogError) return;
    const key = `${selectedOpId}:${initialPlanId}`;
    if (restoredPlan.current === key) return;
    const plan = operatorCatalog.find(item => item.id === initialPlanId);
    setPlanTab('change_plan'); setCustomAmount('');
    setCustomSelectedPlan(plan || null);
    if (plan) {
      restoredPlan.current = key;
      setSelectedPackType(plan.pack_type);
      if (plan.pack_type === 'HD') setHdDuration(plan.duration_months); else setSdDuration(plan.duration_months);
    } else {
      setValidationError(currentLang === 'ta' ? 'இந்த பேக் இப்போது கிடைக்கவில்லை. வேறு பேக்கைத் தேர்ந்தெடுக்கவும்.' : 'That pack is no longer available. Please choose another pack.');
    }
  }, [initialPlanId, selectedOpId, isCatalogLoading, catalogError, catalogPlans]);
  const effectivePackType = noCatalog ? 'CUSTOM' : selectedPackType;
  useEffect(() => {
    if (noCatalog) { setCustomSelectedPlan(null); setPlanTab('recommended'); setSelectedPackType('CUSTOM'); }
  }, [noCatalog]);
  // Recommended Plans for selected operator from catalog
  const recHDPlan = PlanCatalogService.getRecommendedPlan(catalogPlans, selectedOpId, 'HD', hdDuration) ||
    operatorCatalog.find((p) => p.pack_type === 'HD' && p.duration_months === hdDuration);

  const recSDPlan = PlanCatalogService.getRecommendedPlan(catalogPlans, selectedOpId, 'SD', sdDuration) ||
    operatorCatalog.find((p) => p.pack_type === 'SD' && p.duration_months === sdDuration);
  const hasDurationPlan = (type: 'HD' | 'SD', duration: 1 | 3 | 6 | 12) =>
    operatorCatalog.some((plan) => plan.pack_type === type && plan.duration_months === duration);
  const hasHDOptions = ([1, 3, 6, 12] as const).some((duration) => hasDurationPlan('HD', duration));
  const hasSDOptions = ([1, 3, 6, 12] as const).some((duration) => hasDurationPlan('SD', duration));
  const selectedDuration = effectivePackType === 'SD' ? sdDuration : hdDuration;
  const matchingPlans = operatorCatalog.filter(plan => plan.pack_type === effectivePackType && plan.duration_months === selectedDuration);
  function selectType(type: 'HD' | 'SD' | 'CUSTOM') {
    setPlanTab('recommended'); setCustomSelectedPlan(null); setSelectedPackType(type);
    if (type !== 'CUSTOM') {
      const current = type === 'HD' ? hdDuration : sdDuration;
      const duration = hasDurationPlan(type, current) ? current : ([1, 3, 6, 12] as const).find(value => hasDurationPlan(type, value));
      if (duration) { if (type === 'HD') setHdDuration(duration); else setSdDuration(duration); }
    }
  }
  useEffect(() => {
    if (isCatalogLoading || initialPlanId || requestCustomTopUp) return;
    if (selectedPackType === 'HD' && !hasHDOptions && hasSDOptions) { selectType('SD'); return; }
    if (selectedPackType === 'HD' || selectedPackType === 'SD') {
      const duration = selectedPackType === 'HD' ? hdDuration : sdDuration;
      if (!hasDurationPlan(selectedPackType, duration)) selectType(selectedPackType);
    }
  }, [catalogPlans, selectedOpId, isCatalogLoading]);

  // Active chosen plan calculation
  const matchesConnection = (connection: Pick<DthConnection, 'operator' | 'smartCardNumber'>) =>
    isSameDthOperatorGroup(connection.operator, selectedOpId) &&
    normalizeSubscriberId(connection.smartCardNumber) === normalizeSubscriberId(smartCardNumber);
  const quickMatch = quickRecharge && prefillConnection && matchesConnection(prefillConnection);
  const alreadySaved = quickMatch ||
    savedConnections.some(connection => connection.user_id === user?.uid && matchesConnection(connection));
  const canSaveConnection = !!user && !alreadySaved;
  const repeatMatches = previousRecharge && matchesConnection(previousRecharge);
  const hasGuidedOptions = Boolean(repeatMatches || quickMatch);
  const showOptions = hasGuidedOptions && !packBrowser;
  const browsingLongerHd = hasGuidedOptions && packBrowser === 'longer-hd';
  const { settings: rewardsSettings, ready: rewardsReady, failed: rewardsFailed } = useRewardsSettings();
  const suggestions = showOptions && !isCatalogLoading && !catalogError
    ? rechargeRecommendations(catalogPlans.filter(plan => isSameDthOperatorGroup(plan.operator, selectedOpId)),
      previousRecharge, rewardsReady ? rewardsSettings : null, prefillConnection?.packName)
    : null;
  const hasUnpricedOptions = suggestions?.options.some(option => option.payable === null);
  const longerHdDuration = ([6, 12, 3] as const).find(duration => hasDurationPlan('HD', duration));
  const offerLongerHd = longerHdDuration && suggestions?.options.length === 1 &&
    suggestions.options[0].plan.duration_months === 1;
  function openLongerHd() {
    if (!longerHdDuration) return;
    setSelectedPackType('HD');
    setHdDuration(longerHdDuration);
    setPlanTab('change_plan');
    setCustomSelectedPlan(null);
    setPackBrowser('longer-hd');
    rechargeHeading.current?.focus();
  }
  const loadingRecommendations = Boolean(((previousRecharge || quickRecharge) && !prefillReady) ||
    (showOptions && (isCatalogLoading || (hasUnpricedOptions && !rewardsReady && !rewardsFailed))));
  const selectedOption = suggestions?.options.find(({ plan }) =>
    plan.id === (repeatSelection || (repeatMatches ? suggestions.previousPlanId || suggestions.recommendedId : undefined)));
  const customMode = showOptions ? repeatSelection === 'custom' || noCatalog : effectivePackType === 'CUSTOM';
  const activePlan = showOptions ? (customMode ? null : selectedOption?.plan || null) : planTab === 'recommended' && !browsingLongerHd
    ? (effectivePackType === 'HD' ? (recHDPlan || null) : effectivePackType === 'SD' ? (recSDPlan || null) : null)
    : (customSelectedPlan && isSameDthOperatorGroup(customSelectedPlan.operator, selectedOpId)
      ? operatorCatalog.find(plan => plan.id === customSelectedPlan.id) || null
      : null);

  const instantDiscount = activePlan && rewardsReady && !customMode
    ? rechargeDiscountPaise(activePlan.duration_months, Math.round(activePlan.amount * 100), rewardsSettings) / 100 : 0;
  const payablePrice = customMode
    ? (validCustomAmount ?? NaN)
    : showOptions ? selectedOption?.payable ?? NaN : (activePlan?.amount ?? 0) - instantDiscount;
  const canProceed = customMode ? validCustomAmount !== null : activePlan !== null && Number.isFinite(payablePrice);
  const pinPackCheckout = showOptions && !customMode && canProceed && !!currentOp && currentOp.isEnabled !== false;
  const cardPrice = new Intl.NumberFormat(currentLang === 'ta' ? 'ta-IN' : 'en-IN', {
    style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2,
  });

  const selectionKey = JSON.stringify([selectedOpId, smartCardNumber, customMode, validCustomAmount, activePlan?.id, activePlan?.amount, saveConnection, user?.uid]);
  selectionRef.current = selectionKey;
  const handleIdCheck = async () => {
    if (!currentOp || idCheckRequest.current || reviewLocked.current) return;
    const cleanCard = normalizeSubscriberId(smartCardNumber);
    const error = subscriberError(selectedOpId, cleanCard, false, currentLang);
    if (error) {
      setValidationError(error);
      focusSubscriber();
      return;
    }

    const controller = new AbortController();
    idCheckRequest.current = controller;
    setValidationError(null);
    setIdCheck({ key: idCheckKey, pending: true });
    const timeout = setTimeout(() => controller.abort(), 35_000);
    const unavailable = say('Automatic check is unavailable. We’ll verify your ID before recharging.', 'தானாகச் சரிபார்க்க முடியவில்லை. ரீசார்ஜ் செய்வதற்கு முன் உங்கள் எண்ணைச் சரிபார்ப்போம்.');
    try {
      const { proof, details } = await checkRechargeSubscriber(currentOp.id, cleanCard, currentOp.name, currentLang, controller.signal);
      if (idCheckRequest.current !== controller) return;
      if (proof && !proof.startsWith('manual.')) {
        setIdCheck({ key: idCheckKey, pending: false, verified: true, details, message: say('Customer ID verified.', 'வாடிக்கையாளர் எண் சரிபார்க்கப்பட்டது.') });
      } else {
        setIdCheck({ key: idCheckKey, pending: false, message: proof ? unavailable : say('ID checks are unavailable in test mode.', 'சோதனை முறையில் எண்ணைச் சரிபார்க்க முடியாது.') });
      }
    } catch (error) {
      if (idCheckRequest.current !== controller) return;
      setIdCheck({ key: idCheckKey, pending: false, message: controller.signal.aborted || !(error instanceof Error)
        ? say('Could not check your ID. Please try again.', 'உங்கள் எண்ணைச் சரிபார்க்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்.')
        : error.message });
    } finally {
      clearTimeout(timeout);
      if (idCheckRequest.current === controller) idCheckRequest.current = null;
    }
  };

  const handlePayClick = async () => {
    if (loadingRecommendations || reviewLocked.current || idCheckRequest.current) return;
    if (customMode && amountError) {
      setAmountTouched(true);
      document.getElementById('custom-amount-input')?.focus();
      return;
    }
    if (!currentOp || (!customMode && !Number.isFinite(payablePrice))) return;
    const cleanCard = normalizeSubscriberId(smartCardNumber);
    const idError = subscriberError(selectedOpId, cleanCard, false, currentLang);
    if (idError) {
      setValidationError(idError);
      focusSubscriber();
      return;
    }
    if (!customMode && !activePlan) {
      setValidationError(
        translations[currentLang].uiNoCatalogPackIsAvailableForThisOperatorChooseACustomTopUpInstead
      );
      return;
    }

    const provider = currentOp;
    if (provider.isEnabled === false) {
      setValidationError(
        provider.maintenanceMessage ||
        `${provider.name} is temporarily offline for maintenance. Expected restoration shortly.`
      );
      return;
    }

    reviewLocked.current = true;
    setReviewPending(true); setReviewError(null);
    const stillCurrent = () => selectionRef.current === selectionKey;
    try {
    if (customMode) {
      const amountNum = validCustomAmount!;
      await onInitiatePayment(
        {
          name: `${provider.name} ${t.customPack} ${formatPrice(amountNum, currentLang)}`,
          price: amountNum,
          validityDays: 30,
        },
        null,
        provider,
        cleanCard,
        !alreadySaved && saveConnection, stillCurrent
      );
    } else if (activePlan) {
      await onInitiatePayment(
        {
          id: activePlan.id,
          name: `${provider.name} ${activePlan.plan_name} (${formatDuration(activePlan.duration_months, currentLang)})`,
          price: activePlan.amount,
          validityDays: activePlan.duration_months * 30,
          pack_type: activePlan.pack_type,
          duration_months: activePlan.duration_months,
          operatorId: activePlan.operator,
          category: 'tamil_base',
          tamilName: activePlan.plan_name,
          channelsCount: activePlan.channel_count ?? 0,
          hdChannelsCount: activePlan.hd_channel_count ?? 0,
          description: `${activePlan.pack_type} pack for ${formatDuration(activePlan.duration_months, currentLang)}`,
          tamilChannelsHighlight: activePlan.channel_list.slice(0, 5),
        } as any,
        null,
        provider,
        cleanCard,
        !alreadySaved && saveConnection, stillCurrent
      );
    }
    } catch (error) {
      if (stillCurrent()) setReviewError({ key: selectionKey, message: error instanceof Error ? error.message : say('Account verification unavailable. Please try again.', 'எண்ணைச் சரிபார்க்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்.') });
    } finally { reviewLocked.current = false; setReviewPending(false); }
  };

  return (
    <div className="recharge-page">
      <PaymentEnvironmentBanner currentLang={currentLang} />
      {/* Hero Welcome & Quick Stats */}
      <div
        className={`page-heading recharge-heading`}
      >
        <div className="recharge-heading-copy relative z-10 max-w-3xl space-y-3.5">
          <div className="recharge-title-row">
          <h1 className={`text-2xl font-bold tracking-tight leading-tight ${currentTheme.fontHeadingClass} ${currentTheme.heroTitleColor}`}>
            {repeatMatches ? say('Recharge again', 'மீண்டும் ரீசார்ஜ் செய்யவும்')
              : quickMatch ? say('Recharge your connection', 'உங்கள் இணைப்பை ரீசார்ஜ் செய்யவும்') : t.heroHeading}
          </h1>

          </div>

          {prefilledConnection && <div className="recharge-repeat-summary">
            <strong>{currentOp?.name || getOperatorTheme(selectedOpId).name}</strong>
            <span>{say('Customer ID', 'வாடிக்கையாளர் எண்')} <bdi className="customer-subscriber-id">{smartCardNumber}</bdi></span>
            {repeatMatches && previousRecharge && <span>{say('Last recharge', 'கடைசி ரீசார்ஜ்')} {formatPrice(previousRecharge.amount, currentLang)}</span>}
          </div>}
        </div>

        {/* Dynamic Illustrator Graphic per Operator */}
        <div className="recharge-product" data-operator={selectedOpId}>
          <HeroIllustrativeGraphic key={selectedOpId} theme={getOperatorTheme(selectedOpId)} currentLang={currentLang} />
        </div>
      </div>

      {/* Main Recharge Form Box */}
      <div className={`recharge-workbench`}>

        <ConnectionFields className="recharge-connection-fields" id={prefilledConnection ? 'recharge-connection-details' : undefined}>
        {prefilledConnection && <summary>{say('Change connection details', 'இணைப்பு விவரங்களை மாற்றவும்')}</summary>}
        {/* Step 1: Select Operator */}
        <section className="recharge-operator">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <h2 className={`text-base font-bold flex items-center gap-2 ${currentTheme.headingText}`}>
              <span
                className="recharge-step-number"
              >
                1
              </span>
              <span>{t.selectOperator.replace(/^\d+\.\s*/, '')}</span>
            </h2>
          </div>

          <p className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">{currentOp ? formatMessage(t.uiOperatorChanged, { operator: currentOp.name }) : ''}</p>

          <div className="operator-options">
            {visibleOperators.map((op) => {
              const isSelected = op.id === selectedOpId;
              const opTheme = getOperatorTheme(op.id);

              return (
                <button
                  key={op.id}
                  id={`operator-${op.id}-btn`}
                  type="button"
                  aria-pressed={isSelected}
                  data-operator={op.id}
                  onClick={() => {
                    changeOperator(op.id);
                    setValidationError(null);
                  }}
                  className={`p-3.5 sm:p-4 rounded-2xl border text-center transition-colors relative overflow-hidden group flex flex-col items-center justify-center gap-2 ${
                    isSelected
                      ? `${opTheme.cardActiveBg} ${opTheme.cardActiveBorder} ${opTheme.cardActiveRing} shadow-lg ring-2`
                      : `${currentTheme.cardInactiveBg} ${currentTheme.cardInactiveBorder} ${currentTheme.cardInactiveHoverBorder}`
                  }`}
                >
                  {isSelected && (
                    <div className="absolute top-2 right-2 sm:top-2.5 sm:right-2.5">
                      <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" style={{ color: opTheme.primaryColor }} />
                    </div>
                  )}

                  {op.isEnabled === false && (
                    <div className="absolute top-2 left-2 z-10">
                      <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-error text-accent-ink shadow-xs flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" /> Offline
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-center w-full">
                    <OperatorCardLogo operatorId={op.id} />
                  </div>

                  <div className="w-full text-center">
                    <p className={`font-bold text-sm sm:text-base leading-snug text-center transition-colors ${isSelected ? opTheme.cardActiveText : currentTheme.cardInactiveText}`}>
                      {op.name}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Operator Offline Maintenance Notice Banner */}
        {currentOp && currentOp.isEnabled === false && (
          <div className="p-4 rounded-2xl border bg-error-soft border-rule text-error  flex items-start gap-3.5   duration-200">
            <AlertCircle className="w-5 h-5 text-error shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-sm">{currentOp.name} is Temporarily Unavailable</span>
                <span className="text-xs font-bold   px-2 py-0.5 rounded bg-error-soft text-error  border border-rule">
                  Maintenance
                </span>
              </div>
              <p className="text-xs leading-relaxed text-error ">
                {currentOp.maintenanceMessage || t.operatorDisabledAlert}
              </p>
            </div>
          </div>
        )}

        {/* Step 2: Enter Smart Card / Customer ID */}
        {currentOp && (
          <div className={`recharge-subscriber`}>

            <div className="flex flex-col items-start gap-2">
              <h2 className={`text-base font-bold flex items-center gap-2 ${currentTheme.headingText}`}>
                <span
                className="recharge-step-number"
                >
                  2
                </span>
                <span>
                  {subscriberLabel(selectedOpId, false, currentLang)}
                  {(() => {
                    const lengths = subscriberRule(selectedOpId, false).lengths;
                    const digitLabel = lengths.length === 1
                      ? `${lengths[0]} ${currentLang === 'ta' ? 'இலக்கங்கள்' : 'digits'}`
                      : `${lengths.join(' / ')} ${currentLang === 'ta' ? 'இலக்கங்கள்' : 'digits'}`;
                    return ` (${digitLabel})`;
                  })()}
                </span>
              </h2>
            </div>

            <div className="space-y-2">
              <div className="recharge-id-row">
                <input
                  id="smart-card-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={smartCardNumber}
                  onChange={(e) => {
                    setSmartCardNumber(e.target.value.replace(/[^0-9]/g, ''));
                    setValidationError(null);
                  }}
                  placeholder={subscriberPlaceholder(selectedOpId, false, currentLang)}
                  aria-invalid={!!validationError}
                  aria-describedby={validationError ? 'subscriber-error' : idCheck?.message ? 'subscriber-check-result' : undefined}
                  aria-label={`${currentOp.name} ${subscriberLabel(selectedOpId, false, currentLang)}`}
                  className={`w-full ${currentTheme.inputBg} ${currentTheme.inputBorder} ${currentTheme.inputFocusBorder} ${currentTheme.inputText} ${currentTheme.inputPlaceholder} ${currentTheme.inputStyleClass} font-mono text-base focus:outline-none transition-colors`}
                />
                <button type="button" className="recharge-id-check" onClick={handleIdCheck}
                  disabled={idCheck?.pending || reviewPending} aria-busy={idCheck?.pending}
                  aria-label={say('Check customer ID', 'வாடிக்கையாளர் எண்ணைச் சரிபார்க்கவும்')}>
                  {idCheck?.pending ? say('Checking…', 'சரிபார்க்கிறது…') : say('Check', 'சரிபார்')}
                </button>
              </div>

              {idCheck?.message && (
                <div id="subscriber-check-result" role="status">
                  <p className={`text-sm ${idCheck.verified ? 'text-success' : ''}`}>{idCheck.message}</p>
                  {idCheck.verified && <RechargeCheckDetails currentLang={currentLang} details={idCheck.details} signedIn={!!user} onOpenAuth={onOpenAuth} />}
                </div>
              )}
              {validationError && (
                <div className="p-3 rounded-xl bg-error-soft border border-rule text-error  text-xs flex items-center gap-2  ">
                  <AlertCircle className="w-4 h-4 shrink-0 text-error" />
                  <span id="subscriber-error" role="alert" className="font-medium">{subscriberError(selectedOpId, smartCardNumber, false, currentLang) || localizeCustomerError(validationError, currentLang)}</span>
                </div>
              )}
            </div>
            <RechargeHelp currentLang={currentLang} operator={selectedOpId} fieldLabel={subscriberLabel(selectedOpId, false, currentLang)} />
          </div>
        )}
        </ConnectionFields>

        <section className="recharge-plans recharge-simple-box" aria-labelledby="choose-recharge-title">
          <h2 id="choose-recharge-title" ref={rechargeHeading} tabIndex={-1} className="text-base font-bold flex items-center gap-2">
            {!prefilledConnection && <span className="recharge-step-number">3</span>}
            <span>{browsingLongerHd ? say('Longer-validity HD packs', 'நீண்ட கால HD பேக்குகள்') : say('Choose your recharge', 'ரீசார்ஜைத் தேர்ந்தெடுக்கவும்')}</span>
          </h2>
          {loadingRecommendations ? <div className="recharge-options-placeholder" aria-busy="true">
            <p role="status">{say('Loading recharge options…', 'ரீசார்ஜ் விருப்பங்கள் ஏற்றப்படுகின்றன…')}</p>
          </div> : <>
          {showOptions ? <div className="recharge-repeat-options">
            {previousCustom && validPreviousAmount === null && <p className="text-sm text-muted">{previousRecharge.amount < TOP_UP_LIMITS.min
              ? say(
                `Your previous amount is below the current ${cardPrice.format(TOP_UP_LIMITS.min)} minimum. Choose a pack or enter a new amount.`,
                `உங்கள் முந்தைய தொகை தற்போதைய குறைந்தபட்சமான ${cardPrice.format(TOP_UP_LIMITS.min)}-ஐ விடக் குறைவு. ஒரு பேக்கைத் தேர்ந்தெடுக்கவும் அல்லது புதிய தொகையை உள்ளிடவும்.`,
              )
              : validateTopUpAmount(previousRecharge.amount, currentLang)}</p>}
            {suggestions?.unavailable && <p role="status">{suggestions.options.length
              ? say('Your previous pack is no longer available. Here are similar packs you can choose from.', 'உங்கள் முந்தைய பேக் இப்போது கிடைக்கவில்லை. இதே போன்ற பேக்குகளைத் தேர்வு செய்யலாம்.')
              : say('Your previous pack is no longer available.', 'உங்கள் முந்தைய பேக் இப்போது கிடைக்கவில்லை.')}</p>}
            {!!suggestions?.options.length && <fieldset>
              <legend className="sr-only">{say('Choose your recharge', 'ரீசார்ஜைத் தேர்வு செய்யவும்')}</legend>
              {suggestions.options.map(({ plan, payable, savings, bestValue }) => <label className="recharge-repeat-option" key={plan.id}
                data-recommended={!hasUnpricedOptions && suggestions.recommendedId === plan.id ? 'true' : undefined}>
                {((!hasUnpricedOptions && suggestions.recommendedId === plan.id) || bestValue) && <span className="recharge-repeat-badges">
                  {!hasUnpricedOptions && suggestions.recommendedId === plan.id && <span className="recharge-recommended-pill">{t.recommendedBadge}</span>}
                  {bestValue && <span className="recharge-recommended-pill">{say('Best value', 'சிறந்த மதிப்பு')}</span>}
                </span>}
                <input type="radio" name="repeat-recharge-plan" checked={!customMode && activePlan?.id === plan.id} onChange={() => setRepeatSelection(plan.id)} />
                <span className="recharge-repeat-duration">
                  <strong>{formatDuration(plan.duration_months, currentLang)}</strong>
                  <small>{currentLang === 'ta' ? plan.tamilName || plan.plan_name : plan.plan_name}</small>
                </span>
                <span className="recharge-repeat-price">
                  {payable === null ? <small>{rewardsFailed ? say('Price unavailable', 'விலை கிடைக்கவில்லை') : say('Checking price…', 'விலை சரிபார்க்கப்படுகிறது…')}</small>
                    : <strong>{cardPrice.format(payable)}</strong>}
                  {payable !== null && plan.duration_months > 1 && payable > 0 &&
                    <small>{cardPrice.format(monthlyEquivalent(payable, plan.duration_months))} {t.perMonth}</small>}
                  {savings > 0 && <small className="recharge-repeat-savings">{say('Save', 'சேமிப்பு')} {cardPrice.format(savings)}</small>}
                </span>
              </label>)}
            </fieldset>}
            {suggestions?.monthlyBaseline != null && suggestions.options.some(option => option.savings > 0) &&
              <p className="text-sm text-muted">{say(
                `Savings are compared with renewing the same ${cardPrice.format(suggestions.monthlyBaseline)} monthly pack.`,
                `அதே பேக்கை மாதந்தோறும் ${cardPrice.format(suggestions.monthlyBaseline)} செலுத்திப் புதுப்பிப்பதுடன் சேமிப்பு ஒப்பிடப்படுகிறது.`,
              )}</p>}
            {offerLongerHd && <button type="button" className="recharge-hd-discovery" onClick={openLongerHd}>
              <SquaresFour size={21} aria-hidden="true" />
              <span><strong>{say('Looking for more value?', 'கூடுதல் மதிப்பு வேண்டுமா?')}</strong>
                <small>{say('Explore HD packs with longer validity.', 'நீண்ட கால HD பேக்குகளைப் பார்க்கவும்.')}</small></span>
            </button>}
            <div className="recharge-repeat-actions recharge-option-actions">
              <button type="button" aria-expanded={customMode} aria-controls={customMode ? 'custom-recharge-card' : undefined} onClick={() => setRepeatSelection('custom')}><CreditCard size={17} aria-hidden="true" />{say('Enter custom amount', 'விருப்பத் தொகையை உள்ளிடவும்')}</button>
              {!noCatalog && <button type="button" onClick={() => { setPackBrowser('all'); rechargeHeading.current?.focus(); }}><SquaresFour size={17} aria-hidden="true" />{say('Browse all packs', 'அனைத்து பேக்குகளையும் பார்க்கவும்')}</button>}
            </div>
          </div> : !browsingLongerHd && <div className="recharge-simple-types" role="group" aria-label={currentLang === 'ta' ? 'பேக் வகை' : 'Pack type'}>
            {(['HD', 'SD', 'CUSTOM'] as const).map(type => <button key={type} type="button" data-pack-type={type} aria-pressed={effectivePackType === type}
              disabled={type !== 'CUSTOM' && (isCatalogLoading || (type === 'HD' ? !hasHDOptions : !hasSDOptions))}
              onClick={() => selectType(type)}>
              {type === 'CUSTOM' ? (currentLang === 'ta' ? 'தொகையை உள்ளிடவும்' : 'Enter amount') : type}
            </button>)}
          </div>}
          {hasGuidedOptions && packBrowser && <div className="recharge-repeat-actions">
            <button type="button" onClick={() => { setPackBrowser(null); rechargeHeading.current?.focus(); }}>{say('Back to recommended packs', 'பரிந்துரைத்த பேக்குகளுக்குத் திரும்பவும்')}</button>
            {browsingLongerHd && <button type="button" onClick={() => { selectType('HD'); setPackBrowser('all'); rechargeHeading.current?.focus(); }}>{say('Browse all packs', 'அனைத்து பேக்குகளையும் பார்க்கவும்')}</button>}
          </div>}
          {catalogError && <div role="alert" className="text-sm text-error">{localizeCustomerError(catalogError, currentLang)} <button type="button" className="underline" onClick={fetchCatalog}>{t.retryFetch}</button></div>}
          {isCatalogLoading && !customMode && <p role="status" className="text-sm text-muted">{currentLang === 'ta' ? 'பேக்குகள் ஏற்றப்படுகின்றன…' : 'Loading packs…'}</p>}
          <div className="recharge-simple-fields">
          {customMode ? <div id="custom-recharge-card" className="recharge-simple-field">
            <label htmlFor="custom-amount-input">{t.enterAmount}</label>
            <input id="custom-amount-input" type="text" inputMode="numeric" pattern="[0-9]*" placeholder="₹"
              value={customAmount} aria-invalid={showAmountError || undefined}
              aria-describedby={showAmountError ? 'custom-amount-help custom-amount-error' : 'custom-amount-help'}
              onChange={event => { setCustomAmount(event.target.value); setAmountTouched(true); }}
              onBlur={() => setAmountTouched(true)}
              onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); handlePayClick(); } }} />
            <small id="custom-amount-help">{formatMessage(t.uiAmountHelp, { min: TOP_UP_LIMITS.min, max: TOP_UP_LIMITS.max.toLocaleString('en-IN'), decimals: TOP_UP_LIMITS.decimalPlaces })}</small>
            {showAmountError && <p id="custom-amount-error" role="alert" className="text-error text-sm">{amountError}</p>}
          </div> : !showOptions && effectivePackType !== 'CUSTOM' && !isCatalogLoading && <>
            <div className="recharge-simple-field">
              <span id="recharge-validity-label" className="recharge-validity-label">{currentLang === 'ta' ? '\u0b9a\u0bc6\u0bb2\u0bcd\u0bb2\u0bc1\u0baa\u0b9f\u0bbf\u0b95\u0bcd \u0b95\u0bbe\u0bb2\u0bae\u0bcd' : 'Validity'}</span>
              <div id="recharge-validity" className="recharge-validity-options" role="group" aria-labelledby="recharge-validity-label">
                {([1, 3, 6, 12] as const).filter(duration =>
                  (!browsingLongerHd || duration > 1) && hasDurationPlan(effectivePackType, duration)).map(duration => (
                  <button key={duration} type="button" data-duration={duration}
                    aria-label={formatDuration(duration, currentLang)}
                    aria-pressed={selectedDuration === duration}
                    onClick={() => {
                      setPlanTab(browsingLongerHd ? 'change_plan' : 'recommended'); setCustomSelectedPlan(null);
                      if (effectivePackType === 'HD') setHdDuration(duration); else setSdDuration(duration);
                    }}>
                    <strong>{duration}</strong><span>{duration === 1 ? t.month : t.months}</span>
                  </button>
                ))}
              </div>
            </div>
            {matchingPlans.length > 0 && <div className="recharge-simple-field">
              <div className="recharge-pack-label-row"><label htmlFor="recharge-pack">{currentLang === 'ta' ? 'பேக்' : 'Pack'}</label>{activePlan?.is_recommended && <span className="recharge-recommended-pill">{t.recommendedBadge}</span>}</div>
              <Select disabled={matchingPlans.length === 1 && !!activePlan} value={activePlan?.id || ''} onValueChange={value => {
                setCustomSelectedPlan(matchingPlans.find(plan => plan.id === value) || null); setPlanTab('change_plan');
              }}>
                <SelectTrigger id="recharge-pack" className="recharge-pack-trigger">
                  <SelectValue placeholder={t.uiNoPackSelected}>{activePlan ? `${activePlan.plan_name} \u00b7 ${formatPrice(activePlan.amount, currentLang)}` : undefined}</SelectValue>
                </SelectTrigger>
                <SelectContent className="recharge-pack-menu" position="popper" align="start" sideOffset={4} collisionPadding={12}>
                  {matchingPlans.map(plan => <SelectItem key={plan.id} value={plan.id} className="recharge-pack-option">
                    <span>{plan.plan_name}{' \u00b7 '}{formatPrice(plan.amount, currentLang)}{plan.is_recommended ? ` \u00b7 ${t.recommendedBadge}` : ''}</span>
                  </SelectItem>)}
                </SelectContent>
              </Select>
            </div>}
          </>}
          </div>

        {/* Primary Checkout CTA */}
        <div className="recharge-checkout recharge-simple-total">
          {(canSaveConnection || (canProceed && instantDiscount > 0)) && <div>
            {canProceed && instantDiscount > 0 && <dl className="recharge-checkout-breakdown">
              <div><dt>{currentLang === 'ta' ? 'பேக் விலை' : 'Pack price'}</dt><dd>{formatPrice(activePlan!.amount, currentLang)}</dd></div>
              <div className="recharge-checkout-discount"><dt>{currentLang === 'ta' ? 'DTH Tamizhan தள்ளுபடி' : 'DTH Tamizhan Discount'}</dt><dd>−{formatPrice(instantDiscount, currentLang)}</dd></div>
            </dl>}
        {/* Save Connection Checkbox for Logged In User */}
        {canSaveConnection && (
          <div className="checkout-save-connection">
            <label className={`flex items-center gap-2.5 text-xs cursor-pointer ${currentTheme.subText}`}>
              <input
                type="checkbox"
                checked={saveConnection}
                onChange={(e) => setSaveConnection(e.target.checked)}
                className="rounded border-rule-strong focus:ring-2"
                style={{ accentColor: currentTheme.primaryColor }}
              />
              <span className="font-medium">
                {currentLang === 'ta' ? t.saveBoxPrompt : 'Save this connection for faster recharges'}
              </span>
            </label>
          </div>
        )}

          </div>}

          <div className={`recharge-payment-actions${pinPackCheckout ? ' is-pinned' : ''}`}>
          {reviewError?.key === selectionKey && <p role="alert" className="recharge-review-feedback text-sm text-error">{reviewError.message}</p>}
          {reviewPending && <p role="status" className="recharge-review-feedback text-sm">{say('Checking customer ID…', 'வாடிக்கையாளர் எண் சரிபார்க்கப்படுகிறது…')}</p>}
          <div className="recharge-simple-amount-row">
            <span className="text-sm text-muted">{t.totalPayable}</span>
            <span id="total-payable" aria-live="polite" className="text-3xl font-bold tabular-nums tracking-tight" style={{ color: currentTheme.primaryColor }}>
              <span key={`${payablePrice}-${canProceed}`}>{canProceed && Number.isFinite(payablePrice) && payablePrice > 0 ? formatPrice(payablePrice, currentLang) : '-'}</span>
            </span>
          </div>
          <button
            id="proceed-to-pay-btn"
            type="button"
            onClick={handlePayClick}
            aria-busy={reviewPending}
            disabled={!currentOp || currentOp.isEnabled === false || !canProceed || reviewPending || !!idCheck?.pending}
            className={`w-full sm:w-auto px-10 py-3.5 font-bold text-sm transition-colors flex items-center justify-center gap-2 ${
              currentOp?.isEnabled === false
                ? 'bg-error-soft text-error  border border-rule cursor-not-allowed'
                : !currentOp || !canProceed || reviewPending
                  ? 'bg-ink text-muted border border-rule-strong cursor-not-allowed'
                : ` active:scale-[0.99] ${currentTheme.ctaButtonClass}`
            }`}
          >
            {currentOp?.isEnabled === false ? (
              <>
                <AlertCircle className="w-4 h-4 text-error shrink-0" />
                <span>{currentOp.name} is Offline for Maintenance</span>
              </>
            ) : (
              <>
                <CreditCard className="w-4 h-4" />
                <span className={pinPackCheckout ? 'recharge-payment-full-label' : undefined}>{showOptions && activePlan && Number.isFinite(payablePrice)
                  ? `${say('Continue with', 'தொடரவும்')} ${formatDuration(activePlan.duration_months, currentLang)} — ${formatPrice(payablePrice, currentLang)}`
                  : showOptions && !customMode && !activePlan
                    ? say('Select a pack to continue', 'தொடர ஒரு பேக்கைத் தேர்ந்தெடுக்கவும்')
                    : say('Review recharge', 'ரீசார்ஜைச் சரிபார்க்கவும்')}</span>
                {pinPackCheckout && <span className="recharge-payment-compact-label">{say('Continue', 'தொடரவும்')}</span>}

              </>
            )}
          </button>
          </div>
        </div>
        </>}
        </section>
      </div>
      <RechargeDiscountOffers lang={currentLang} />
    </div>
  );
};
