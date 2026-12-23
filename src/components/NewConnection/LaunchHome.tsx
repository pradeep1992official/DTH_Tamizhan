import './new-connection.css';
import React, { useEffect, useState } from 'react';
import { clientRechargeEnabled } from '../../lib/rechargeFeature';
import { auth } from '../../lib/firebase';
import { paymentAuthHeaders } from '../../lib/paymentAuth';
import { ticketApi } from '../../lib/ticketApi';
import { loadPublicCatalog } from '../../lib/newConnectionPublicCatalog';
import { subscribeCatalogRefresh } from '../../lib/catalogRefresh';
import type { CatalogData } from '../../lib/newConnectionCatalog';
import type { RechargeOrder } from '../../types';
import { LaunchHomeContent, type HomeProps, type HomeStatus } from './LaunchHomeContent';
export { LaunchHomeContent, homeConnection, type HomeStatus } from './LaunchHomeContent';

export function LaunchHome({ currentLang, user, isSignedIn = !!user, recharge = clientRechargeEnabled(), connections, onOpenAuth, onRechargeConnection }: HomeProps) {
  const [catalog, setCatalog] = useState<CatalogData | null>(null);
  const [updates, setUpdates] = useState<{ uid: string; booking?: HomeStatus; service?: HomeStatus } | null>(null);
  const [lastRecharge, setLastRecharge] = useState<RechargeOrder | null>(null);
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
        const response = await fetch('/api/my/history?limit=100', {
          headers: await paymentAuthHeaders(), signal: controller.signal, cache: 'no-store',
        });
        if (!response.ok) return;
        const data: { orders: RechargeOrder[] } = await response.json();
        if (controller.signal.aborted || auth?.currentUser?.uid !== user.uid) return;
        const completed = data.orders.find(order =>
          order.user_id === user.uid && order.rechargeStatus === 'completed' && !order.testMode);
        setLastRecharge(completed ?? null);
      } catch { /* The homepage is usable while history is unavailable. */ }
    })();
    return () => controller.abort();
  }, [user?.uid, recharge, isSignedIn]);
  return <LaunchHomeContent currentLang={currentLang} catalog={catalog} user={user} isSignedIn={isSignedIn} recharge={recharge} connections={connections} onOpenAuth={onOpenAuth} onRechargeConnection={onRechargeConnection} openBooking={ownedUpdates?.booking} openService={ownedUpdates?.service} lastCompletedRecharge={lastRecharge?.user_id === user?.uid ? lastRecharge : null} />;
}
