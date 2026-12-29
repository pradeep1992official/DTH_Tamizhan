import { rechargeGuard } from '../rechargeFeature';
import { registerYoupiRoutes } from '../youpi';
import { rememberRechargeOrder, reconcileRechargePayment } from '../models/rechargeRecovery';
import { forwardAsyncErrors } from '../asyncRoutes';
import { Router } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { getAppCheck } from 'firebase-admin/app-check';
import firebaseConfig from '../../firebase-applet-config.json';
import { documentKey } from '../persistence';
import { lookupOperatorId, rechargeLookupDetails } from '../../src/lib/dthLookup';
import { sharedProviderLookup, LookupLimitError } from '../models/customerDthLookup';
import { dthLookupConfigured } from '../models/dthLookup';
import { classifyRechargeVerification, createRechargeVerificationProof, validRechargeVerificationProof, validManualRechargeVerificationProof } from '../models/rechargeVerification';
import { z } from 'zod';
import { createPaymentService, paymentMode, isTestPaymentEnvironment, PaymentError } from '../payments';
import { planModel } from '../models/planModel';
import { orderCreateLimiter } from '../middleware/rateLimiter';
import { validateBody } from '../middleware/validation';
import { calculatePayment } from '../payments';
import { subscriberError, normalizeSubscriberId } from '../../src/lib/subscriberValidation';
import { randomUUID } from 'node:crypto';
import { razorpayClient, verifyPaymentSignature } from '../razorpay';
import { rechargeCustomer } from '../middleware/rechargeCustomer';
import { readOperators } from '../models/sharedStore';
import { readRewardsSettings } from '../models/rewards';
import { defaultRewardsSettings } from '../../src/lib/rewards';

async function checkOperator(id: string) {
  const operator = (await readOperators(true)).find(item => item.id === id);
  if (!operator || operator.isEnabled === false || operator.isActive === false) throw new PaymentError(409, 'This operator is currently unavailable.');
}
async function currentQuotePlans(packId: string) {
  if (packId === 'custom') return [];
  const plan = await planModel.getById(packId);
  return plan ? [plan] : [];
}

export const paymentsRouter = Router();
paymentsRouter.use(rechargeGuard);
let sandboxPlans: Awaited<ReturnType<typeof planModel.getAll>> = [];
let sandboxRewards = defaultRewardsSettings;
const service = createPaymentService(() => sandboxPlans, paymentMode, Date.now, () => sandboxRewards);
const sessionOwners = new Map<string, { uid: string; expiresAt: number }>();
paymentsRouter.use(['/api/payments/youpi', '/api/recharge/check-subscriber', '/api/create-order', '/api/verify-payment', '/api/payments/session', '/api/recharge/create'], rechargeCustomer);
const prepareSchema = z.object({
  idempotencyKey: z.string().uuid(),
  packId: z.string().min(1),
  operator: z.enum(['sun_direct', 'tata_play', 'airtel_dth', 'dish_tv', 'd2h']),
  smartCardNumber: z.string().max(64),
  customAmount: z.number().optional(),
  customerName: z.string().trim().min(1).max(100).optional(),
  customerPhone: z.string().trim().regex(/^(?:\+91)?[6-9]\d{9}$/).optional(),
});
const completeSchema = z.object({ sessionId: z.string().min(1).max(80), outcome: z.enum(['success', 'failed', 'pending']) });

