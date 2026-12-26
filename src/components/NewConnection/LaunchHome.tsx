import './new-connection.css';
import React, { useEffect, useState } from 'react';
import { clientRechargeEnabled } from '../../lib/rechargeFeature';
import { auth } from '../../lib/firebase';
import { paymentAuthHeaders } from '../../lib/paymentAuth';
import { useRewardsSettings } from '../../lib/useRewards';
import { referralCodePattern } from '../../lib/rewards';
import { ticketApi } from '../../lib/ticketApi';
import { loadPublicCatalog } from '../../lib/newConnectionPublicCatalog';
import { subscribeCatalogRefresh } from '../../lib/catalogRefresh';
import type { CatalogData } from '../../lib/newConnectionCatalog';
import type { customerHistory } from '../../../server/models/customerHistory';
import { combineCustomerHistoryTransactions } from '../../lib/customerHistoryTransactions';
import { LaunchHomeContent, type HomeProps, type HomeRecharge, type HomeStatus } from './LaunchHomeContent';
export { LaunchHomeContent, homeConnection, type HomeStatus } from './LaunchHomeContent';

export function LaunchHome({ currentLang, user, isSignedIn = !!user, recharge = clientRechargeEnabled(), connections, onOpenAuth, onRechargeConnection }: HomeProps) {
  const [catalog, setCatalog] = useState<CatalogData | null>(null);
  const [updates, setUpdates] = useState<{ uid: string; booking?: HomeStatus; service?: HomeStatus } | null>(null);
  const [lastRecharge, setLastRecharge] = useState<HomeRecharge | null>(null);
  useEffect(() => subscribeCatalogRefresh('new_connection_catalog_updated',
    force => loadPublicCatalog(force), setCatalog), [recharge]);
  useEffect(() => {
    let active = true; setUpdates(null);
    if (user) void (async () => {
      const uid = user.uid;
      const findOpenUpdate = async (kind: 'booking' | 'service'): Promise<HomeStatus | undefined> => {
        let cursor = ''; const seen = new Set<string>();
        while (active && auth?.currentUser?.uid === uid && !seen.has(cursor)) {
          seen.add(cursor);
          let data;
          if (kind === 'booking') {
            const response = await fetch('/api/new-connection/orders' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''), { headers: await paymentAuthHeaders(), cache: 'no-store' });
            if (!response.ok) return;
            data = await response.json();
          } else data = await ticketApi('?limit=25' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
          const rows = kind === 'booking' ? data.orders : data.tickets;
          const row = Array.isArray(rows) ? rows.find((item: { uid: string; id: string; status: string; cancelledAt?: string }) => item.uid === uid && (kind === 'booking' ? ['received', 'contacted', 'booked', 'scheduled'].includes(item.status) : !item.cancelledAt && !['resolved', 'closed', 'auto_refunded', 'expired'].includes(item.status))) : undefined;
          if (row && typeof row.id === 'string' && typeof row.status === 'string') return { id: row.id, status: row.status };
          if (typeof data.nextCursor !== 'string' || !data.nextCursor) return;
          cursor = data.nextCursor;
        }
      };
      const results = await Promise.allSettled([findOpenUpdate('booking'), findOpenUpdate('service')]);
      if (!active || auth?.currentUser?.uid !== uid) return;
      const booking = results[0].status === 'fulfilled' ? results[0].value : undefined;
      const service = results[1].status === 'fulfilled' ? results[1].value : undefined;
      setUpdates({ uid, booking, service });
      if (service) {
        try {
          const data = await ticketApi(`/${encodeURIComponent(service.id)}/messages`);
          if (active && auth?.currentUser?.uid === uid && data.messages?.at(-1)?.author === 'admin') {
            setUpdates({ uid, booking, service: { ...service, hasSupportReply: true } });
          }
        } catch { /* An unavailable conversation should not appear as a reply. */ }
      }
    })();
    return () => { active = false; };
  }, [user?.uid]);
  const ownedUpdates = updates?.uid === user?.uid ? updates : null;
  useEffect(() => {
    setLastRecharge(null);
    if (!user || !recharge || !isSignedIn) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const headers = await paymentAuthHeaders();
        let cursor = '';
        do {
          const response = await fetch(cursor ? `/api/my/history?cursor=${encodeURIComponent(cursor)}` : '/api/my/history', {
            headers, signal: controller.signal, cache: 'no-store',
          });
          if (!response.ok) return;
          const data: ReturnType<typeof customerHistory> & { nextCursor?: string | null } = await response.json();
          if (controller.signal.aborted || auth?.currentUser?.uid !== user.uid) return;
          const completed = combineCustomerHistoryTransactions(data.orders, data.payments).find(transaction =>
            transaction.rechargeStatus === 'completed' && transaction.paymentStatus === 'paid' && !transaction.testMode &&
            transaction.smartCardNumber && Number.isFinite(Date.parse(transaction.createdAt)));
          const order = data.orders.find(item => item === completed?.order && item.user_id === user.uid);
          if (completed && order) {
            setLastRecharge({ ...order, amount: completed.amount, transactionDate: completed.createdAt });
            return;
          }
          cursor = data.nextCursor === cursor ? '' : data.nextCursor || '';
        } while (cursor);
      } catch { /* The homepage is usable while history is unavailable. */ }
    })();
    return () => controller.abort();
  }, [user?.uid, recharge, isSignedIn]);
  const { settings: rewardSettings, ready: rewardsReady, failed: rewardsFailed } = useRewardsSettings();
  const referralUid = isSignedIn ? user?.uid : undefined;
  const [referralResult, setReferralResult] = useState<{ uid: string; code?: string } | null>(null);
  const [referralAttempt, setReferralAttempt] = useState(0);
  const personalReferralEnabled = rewardsReady && rewardSettings.enabled;
  useEffect(() => {
    setReferralResult(null);
    if (!referralUid || !personalReferralEnabled) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const headers = await paymentAuthHeaders();
        if (controller.signal.aborted || auth?.currentUser?.uid !== referralUid) return;
        const response = await fetch('/api/referrals', { headers, cache: 'no-store', signal: controller.signal });
        const result = await response.json();
        if (!response.ok || !result.success || typeof result.code !== 'string' || !referralCodePattern.test(result.code)) throw new Error('Referral unavailable');
        if (!controller.signal.aborted && auth?.currentUser?.uid === referralUid) setReferralResult({ uid: referralUid, code: result.code });
      } catch {
        if (!controller.signal.aborted && auth?.currentUser?.uid === referralUid) setReferralResult({ uid: referralUid });
      }
    })();
    return () => controller.abort();
  }, [referralUid, personalReferralEnabled, referralAttempt]);
  const ownReferral = referralResult?.uid === referralUid ? referralResult : null;
  const referral = {
    rewardsEnabled: personalReferralEnabled,
    code: ownReferral?.code,
    pending: !!referralUid && ((!rewardsReady && !rewardsFailed) || (personalReferralEnabled && !ownReferral)),
    unavailable: !!referralUid && (rewardsFailed || (personalReferralEnabled && !!ownReferral && !ownReferral.code)),
    retry: personalReferralEnabled ? () => { setReferralResult(null); setReferralAttempt(value => value + 1); } : undefined,
  };

  return <LaunchHomeContent currentLang={currentLang} catalog={catalog} user={user} isSignedIn={isSignedIn} recharge={recharge} connections={connections} onOpenAuth={onOpenAuth} onRechargeConnection={onRechargeConnection} openBooking={ownedUpdates?.booking} openService={ownedUpdates?.service} lastCompletedRecharge={lastRecharge?.user_id === user?.uid ? lastRecharge : null} referral={referral} />;
}
