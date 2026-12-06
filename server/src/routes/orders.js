const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');
const { Order, Listing, User, Rating } = require('../models');
const { CROPS, ORDER_RULES } = require('../config/constants');
const { requireAuth, requireVerified } = require('../middleware/auth');
const { parse, HttpError } = require('../utils/http');
const { notify, emitOrder } = require('../services/notifier');
const { latestReference } = require('../services/mandi');

const router = express.Router();
const cropName = (k) => CROPS.find((c) => c.key === k)?.en || k;
const AFTER_ACCEPT = ['accepted', 'ready', 'delivered', 'completed'];

async function present(order, viewer) {
  await order.populate([{ path: 'buyer' }, { path: 'farmer' }, { path: 'listing', select: 'crop variety grade photos pricePerKg location' }]);
  const o = order.toObject();
  const side = viewer.role === 'admin' ? 'admin' : String(order.farmer._id) === String(viewer._id) ? 'farmer' : 'buyer';
  const view = {
    ...o,
    side,
    buyer: order.buyer.toPublic(),
    farmer: order.farmer.toPublic(),
    listing: order.listing ? { _id: order.listing._id, crop: order.listing.crop, variety: order.listing.variety, grade: order.listing.grade, photo: order.listing.photos?.[0]?.url || null } : null,
  };
  // NFR7: phone numbers and exact farm location only after acceptance.
  if (AFTER_ACCEPT.includes(order.status) || viewer.role === 'admin') {
    view.contact = {
      farmerPhone: order.farmer.phone,
      buyerPhone: order.buyer.phone,
      farmAddress: [order.farmer.address, order.farmer.village, order.farmer.district].filter(Boolean).join(', '),
      farmLocation: order.listing?.location || order.farmer.location,
      buyerAddress: [order.buyer.businessName, order.buyer.address, order.buyer.district].filter(Boolean).join(', '),
    };
  }
  return view;
}

const createSchema = z.object({
  listingId: z.string().regex(/^[a-f0-9]{24}$/),
  quantityKg: z.coerce.number().positive(),
  offerPricePerKg: z.coerce.number().positive().optional(),
  paymentMethod: z.enum(['cod', 'online']).default('cod'),
  deliveryMode: z.enum(['pickup', 'delivery']).default('pickup'),
  note: z.string().trim().max(300).optional().default(''),
});

// FR5: order at the asking price, or a lower price becomes an offer.
router.post('/', requireAuth('buyer'), async (req, res) => {
  requireVerified(req);
  const d = parse(createSchema, req.body);
  const listing = await Listing.findById(d.listingId);
  if (!listing || listing.status !== 'active' || listing.availableUntil < new Date()) throw new HttpError(404, 'This listing is no longer available');
  if (d.quantityKg > listing.quantityAvailable) throw new HttpError(400, `Only ${listing.quantityAvailable} kg available`);
  if (d.quantityKg < listing.minOrderKg) throw new HttpError(400, `Minimum order is ${listing.minOrderKg} kg`);
  const price = d.offerPricePerKg ?? listing.pricePerKg;
  const status = price < listing.pricePerKg ? 'offered' : 'placed';
  const ref = await latestReference(listing.crop);
  const order = await Order.create({
    listing: listing._id, buyer: req.user._id, farmer: listing.farmer, crop: listing.crop, quantityKg: d.quantityKg,
    askPricePerKg: listing.pricePerKg, offerPricePerKg: price, mandiRefAtOrder: ref?.modalPrice, listingCreatedAt: listing.createdAt,
    paymentMethod: d.paymentMethod, deliveryMode: d.deliveryMode, note: d.note, status,
    history: [{ status, by: 'buyer', price }],
  });
  await notify(listing.farmer, {
    type: 'order',
    title: status === 'offered' ? 'New price offer' : 'New order',
    body: `${req.user.businessName || req.user.name}: ${d.quantityKg} kg ${cropName(listing.crop)} at Rs ${price}/kg`,
    link: `/orders/${order._id}`,
  });
  emitOrder(order);
  res.status(201).json({ order: await present(order, req.user) });
});

router.get('/', requireAuth(), async (req, res) => {
  const filter = req.user.role === 'admin' ? {} : { [req.user.role]: req.user._id };
  if (req.query.status) filter.status = String(req.query.status);
  const orders = await Order.find(filter).sort({ updatedAt: -1 }).limit(200);
  res.json({ orders: await Promise.all(orders.map((o) => present(o, req.user))) });
});

async function loadForUser(id, user) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'Order not found');
  const o = await Order.findById(id);
  if (!o) throw new HttpError(404, 'Order not found');
  if (user.role !== 'admin' && String(o.buyer) !== String(user._id) && String(o.farmer) !== String(user._id)) throw new HttpError(403, 'Not your order');
  return o;
}

router.get('/:id', requireAuth(), async (req, res) => {
  const o = await loadForUser(req.params.id, req.user);
  const ratings = await Rating.find({ order: o._id }).lean();
  res.json({ order: await present(o, req.user), ratings });
});

const actionSchema = z.object({
  action: z.enum(Object.keys(ORDER_RULES)),
  pricePerKg: z.coerce.number().positive().optional(),
  reason: z.string().trim().max(300).optional(),
});