function respond(res: import('express').Response, action: () => unknown) {
  res.setHeader('Cache-Control', 'no-store');
  try { res.json({ success: true, session: action() }); }
  catch (error) {
    res.status(error instanceof PaymentError ? error.status : 500).json({ success: false,
      error: error instanceof PaymentError ? error.message : 'Checkout unavailable. No payment has been taken.' });
  }
}
paymentsRouter.get('/api/payments/config', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const mode = paymentMode();
  const testMode = isTestPaymentEnvironment(mode);
  res.json({ mode, testMode, provider: mode === 'sandbox' ? 'Local sandbox simulator' : 'Razorpay' });
});
paymentsRouter.post('/api/payments/session', orderCreateLimiter, validateBody(prepareSchema), async (req, res, next) => {
  try { await checkOperator(req.body.operator); sandboxPlans = await currentQuotePlans(req.body.packId); sandboxRewards = await readRewardsSettings(); } catch (error) { next(error); return; }
  respond(res, () => {
  for (const [id, entry] of sessionOwners) if (entry.expiresAt <= Date.now()) sessionOwners.delete(id);
  const session = service.prepare({ ...req.body, idempotencyKey: `${res.locals.customer.uid}:${req.body.idempotencyKey}` });
  sessionOwners.set(session.id, { uid: res.locals.customer.uid, expiresAt: session.expiresAt });
  return session;
});
});
paymentsRouter.post('/api/recharge/create', orderCreateLimiter, validateBody(completeSchema), (req, res) => respond(res, () => {
  if (sessionOwners.get(req.body.sessionId)?.uid !== res.locals.customer.uid) throw new PaymentError(403, 'This checkout belongs to another customer or has expired.');
  return service.complete(req.body.sessionId, req.body.outcome);
}));

const checkSubscriberSchema = prepareSchema.pick({ operator: true, smartCardNumber: true }).extend({ consent: z.literal(true), includeDetails: z.boolean().optional() }).strict();
const verificationLimiter = rateLimit({ windowMs: 60_000, limit: 6, standardHeaders: true, legacyHeaders: false,
  message: { success: false, code: 'UNAVAILABLE', error: 'Too many verification attempts. Please wait a minute.' } });
paymentsRouter.post('/api/recharge/check-subscriber', verificationLimiter, validateBody(checkSubscriberSchema), async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const { operator, smartCardNumber } = req.body;
  const subscriberId = normalizeSubscriberId(smartCardNumber);
  const lookupOperator = lookupOperatorId(operator, subscriberId);
  if (!lookupOperator || subscriberError(operator, smartCardNumber)) {
    res.status(400).json({ success: false, code: 'NOT_FOUND' }); return;
  }
  // The explicit local simulator must not spend provider credits.
  if (paymentMode() === 'sandbox') { res.json({ success: true, sandbox: true }); return; }
  try {
    const token = req.headers['x-firebase-appcheck'];
    if (typeof token !== 'string' || (await getAppCheck().verifyToken(token)).appId !== firebaseConfig.appId) {
      res.status(403).json({ success: false, code: 'UNAVAILABLE' }); return;
    }
    if (!process.env.RAZORPAY_KEY_SECRET) {
      res.status(503).json({ success: false, code: 'UNAVAILABLE' }); return;
    }
    await checkOperator(operator);
    const manualReview = () => res.status(503).json({ success: false, code: 'MANUAL_REVIEW', proof: createRechargeVerificationProof(operator, subscriberId, Date.now(), true) });
    if (!dthLookupConfigured() || process.env.DTH_CUSTOMER_LOOKUP_ENABLED === 'false') { manualReview(); return; }
    // The existing global daily paid-attempt budget remains shared across all
    // lookup flows. Guests also share a bounded daily IP scope, not a resettable cookie.
    const uid = res.locals.customer.uid as string;
    const scope = uid.startsWith('guest_') ? 'checkout-guest:' + documentKey(ipKeyGenerator(req.ip || 'unknown')) : uid;
    const response = await sharedProviderLookup(scope, { operator: lookupOperator, subscriberId, mode: 'live', consent: true });
    const outcome = classifyRechargeVerification(response, subscriberId);
    if (outcome !== 'verified') {
      if (outcome === 'not_found') res.status(422).json({ success: false, code: 'NOT_FOUND' });
      else manualReview();
      return;
    }
    // Only the explicit Check action may return the same allowlisted fields
    // as the existing authenticated DTH details endpoint. The background
    // checkout path and all guest requests stay proof-only.
    const showDetails = req.body.includeDetails === true && !uid.startsWith('guest_') &&
      res.locals.customer.signInProvider !== 'anonymous';
    res.json({ success: true, proof: createRechargeVerificationProof(operator, subscriberId),
      ...(showDetails ? { details: rechargeLookupDetails(response.details) } : {}) });
  } catch (error) {
    res.status(error instanceof LookupLimitError ? 429 : error instanceof PaymentError ? error.status : 503).json({ success: false, code: 'UNAVAILABLE' });
  }
});
const orderSchema = prepareSchema.omit({ idempotencyKey: true }).extend({ verificationProof: z.string().max(100).optional(), manualVerificationConfirmed: z.boolean().optional() }).strict();
const signatureSchema = z.object({
  razorpay_order_id: z.string().regex(/^order_[a-zA-Z0-9]+$/),
  razorpay_payment_id: z.string().regex(/^pay_[a-zA-Z0-9]+$/),
  razorpay_signature: z.string().min(1).max(128),
});

