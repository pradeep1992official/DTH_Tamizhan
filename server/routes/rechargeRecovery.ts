import express, { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { razorpayClient, verifyRazorpayWebhookSignature } from '../razorpay';
import { reconcileRechargePayment, recoverRechargeOrder, reconcilePendingRecharges } from '../models/rechargeRecovery';
import { logServerError, setRetryAfterForResourceExhaustion } from '../errorDiagnostics';

export function validRechargeWebhook(body: Buffer, signature: unknown, secret = process.env.RAZORPAY_RECHARGE_WEBHOOK_SECRET): boolean {
  return verifyRazorpayWebhookSignature(body, signature, secret);
}
export const rechargeWebhookRouter = Router();
// Must be mounted before express.json(): the signature covers the exact bytes.
rechargeWebhookRouter.post('/api/webhooks/recharges', express.raw({ type: 'application/json', limit: '256kb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !validRechargeWebhook(req.body, req.headers['x-razorpay-signature'])) { res.sendStatus(401); return; }
  let event;
  try { event = JSON.parse(req.body.toString('utf8')); } catch { res.sendStatus(400); return; }
  try {
    if (['refund.processed', 'refund.failed'].includes(event.event) && event.payload?.refund?.entity?.notes?.purpose === 'new_connection') {
      const refundId = event.payload?.refund?.entity?.id;
      if (typeof refundId !== 'string' || !/^rfnd_[a-zA-Z0-9]+$/.test(refundId)) { res.sendStatus(400); return; }
      const { reconcileConnectionRefund } = await import('../models/newConnectionRefunds');
      const handled = await reconcileConnectionRefund(refundId);
      res.json({ success: true, ignored: !handled }); return;
    }
    if (['refund.processed','refund.failed'].includes(event.event) && event.payload?.refund?.entity?.notes?.purpose === 'shop_order') {
      const refund=event.payload?.refund?.entity;
      if (typeof refund?.payment_id==='string'&&/^pay_[A-Za-z0-9]+$/.test(refund.payment_id)) {
        const client=razorpayClient(), payment=await client.payments.fetch(refund.payment_id);
        if (payment.order_id) {
          const providerOrder=await client.orders.fetch(payment.order_id);
          if (providerOrder.notes?.purpose==='shop_order') {
            const { handleShopRazorpayEvent } = await import('../models/shopPayment');
            await handleShopRazorpayEvent(providerOrder);
            res.json({success:true});return;
          }
        }
      }
    }
    if (['payment.captured', 'order.paid', 'payment.failed'].includes(event.event)) {
      const p = event.payload?.payment?.entity; let o = event.payload?.order?.entity;
      if (!o && p?.order_id && p?.notes?.dth_app !== 'dth-tamizhan') o = await razorpayClient().orders.fetch(p.order_id);
      if (o?.notes?.purpose === 'shop') {
        if (event.event !== 'payment.failed') {
          const { reconcileLegacyShopPayment } = await import('./shop');
          if (!p?.id && o?.id) { const ps=await razorpayClient().orders.fetchPayments(o.id); const captured=ps.items.find(x=>x.status==='captured'); if(captured) await reconcileLegacyShopPayment(o.notes.checkout_id,o.id,captured.id); else throw new Error('Legacy payment pending'); }
          else await reconcileLegacyShopPayment(o.notes.checkout_id,o.id,p?.id);
        }
        res.json({success:true}); return;
      }
      if (o?.notes?.purpose === 'shop_order' || p?.notes?.purpose === 'shop_order') {
        if (!o && p?.order_id) o = await razorpayClient().orders.fetch(p.order_id);
        const { handleShopRazorpayEvent } = await import('../models/shopPayment');
        await handleShopRazorpayEvent(o);
        res.json({ success: true }); return;
      }
      if (o?.notes?.purpose === 'new_connection' || p?.notes?.purpose === 'new_connection') {
        if (o) event.payload.order = { entity: o };
        const { handleNewConnectionRazorpayEvent } = await import('../models/newConnectionOrders');
        if (!await handleNewConnectionRazorpayEvent(event)) { res.status(503).json({ success: false, error: 'Booking confirmation remains pending. Retry delivery.' }); return; }
        res.json({ success: true }); return;
      }
    }
    if (!['payment.captured', 'order.paid'].includes(event.event)) { res.json({ success: true, ignored: true }); return; }
    const payment = event.payload?.payment?.entity;
    const order = event.payload?.order?.entity;
    const orderId = order?.id || payment?.order_id;
    if (typeof orderId !== 'string' || !/^order_[a-zA-Z0-9]+$/.test(orderId)) { res.sendStatus(400); return; }
    // Provider-side order metadata decides whether this event belongs to recharge.
    if (payment?.id && /^pay_[a-zA-Z0-9]+$/.test(payment.id) && (order?.notes?.dth_app === 'dth-tamizhan' || payment?.notes?.dth_app === 'dth-tamizhan')) {
      await reconcileRechargePayment(payment.id, orderId);
    } else await recoverRechargeOrder(orderId);
    res.json({ success: true });
  } catch (error) { logServerError('POST /api/webhooks/recharges', error); setRetryAfterForResourceExhaustion(error, res); res.status(503).json({ success: false, error: 'Recharge payment confirmation is pending. Retry webhook delivery.' }); }
});
export const rechargeScheduleRouter = Router();
rechargeScheduleRouter.post('/api/internal/recharges/reconcile', async (req, res) => {
  const secret = process.env.RECHARGE_SCHEDULER_SECRET;
  const supplied = req.headers.authorization?.replace(/^Bearer /, '') || '';
  if (!secret || Buffer.byteLength(secret) !== Buffer.byteLength(supplied) || !timingSafeEqual(Buffer.from(secret), Buffer.from(supplied))) { res.sendStatus(401); return; }
  try { res.json({ success: true, ...await reconcilePendingRecharges() }); }
  catch (error) { logServerError('POST /api/internal/recharges/reconcile', error); setRetryAfterForResourceExhaustion(error, res); res.status(503).json({ success: false, error: 'Recharge reconciliation remains pending. Retry the scheduled job.' }); }
});
