// FR2 + FR13: verification queue, disputes, platform and pilot metrics.
const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');
const { User, Listing, Order } = require('../models');
const { requireAuth } = require('../middleware/auth');
const { parse, HttpError } = require('../utils/http');
const { notify } = require('../services/notifier');
const { syncMandiPrices } = require('../services/mandi');
const { present } = require('./orders');

const router = express.Router();
router.use(requireAuth('admin'));

const countBy = async (model, field) => Object.fromEntries((await model.aggregate([{ $group: { _id: `$${field}`, n: { $sum: 1 } } }])).map((x) => [x._id, x.n]));

router.get('/stats', async (_req, res) => {
  const [byRole, byUserStatus, byListingStatus, byOrderStatus, usersTotal, listingsTotal, ordersTotal] = await Promise.all([
    countBy(User, 'role'), countBy(User, 'status'), countBy(Listing, 'status'), countBy(Order, 'status'),
    User.countDocuments(), Listing.countDocuments(), Order.countDocuments(),
  ]);
  const [trade] = await Order.aggregate([{ $match: { status: 'completed' } }, { $group: { _id: null, value: { $sum: '$total' }, kg: { $sum: '$quantityKg' } } }]);
  const accepted = await Order.find({ acceptedAt: { $ne: null } }).select('agreedPricePerKg mandiRefAtOrder acceptedAt listingCreatedAt farmer buyer').lean();

  // Pilot outcome metrics from Milestone 1 (section 6), computed from real orders.
  const premiums = accepted.filter((o) => o.mandiRefAtOrder).map((o) => (o.agreedPricePerKg - o.mandiRefAtOrder) / o.mandiRefAtOrder);
  const hours = accepted.filter((o) => o.listingCreatedAt).map((o) => (new Date(o.acceptedAt) - new Date(o.listingCreatedAt)) / 3600000).sort((a, b) => a - b);
  const ended = await Listing.find({ $or: [{ availableUntil: { $lt: new Date() } }, { status: { $in: ['sold_out', 'closed'] } }] }).select('quantityKg quantityAvailable status').lean();
  const unsold = ended.filter((l) => l.quantityAvailable === l.quantityKg && l.status !== 'closed');
  const r1 = (v) => (v === null ? null : Math.round(v * 10) / 10);

  res.json({
    users: { total: usersTotal, byRole, byStatus: byUserStatus },
    listings: { total: listingsTotal, byStatus: byListingStatus },
    orders: { total: ordersTotal, byStatus: byOrderStatus, disputesOpen: await Order.countDocuments({ 'dispute.status': 'open' }) },
    tradeValue: Math.round(trade?.value || 0),
    kgTraded: Math.round(trade?.kg || 0),
    outcomes: {
      avgPremiumVsMandiPct: premiums.length ? r1((premiums.reduce((s, x) => s + x, 0) / premiums.length) * 100) : null,
      medianHoursListingToAccept: hours.length ? r1(hours[Math.floor(hours.length / 2)]) : null,
      expiredUnsoldPct: ended.length ? r1((unsold.length / ended.length) * 100) : null,
      activeFarmers: new Set(accepted.map((o) => String(o.farmer))).size,
      activeBuyers: new Set(accepted.map((o) => String(o.buyer))).size,
    },
  });
});

router.get('/users', async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = String(req.query.status);
  if (req.query.role) filter.role = String(req.query.role);
  const users = await User.find(filter).sort({ createdAt: -1 }).limit(500);
  res.json({ users: users.map((u) => u.toSelf()) });
});

router.post('/users/:id/status', async (req, res) => {
  const { status, note } = parse(z.object({ status: z.enum(['verified', 'rejected', 'blocked', 'pending']), note: z.string().max(200).optional() }), req.body);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'User not found');
  const u = await User.findById(req.params.id);
  if (!u) throw new HttpError(404, 'User not found');
  if (u.role === 'admin') throw new HttpError(400, 'Cannot change an admin');
  u.status = status;
  u.statusNote = note || '';
  if (status === 'verified') u.verifiedAt = new Date();
  await u.save();
  await notify(u._id, {
    type: 'account',
    title: status === 'verified' ? 'Profile verified' : `Profile ${status}`,
    body: status === 'verified' ? 'You can now trade on Farm-to-Buyer.' : note || 'Contact the admin for details.',
    link: '/',
  });
  res.json({ user: u.toSelf() });
});

router.get('/disputes', async (req, res) => {
  const orders = await Order.find({ 'dispute.status': 'open' }).sort({ updatedAt: -1 });
  res.json({ orders: await Promise.all(orders.map((o) => present(o, req.user))) });
});

router.post('/orders/:id/resolve', async (req, res) => {
  const { resolution } = parse(z.object({ resolution: z.string().trim().min(3).max(300) }), req.body);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Order not found');
  const o = await Order.findOneAndUpdate(
    { _id: req.params.id, 'dispute.status': 'open' },
    { $set: { 'dispute.status': 'resolved', 'dispute.resolution': resolution, 'dispute.resolvedAt': new Date() }, $push: { history: { status: 'resolved', by: 'admin', note: resolution } } },
    { new: true },
  );
  if (!o) throw new HttpError(404, 'No open dispute on this order');
  await Promise.all([o.buyer, o.farmer].map((uid) => notify(uid, { type: 'dispute', title: 'Dispute resolved', body: resolution, link: `/orders/${o._id}` })));
  res.json({ order: await present(o, req.user) });
});

// Manually pull today's mandi prices from data.gov.in.
router.post('/mandi/sync', async (_req, res) => {
  res.json(await syncMandiPrices());
});

module.exports = router;