// FR6: every status change goes through the rule table, inside a MongoDB transaction (NFR5).
router.post('/:id/action', requireAuth('buyer', 'farmer'), async (req, res) => {
  const { action, pricePerKg, reason } = parse(actionSchema, req.body);
  const session = await mongoose.startSession();
  let order;
  let message = '';
  let otherId;
  try {
    await session.withTransaction(async () => {
      const o = await Order.findById(req.params.id).session(session);
      if (!o) throw new HttpError(404, 'Order not found');
      const side = String(o.farmer) === String(req.user._id) ? 'farmer' : String(o.buyer) === String(req.user._id) ? 'buyer' : null;
      if (!side) throw new HttpError(403, 'Not your order');
      const rule = ORDER_RULES[action];
      if (rule.role !== 'any' && rule.role !== side) throw new HttpError(403, `Only the ${rule.role} can do this`);
      if (!rule.from.includes(o.status)) throw new HttpError(409, `Cannot ${action.replace('_', ' ')} an order that is ${o.status}`);
      otherId = side === 'farmer' ? o.buyer : o.farmer;

      const reserve = async (price) => {
        const l = await Listing.findOneAndUpdate(
          { _id: o.listing, quantityAvailable: { $gte: o.quantityKg } },
          { $inc: { quantityAvailable: -o.quantityKg } },
          { new: true, session },
        );
        if (!l) throw new HttpError(409, 'Not enough quantity left on this listing');
        if (l.quantityAvailable <= 0) await Listing.updateOne({ _id: l._id }, { status: 'sold_out' }, { session });
        o.agreedPricePerKg = price;
        o.total = Math.round(price * o.quantityKg * 100) / 100;
        o.acceptedAt = new Date();
      };

      let newStatus = o.status;
      let histStatus;
      switch (action) {
        case 'accept':
          await reserve(o.offerPricePerKg);
          newStatus = 'accepted';
          message = `Order accepted at Rs ${o.offerPricePerKg}/kg`;
          break;
        case 'counter':
          if (!pricePerKg) throw new HttpError(400, 'Enter your counter price');
          o.counterPricePerKg = pricePerKg;
          newStatus = 'countered';
          message = `Farmer counter-offered Rs ${pricePerKg}/kg`;
          break;
        case 'accept_counter':
          await reserve(o.counterPricePerKg);
          newStatus = 'accepted';
          message = `Buyer accepted your price of Rs ${o.counterPricePerKg}/kg`;
          break;
        case 'reject':
          newStatus = 'rejected';
          o.reason = reason || '';
          message = 'Order was rejected';
          break;
        case 'cancel':
          if (o.status === 'accepted') {
            if (o.paymentStatus === 'paid') throw new HttpError(409, 'This order is already paid. Raise a dispute instead.');
            await Listing.updateOne({ _id: o.listing }, { $inc: { quantityAvailable: o.quantityKg }, $set: { status: 'active' } }, { session });
          }
          newStatus = 'cancelled';
          o.reason = reason || '';
          message = `Order cancelled by ${side}`;
          break;
        case 'ready':
          newStatus = 'ready';
          message = o.deliveryMode === 'pickup' ? 'Produce is ready for pickup' : 'Produce is packed for delivery';
          break;
        case 'delivered':
          newStatus = 'delivered';
          message = 'Farmer marked the order as delivered';
          break;
        case 'complete':
          newStatus = 'completed';
          o.completedAt = new Date();
          message = 'Buyer confirmed receipt. Order completed.';
          break;
        case 'mark_paid':
          if (o.paymentStatus === 'paid') throw new HttpError(409, 'Already paid');
          o.paymentStatus = 'paid';
          o.payment = { provider: 'cash', amount: o.total, currency: 'inr', paidAt: new Date() };
          histStatus = 'paid';
          message = 'Farmer confirmed cash received';
          break;
        case 'dispute':
          if (!reason) throw new HttpError(400, 'Describe the problem');
          if (o.dispute?.status === 'open') throw new HttpError(409, 'A dispute is already open');
          o.dispute = { by: side, reason, status: 'open', at: new Date() };
          histStatus = 'disputed';
          message = `Dispute raised: ${reason}`;
          break;
        default:
          break;
      }
      o.status = newStatus;
      o.history.push({ status: histStatus || newStatus, by: side, price: pricePerKg });
      await o.save({ session });
      order = o;
    });
  } finally {
    await session.endSession();
  }

  await notify(otherId, { type: 'order', title: `${cropName(order.crop)} order update`, body: message, link: `/orders/${order._id}` });
  if (action === 'dispute') {
    const admins = await User.find({ role: 'admin' }).select('_id');
    await Promise.all(admins.map((a) => notify(a._id, { type: 'dispute', title: 'New dispute', body: message, link: '/admin' })));
  }
  emitOrder(order);
  res.json({ order: await present(order, req.user) });
});

// FR10: rate the other side once after completion.
router.post('/:id/rate', requireAuth('buyer', 'farmer'), async (req, res) => {
  const { stars, comment } = parse(z.object({ stars: z.coerce.number().int().min(1).max(5), comment: z.string().trim().max(300).optional().default('') }), req.body);
  const o = await loadForUser(req.params.id, req.user);
  if (o.status !== 'completed') throw new HttpError(409, 'You can rate only after the order is completed');
  const ratee = String(o.farmer) === String(req.user._id) ? o.buyer : o.farmer;
  let rating;
  try {
    rating = await Rating.create({ order: o._id, rater: req.user._id, ratee, stars, comment });
  } catch (e) {
    if (e.code === 11000) throw new HttpError(409, 'You already rated this order');
    throw e;
  }
  await User.updateOne({ _id: ratee }, { $inc: { ratingSum: stars, ratingCount: 1 } });
  await notify(ratee, { type: 'rating', title: 'You received a rating', body: `${'★'.repeat(stars)} ${comment}`, link: `/orders/${o._id}` });
  res.status(201).json({ rating });
});

module.exports = router;
module.exports.present = present;