function providerError(res: import('express').Response, error: unknown) {
  const status = error instanceof PaymentError ? error.status :
    (error as { statusCode?: number })?.statusCode === 401 ? 401 : 500;
  res.status(status).json({ success: false, error: error instanceof PaymentError ? error.message :
    status === 401 ? 'Razorpay authentication failed.' : 'Razorpay request failed. Please retry or check payment status.' });
}

paymentsRouter.post('/api/create-order', orderCreateLimiter, validateBody(orderSchema), async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const input = req.body;
    let amount: number;
    let notes: Record<string, string> = {};
    {
      const error = subscriberError(input.operator, input.smartCardNumber);
      if (error) throw new PaymentError(400, error);
      const manual = validManualRechargeVerificationProof(input.verificationProof, input.operator, input.smartCardNumber);
      if (!(manual && input.manualVerificationConfirmed === true) && !validRechargeVerificationProof(input.verificationProof, input.operator, input.smartCardNumber)) throw new PaymentError(422, 'Please go back and review your recharge to verify the customer ID.');
      await checkOperator(input.operator);
      const quote = calculatePayment(input, await currentQuotePlans(input.packId), await readRewardsSettings());
      amount = quote.amountPaise;
      notes = { dth_operator: input.operator, dth_subscriber: normalizeSubscriberId(input.smartCardNumber),
        dth_face_value_paise: String(quote.originalPaise ?? quote.amountPaise), dth_discount_paise: String(quote.discountPaise ?? 0),
        dth_plan: quote.packName.slice(0, 256), dth_pack_id: input.packId.slice(0, 256),
        dth_validity: quote.validity.slice(0, 256), dth_app: 'dth-tamizhan' };
      if (manual) notes.dth_manual_verification = 'required';
      if (input.customerName) notes.dth_customer_name = input.customerName;
      if (input.customerPhone) notes.dth_customer_phone = input.customerPhone;
    }
    if (!Number.isSafeInteger(amount) || amount < 100) throw new PaymentError(400, 'Minimum amount is 100 paise.');
    notes.dth_customer_uid = res.locals.customer.uid;
    // Receipts go only to the verified sign-in email, never a client-supplied recipient.
    if (res.locals.customer.emailVerified && res.locals.customer.email) notes.dth_customer_email = res.locals.customer.email;
    const order = await razorpayClient().orders.create({ amount, currency: 'INR',
      receipt: randomUUID(), notes });
    if (Number(order.amount) !== amount || order.currency !== 'INR') throw new PaymentError(502, 'Provider order does not match the quote.');
    await rememberRechargeOrder(order);
    res.json({ order_id: order.id, amount: Number(order.amount), currency: order.currency,
      key_id: process.env.RAZORPAY_KEY_ID });
  } catch (error) { providerError(res, error); }
});

paymentsRouter.post('/api/verify-payment', orderCreateLimiter, validateBody(signatureSchema), async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body;
    if (!verifyPaymentSignature(orderId, paymentId, signature, process.env.RAZORPAY_KEY_SECRET!)) {
      throw new PaymentError(400, 'Payment signature mismatch.');
    }
    const { order, payment } = await reconcileRechargePayment(paymentId, orderId, res.locals.customer.uid);
    res.json({ success: true, verified: true, paid: payment.status === 'captured',
      status: payment.status, order_id: order.id, payment_id: payment.id,
      amount: Number(payment.amount), currency: payment.currency, created_at: payment.created_at,
      test_mode: process.env.RAZORPAY_KEY_ID?.startsWith('rzp_test_') === true });
  } catch (error) { providerError(res, error); }
});

registerYoupiRoutes(paymentsRouter, prepareSchema, checkOperator, currentQuotePlans);
forwardAsyncErrors(paymentsRouter);
