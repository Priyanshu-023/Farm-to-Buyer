// FR9: Stripe Checkout (test mode). The order is marked paid only after Stripe confirms the payment,
// either through the webhook (deployed) or by the client returning with the session id (local).
const express = require('express');
const { z } = require('zod');
const { Order } = require('../models');
const { CROPS } = require('../config/constants');
const { requireAuth } = require('../middleware/auth');
const { parse, HttpError } = require('../utils/http');
const { createCheckout, retrieveSession, constructEvent } = require('../services/payments');
const { notify, emitOrder } = require('../services/notifier');
const env = require('../config/env');

const router = express.Router();
const cropName = (k) => CROPS.find((c) => c.key === k)?.en || k;

async function markPaidFromSession(session) {
  if (session.payment_status !== 'paid') return null;
  const orderId = session.metadata?.orderId;
  // The Stripe account is shared with another project: ignore sessions that aren't Farm-to-Buyer orders.
  if (!orderId || !/^[a-f0-9]{24}$/.test(orderId)) return null;
  const order = await Order.findOneAndUpdate(
    { _id: orderId, paymentStatus: { $ne: 'paid' } },
    {
      $set: {
        paymentStatus: 'paid',
        payment: {
          provider: 'stripe', sessionId: session.id, paymentIntentId: session.payment_intent,
          amount: session.amount_total / 100, currency: session.currency, paidAt: new Date(),
        },
      },
      $push: { history: { status: 'paid', by: 'buyer', note: 'Stripe' } },
    },
    { new: true },
  );
  if (order) {
    await notify(order.farmer, { type: 'payment', title: 'Payment received', body: `Rs ${order.total} paid online for ${cropName(order.crop)}`, link: `/orders/${order._id}` });
    emitOrder(order);
  }
  return order;
}

router.post('/checkout', requireAuth('buyer'), async (req, res) => {
  const { orderId } = parse(z.object({ orderId: z.string().regex(/^[a-f0-9]{24}$/) }), req.body);
  const order = await Order.findById(orderId);
  if (!order || String(order.buyer) !== String(req.user._id)) throw new HttpError(404, 'Order not found');
  if (!['accepted', 'ready', 'delivered', 'completed'].includes(order.status)) throw new HttpError(409, 'You can pay once the farmer accepts the order');
  if (order.paymentStatus === 'paid') throw new HttpError(409, 'Already paid');
  if (order.total < 50) throw new HttpError(400, 'Online payment needs a total of at least Rs 50');
  const session = await createCheckout(order, cropName(order.crop));
  res.json({ url: session.url, sessionId: session.id });
});

// Called by the client after Stripe redirects back; verified against Stripe, never trusted blindly.
router.post('/confirm', requireAuth('buyer'), async (req, res) => {
  const { sessionId } = parse(z.object({ sessionId: z.string().startsWith('cs_') }), req.body);
  const session = await retrieveSession(sessionId);
  const order = await Order.findById(session.metadata?.orderId);
  if (!order || String(order.buyer) !== String(req.user._id)) throw new HttpError(404, 'Order not found');
  await markPaidFromSession(session);
  const fresh = await Order.findById(order._id).lean();
  res.json({ paid: fresh.paymentStatus === 'paid', paymentStatus: fresh.paymentStatus });
});

// Stripe webhook (mounted with a raw body parser in app.js).
async function webhook(req, res) {
  if (!env.STRIPE_WEBHOOK_SECRET) return res.status(400).send('Webhook secret not configured');
  let event;
  try {
    event = constructEvent(req.body, req.headers['stripe-signature']);
  } catch (e) {
    return res.status(400).send(`Webhook error: ${e.message}`);
  }
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    await markPaidFromSession(event.data.object);
  }
  res.json({ received: true });
}

module.exports = router;
module.exports.webhook = webhook;
module.exports.markPaidFromSession = markPaidFromSession;
