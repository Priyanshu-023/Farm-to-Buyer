// Stripe Checkout (test mode) for online payment of accepted orders (FR9).
const Stripe = require('stripe');
const env = require('../config/env');

const stripe = new Stripe(env.STRIPE_SECRET_KEY);

async function createCheckout(order, cropName) {
  const amountPaise = Math.round(order.total * 100);
  return stripe.checkout.sessions.create({
    mode: 'payment',
    currency: 'inr',
    line_items: [{
      quantity: 1,
      price_data: {
        currency: 'inr',
        unit_amount: amountPaise,
        product_data: { name: `${cropName}: ${order.quantityKg} kg at Rs ${order.agreedPricePerKg}/kg`, description: `Farm-to-Buyer order ${String(order._id).slice(-6).toUpperCase()}` },
      },
    }],
    metadata: { orderId: String(order._id) },
    client_reference_id: String(order._id),
    success_url: `${env.CLIENT_URL}/orders/${order._id}?paid=1&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.CLIENT_URL}/orders/${order._id}?paid=0`,
  });
}

const retrieveSession = (id) => stripe.checkout.sessions.retrieve(id);
const constructEvent = (rawBody, signature) => stripe.webhooks.constructEvent(rawBody, signature, env.STRIPE_WEBHOOK_SECRET);

module.exports = { stripe, createCheckout, retrieveSession, constructEvent };
