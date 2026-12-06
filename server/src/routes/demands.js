// FR7: buyers post demand before harvest; verified farmers inside the radius are notified.
const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');
const { Demand, User } = require('../models');
const { CROPS, CROP_KEYS } = require('../config/constants');
const { requireAuth, requireVerified } = require('../middleware/auth');
const { parse, approx, haversineM, startOfToday, HttpError } = require('../utils/http');
const { notify } = require('../services/notifier');

const router = express.Router();
const cropName = (k) => CROPS.find((c) => c.key === k)?.en || k;

async function present(demands, viewer) {
  await Demand.populate(demands, [{ path: 'buyer' }, { path: 'responses.farmer' }]);
  return demands.map((d) => {
    const o = d.toObject();
    const own = String(d.buyer._id) === String(viewer._id) || viewer.role === 'admin';
    const mine = d.responses.find((r) => String(r.farmer?._id) === String(viewer._id));
    return {
      ...o,
      location: undefined,
      approxLocation: { type: 'Point', coordinates: approx(d.location.coordinates) },
      distanceKm: viewer.location ? Math.round(haversineM(viewer.location.coordinates, d.location.coordinates) / 100) / 10 : undefined,
      buyer: d.buyer.toPublic(),
      responses: own ? d.responses.map((r) => ({ ...r.toObject(), farmer: r.farmer?.toPublic() })) : undefined,
      responseCount: d.responses.length,
      myResponse: mine ? { pricePerKg: mine.pricePerKg, quantityKg: mine.quantityKg, message: mine.message, at: mine.at } : null,
    };
  });
}

const createSchema = z.object({
  crop: z.enum(CROP_KEYS),
  quantityKg: z.coerce.number().positive().max(100000),
  neededBy: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  maxPricePerKg: z.coerce.number().positive().max(1000).optional(),
  radiusKm: z.coerce.number().min(1).max(100).default(25),
  note: z.string().trim().max(300).optional().default(''),
});

router.post('/', requireAuth('buyer'), async (req, res) => {
  requireVerified(req);
  const d = parse(createSchema, req.body);
  const neededBy = new Date(`${d.neededBy}T23:59:59`);
  if (neededBy < startOfToday()) throw new HttpError(400, 'Needed-by date is in the past');
  if (!req.user.location) throw new HttpError(400, 'Set your location in your profile first');
  const demand = await Demand.create({ ...d, neededBy, buyer: req.user._id, location: { type: 'Point', coordinates: [...req.user.location.coordinates] } });

  const farmers = await User.find({
    role: 'farmer',
    status: 'verified',
    location: { $nearSphere: { $geometry: { type: 'Point', coordinates: [...req.user.location.coordinates] }, $maxDistance: d.radiusKm * 1000 } },
  });
  await Promise.all(farmers.map((f) => notify(f._id, {
    type: 'demand',
    title: 'New demand near you',
    body: `${req.user.businessName || req.user.name} needs ${d.quantityKg} kg ${cropName(d.crop)} by ${d.neededBy} (${Math.round(haversineM(req.user.location.coordinates, f.location.coordinates) / 1000)} km away)`,
    link: '/farmer/demands',
  })));
  const [view] = await present([demand], req.user);
  res.status(201).json({ demand: view, notifiedFarmers: farmers.length });
});

router.get('/mine', requireAuth('buyer'), async (req, res) => {
  const rows = await Demand.find({ buyer: req.user._id }).sort({ createdAt: -1 });
  res.json({ demands: await present(rows, req.user) });
});

// Farmers see open demands whose radius reaches their farm.
router.get('/nearby', requireAuth('farmer'), async (req, res) => {
  if (!req.user.location) return res.json({ demands: [] });
  const rows = await Demand.aggregate([
    { $geoNear: { near: { type: 'Point', coordinates: [...req.user.location.coordinates] }, distanceField: 'distanceM', maxDistance: 100000, spherical: true, query: { status: 'open', neededBy: { $gte: startOfToday() } } } },
    { $match: { $expr: { $lte: ['$distanceM', { $multiply: ['$radiusKm', 1000] }] } } },
    { $project: { _id: 1 } },
  ]);
  const docs = await Demand.find({ _id: { $in: rows.map((r) => r._id) } }).sort({ createdAt: -1 });
  res.json({ demands: await present(docs, req.user) });
});

router.post('/:id/respond', requireAuth('farmer'), async (req, res) => {
  requireVerified(req);
  const r = parse(z.object({ pricePerKg: z.coerce.number().positive().max(1000), quantityKg: z.coerce.number().positive(), message: z.string().trim().max(300).optional().default('') }), req.body);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Demand not found');
  const updated = await Demand.findOneAndUpdate(
    { _id: req.params.id, status: 'open', 'responses.farmer': { $ne: req.user._id } },
    { $push: { responses: { farmer: req.user._id, ...r } } },
    { new: true },
  );
  if (!updated) {
    const exists = await Demand.findById(req.params.id);
    if (!exists || exists.status !== 'open') throw new HttpError(404, 'This demand is closed');
    throw new HttpError(409, 'You already responded');
  }
  await notify(updated.buyer, {
    type: 'demand',
    title: 'A farmer can supply your demand',
    body: `${req.user.name} (${req.user.village || req.user.district || ''}) offers ${r.quantityKg} kg ${cropName(updated.crop)} at Rs ${r.pricePerKg}/kg`,
    link: '/buyer/demands',
  });
  const [view] = await present([updated], req.user);
  res.json({ demand: view });
});

router.post('/:id/close', requireAuth('buyer'), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Demand not found');
  const d = await Demand.findOneAndUpdate({ _id: req.params.id, buyer: req.user._id }, { status: 'closed' }, { new: true });
  if (!d) throw new HttpError(404, 'Demand not found');
  const [view] = await present([d], req.user);
  res.json({ demand: view });
});

module.exports = router;
