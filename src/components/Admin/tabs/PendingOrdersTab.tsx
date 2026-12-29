import { AdminRefreshButton } from '../AdminRefreshButton';
import { WhatsAppShare } from '../WhatsAppShare';
import { rechargeWhatsAppLink } from '../../../lib/whatsappNotifications';
import React, { useState } from 'react';
import { pendingPaidRecharges } from '../../../lib/pendingRechargeOrders';
import { Clock, CheckCircle2 } from '../../../lib/icons';
import { RechargeOrder, Language } from '../../../types';
import { OperatorTheme } from '../../../lib/theme';
import { translations } from '../../../lib/translations';
import { useAccessibleModal } from '../../../lib/useAccessibleModal';

interface PendingOrdersTabProps {
  orders: RechargeOrder[];
  ordersLoading: boolean;
  ordersError: string | null;
  onRefresh: () => void;
  getAuthHeaders: () => Promise<Record<string, string>>;
  currentTheme: OperatorTheme;
  currentLang: Language;
  showToast: (msg: string) => void;
}

export const PendingOrdersTab: React.FC<PendingOrdersTabProps> = ({
  orders,
  ordersLoading,
  ordersError,
  onRefresh,
  getAuthHeaders,
  currentTheme,
  currentLang,
  showToast,
}) => {
  const t = translations[currentLang];
  const isLight = currentTheme.isLightMode;
  const pendingQueue = pendingPaidRecharges(orders);
  const [processingIds, setProcessingIds] = useState<Set<string>>(new Set());
  const [completedOrder, setCompletedOrder] = useState<RechargeOrder | null>(null);
  const [confirmOrder, setConfirmOrder] = useState<RechargeOrder | null>(null);
  const [operatorRefId, setOperatorRefId] = useState('');
  const [manualConfirmed, setManualConfirmed] = useState(false);
  const { modalRef } = useAccessibleModal({ isOpen: !!confirmOrder, onClose: () => { if (!processingIds.size) setConfirmOrder(null); } });

  const handleProcessOrder = async (orderId: string) => {
    if (processingIds.has(orderId) || !operatorRefId.trim() || (confirmOrder?.manualVerificationRequired && !manualConfirmed)) return;
    setProcessingIds(ids => new Set(ids).add(orderId));
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/orders/update', {
        method: 'POST', headers,
        body: JSON.stringify({ orderId, rechargeStatus: 'completed', operatorRefId: operatorRefId.trim(), workerNotes: 'Recharge confirmed successful by admin', ...(confirmOrder?.manualVerificationRequired ? { manualVerificationConfirmed: manualConfirmed } : {}) }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Unable to update recharge');
      if (data.order?.orderId === orderId && data.order.rechargeStatus === 'completed') setCompletedOrder(data.order);
      showToast(`Order ${orderId} marked as successfully recharged`);
      setConfirmOrder(null); setOperatorRefId('');
      onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error processing order');
    } finally {
      setProcessingIds(ids => { const next = new Set(ids); next.delete(orderId); return next; });
    }
  };

  return (
    <div className="admin-tab pending-orders-tab space-y-4">
      {confirmOrder && <div className="recharge-confirm-overlay"><section ref={modalRef} role="dialog" aria-modal="true" aria-labelledby="recharge-success-title" aria-describedby="recharge-confirm-help" tabIndex={-1} className="recharge-confirm-dialog">
        <h2 id="recharge-success-title">Confirm recharge</h2>
        {confirmOrder.testMode && <p className="recharge-confirm-test">TEST order · No real recharge</p>}
        <dl className="recharge-confirm-summary"><div><dt>Operator</dt><dd>{confirmOrder.operatorName}</dd></div><div><dt>Amount</dt><dd className="recharge-confirm-amount">Rs. {confirmOrder.amount.toLocaleString('en-IN')}</dd></div><div><dt>Subscriber ID</dt><dd>{confirmOrder.smartCardNumber}</dd></div><div className="recharge-confirm-reference"><dt>Order reference</dt><dd>{confirmOrder.orderId}</dd></div></dl>
        <form onSubmit={event => { event.preventDefault(); void handleProcessOrder(confirmOrder.orderId); }}>
          {confirmOrder.manualVerificationRequired && <label className="block text-sm font-semibold"><input type="checkbox" checked={manualConfirmed} onChange={event => setManualConfirmed(event.target.checked)} /> I manually verified the subscriber ID and operator before recharge.</label>}
          <label htmlFor="recharge-operator-reference">Operator confirmation reference <span>(required)</span></label>
          <input id="recharge-operator-reference" aria-describedby="recharge-confirm-help" autoFocus required maxLength={100} placeholder="Enter reference from operator" value={operatorRefId} onChange={event => setOperatorRefId(event.target.value)} disabled={processingIds.has(confirmOrder.orderId)} />
          <p id="recharge-confirm-help">Use the operator’s success reference to mark this order completed.</p>
          <div className="recharge-confirm-actions"><button type="button" disabled={processingIds.has(confirmOrder.orderId)} onClick={() => setConfirmOrder(null)} className="admin-quiet">Cancel</button><button type="submit" disabled={!operatorRefId.trim() || processingIds.has(confirmOrder.orderId) || (confirmOrder.manualVerificationRequired && !manualConfirmed)} className="admin-primary">{processingIds.has(confirmOrder.orderId) ? 'Saving...' : 'Mark completed'}</button></div>
        </form>
      </section></div>}
      {completedOrder && <section className="rounded-lg border border-rule p-4 space-y-3" aria-label="Recharge confirmation">
        <div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold">{completedOrder.customerName || completedOrder.smartCardNumber} — {currentLang === 'ta' ? 'ரீசார்ஜ் நிலை சேமிக்கப்பட்டது' : 'Recharge status saved'}</p><button type="button" className="text-sm underline" onClick={() => setCompletedOrder(null)}>{currentLang === 'ta' ? 'மூடவும்' : 'Dismiss'}</button></div>
        <WhatsAppShare href={rechargeWhatsAppLink(completedOrder)} currentLang={currentLang} />
      </section>}
      {/* Queue Header Banner */}
      <div className={`admin-section-heading flex items-center justify-between gap-4 ${
        isLight ? 'bg-warning/10 border-rule text-ink' : 'bg-warning/10 border-rule text-accent-ink'
      }`}>
        <div className="pending-queue-heading">
          <span className="pending-status pending-status-paid"><CheckCircle2 className="w-3 h-3" /> All paid</span>
          <span className="text-sm text-muted">{pendingQueue.length} awaiting recharge</span>
        </div>

        <AdminRefreshButton onRefresh={onRefresh} loading={ordersLoading} label={t.refresh} />
      </div>


      {/* Paid orders awaiting fulfillment */}
      {ordersError ? (
        <div role="alert" className={`p-6 rounded-lg border text-center ${isLight ? 'bg-error/10 border-rule text-error' : 'bg-error/10 border-rule text-error'}`}>
          <p className="text-sm font-medium">{ordersError}</p>
          <button type="button" onClick={() => onRefresh()} className="mt-3 rounded-lg border px-3 py-1.5 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
            Retry loading queue
          </button>
        </div>
      ) : ordersLoading ? (
        <p role="status" className="text-sm text-muted">Loading paid orders...</p>
      ) : pendingQueue.length === 0 ? (
        <div className={`p-6 text-center rounded-lg border ${
          isLight ? 'bg-paper border-rule text-ink' : 'bg-paper-2 border-rule text-muted'
        }`}>
          <CheckCircle2 className="w-10 h-10 mx-auto text-success mb-2" />
          <h4 className="font-bold text-sm">No pending orders</h4>
        </div>
      ) : (
        <div className="admin-queue">
          {pendingQueue.map((order) => (
            <article key={order.orderId} aria-label={`Order ${order.orderId}`} className="admin-queue-order pending-compact-order">
              <div className="pending-order-details">
                <div className="compact-plan-pills pending-order-highlights">
                  <span className="compact-plan-pill compact-plan-operator" data-operator={order.operator}>{order.operatorName}</span>
                  <span className="compact-plan-pill pending-customer-id"><span className="pending-pill-label">ID</span> {order.smartCardNumber}</span>
                  <span className="compact-plan-pill pending-order-price">Rs. {order.amount.toLocaleString('en-IN')}</span>
                  {Boolean(order.instantDiscount) && <small className="block">Recharge value: ₹{order.rechargeFaceValue?.toLocaleString('en-IN')} · Discount: ₹{order.instantDiscount?.toLocaleString('en-IN')}</small>}
                  {order.manualVerificationRequired && <strong className="text-error block">Manual ID verification required before recharging</strong>}
                  {order.testMode && <span className="compact-plan-pill">TEST · No real recharge</span>}
                </div>
                <div className="pending-order-summary text-sm">
                  <strong title={`Order ${order.orderId}`}>Customer: {order.customerName || 'Name not provided'}</strong>
                  {order.registeredMobile && <a href={`tel:${order.registeredMobile.replace(/[^+0-9]/g, '')}`} className="underline underline-offset-2" aria-label={`Call customer ${order.registeredMobile}`}>Phone: {order.registeredMobile}</a>}
                  {!order.registeredMobile && <span className="text-muted">Phone not provided</span>}
                  <span className="text-muted">{order.packName} ({order.packValidity})</span>
                </div>

              </div>
              <div className="pending-order-actions">
                <div className="pending-order-statuses text-sm">
                  
                  
                  <span className={`pending-status pending-status-${order.rechargeStatus}`}>
                    <Clock className="w-3 h-3" />
                    Pending
                  </span>
                </div>
                <button type="button" disabled={processingIds.has(order.orderId)} aria-label={`Mark recharge successful for ${order.smartCardNumber}`} onClick={() => { setOperatorRefId(''); setManualConfirmed(false); setConfirmOrder(order); }}
                  className="px-3 py-2 rounded-lg font-bold text-accent-ink bg-accent text-sm disabled:opacity-50 disabled:cursor-wait">
                  {processingIds.has(order.orderId) ? 'Saving...' : 'Mark Successful'}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
