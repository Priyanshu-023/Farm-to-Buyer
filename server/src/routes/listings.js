const express = require('express');
const { z } = require('zod');
const { Listing } = require('../models');
const { CROP_KEYS } = require('../config/constants');
const { optionalAuth, requireAuth, requireVerified } = require('../middleware/auth');
const { parse, point, approx, startOfToday, haversineM, HttpError } = require('../utils/http');
const { latestReference, priceSuggestion } = require('../services/mandi');

const router = express.Router();
const BENNETT = [77.5843, 28.4507]; // default search centre for visitors: Bennett University, Greater Noida

// Public view: approximate location only (NFR7), farmer's public profile, mandi reference (FR8).
async function present(listings, viewer, distances = {}) {
  const refs = {};
  for (const crop of new Set(listings.map((l) => l.crop))) refs[crop] = await latestReference(crop);
  return listings.map((doc) => {
    const l = doc.toObject ? doc.toObject({ virtuals: true }) : doc;
    const farmerDoc = doc.farmer && doc.farmer.toPublic ? doc.farmer : null;
    const ref = refs[l.crop];
    const show = ref && !ref.stale;
    const isOwner = viewer && String(viewer._id) === String(farmerDoc?._id || l.farmer);
    const dist = distances[String(l._id)] ?? (viewer?.location ? haversineM(viewer.location.coordinates, l.location.coordinates) : undefined);
    return {
      ...l,
      farmer: farmerDoc ? farmerDoc.toPublic() : l.farmer,
      location: isOwner || viewer?.role === 'admin' ? l.location : undefined,
      approxLocation: { type: 'Point', coordinates: approx(l.location.coordinates) },
      distanceKm: dist !== undefined ? Math.round(dist / 100) / 10 : undefined,
      mandiRef: show ? { modalPrice: ref.modalPrice, date: ref.date, source: ref.source, scope: ref.scope } : null,
      priceVsMandiPct: show ? Math.round(((l.pricePerKg - ref.modalPrice) / ref.modalPrice) * 100) : null,
    };
  });
}

const searchSchema = z.object({
  lat: z.coerce.number().min(6).max(37).optional(),
  lng: z.coerce.number().min(68).max(98).optional(),
  radiusKm: z.coerce.number().min(1).max(100).default(25),
  crop: z.enum(CROP_KEYS).optional(),
  maxPrice: z.coerce.number().positive().optional(),
  sort: z.enum(['distance', 'price', 'fresh']).default('distance'),
  limit: z.coerce.number().min(1).max(200).default(100),
});

// FR4: radius search with MongoDB $geoNear on the 2dsphere index.
router.get('/', optionalAuth, async (req, res) => {
  const q = parse(searchSchema, req.query);
  const center = q.lat !== undefined && q.lng !== undefined ? [q.lng, q.lat] : req.user?.location?.coordinates || BENNETT;
  const match = { status: 'active', quantityAvailable: { $gt: 0 }, availableUntil: { $gte: startOfToday() } };
  if (q.crop) match.crop = q.crop;
  if (q.maxPrice) match.pricePerKg = { $lte: q.maxPrice };

  const started = Date.now();
  const rows = await Listing.aggregate([
    { $geoNear: { near: { type: 'Point', coordinates: [...center].map(Number) }, distanceField: 'distanceM', maxDistance: q.radiusKm * 1000, query: match, spherical: true } },
    { $sort: q.sort === 'price' ? { pricePerKg: 1 } : q.sort === 'fresh' ? { harvestDate: -1 } : { distanceM: 1 } },
    { $limit: q.limit },
    { $project: { _id: 1, distanceM: 1 } },
  ]);
  const queryMs = Date.now() - started;
  const distances = Object.fromEntries(rows.map((r) => [String(r._id), r.distanceM]));
  const docs = await Listing.find({ _id: { $in: rows.map((r) => r._id) } }).populate('farmer');
  const order = new Map(rows.map((r, i) => [String(r._id), i]));
  docs.sort((a, b) => order.get(String(a._id)) - order.get(String(b._id)));
  res.json({ center, radiusKm: q.radiusKm, count: docs.length, queryMs, listings: await present(docs, req.user, distances) });
});

router.get('/mine', requireAuth('farmer'), async (req, res) => {
  const docs = await Listing.find({ farmer: req.user._id }).sort({ createdAt: -1 }).populate('farmer');
  res.json({ listings: await present(docs, req.user) });
});

router.get('/price-suggestion', requireAuth(), async (req, res) => {
  const { crop } = parse(z.object({ crop: z.enum(CROP_KEYS) }), req.query);
  res.json({ suggestion: await priceSuggestion(crop), reference: await latestReference(crop) });
});

router.get('/:id', optionalAuth, async (req, res) => {
  const doc = await Listing.findById(req.params.id).populate('farmer');
  if (!doc) throw new HttpError(404, 'Listing not found');
  const [view] = await present([doc], req.user);
  res.json({ listing: view });
});

const photo = z.object({ url: z.string().url().startsWith('https://res.cloudinary.com/'), publicId: z.string().optional() });
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const createSchema = z.object({
  crop: z.enum(CROP_KEYS),
  variety: z.string().trim().max(40).optional().default(''),
  grade: z.enum(['A', 'B', 'C']).default('A'),
  quantityKg: z.coerce.number().positive().max(100000),
  minOrderKg: z.coerce.number().positive().default(10),
  pricePerKg: z.coerce.number().positive().max(1000),
  harvestDate: dateStr,
  availableUntil: dateStr,
  description: z.string().trim().max(500).optional().default(''),
  photos: z.array(photo).max(3).default([]),
  lng: z.coerce.number().min(68).max(98).optional(),
  lat: z.coerce.number().min(6).max(37).optional(),
});

// FR3: farmer creates a listing (photos already uploaded to Cloudinary via /api/uploads).
router.post('/', requireAuth('farmer'), async (req, res) => {
  requireVerified(req);
  const d = parse(createSchema, req.body);
  if (d.minOrderKg > d.quantityKg) throw new HttpError(400, 'Minimum order cannot be more than total quantity');
  if (d.availableUntil < d.harvestDate) throw new HttpError(400, 'Available-until date must be on or after harvest date');
  const location = d.lng !== undefined && d.lat !== undefined ? point(d.lng, d.lat) : req.user.location;
  if (!location) throw new HttpError(400, 'Set your farm location in your profile first');
  const doc = await Listing.create({
    farmer: req.user._id, crop: d.crop, variety: d.variety, grade: d.grade, quantityKg: d.quantityKg,
    quantityAvailable: d.quantityKg, minOrderKg: d.minOrderKg, pricePerKg: d.pricePerKg,
    harvestDate: new Date(d.harvestDate), availableUntil: new Date(`${d.availableUntil}T23:59:59`),
    description: d.description, photos: d.photos, location, village: req.user.village, district: req.user.district,
  });
  await doc.populate('farmer');
  const [view] = await present([doc], req.user);
  res.status(201).json({ listing: view });
});

const updateSchema = z.object({
  pricePerKg: z.coerce.number().positive().max(1000).optional(),
  quantityAvailable: z.coerce.number().min(0).max(100000).optional(),
  availableUntil: dateStr.optional(),
  description: z.string().trim().max(500).optional(),
  status: z.enum(['active', 'paused', 'closed']).optional(),
});

router.patch('/:id', requireAuth('farmer', 'admin'), async (req, res) => {
  const doc = await Listing.findById(req.params.id).populate('farmer');
  if (!doc) throw new HttpError(404, 'Listing not found');
  if (req.user.role !== 'admin' && String(doc.farmer._id) !== String(req.user._id)) throw new HttpError(403, 'Not your listing');
  const p = parse(updateSchema, req.body);
  if (p.pricePerKg !== undefined) doc.pricePerKg = p.pricePerKg;
  if (p.description !== undefined) doc.description = p.description;
  if (p.availableUntil) doc.availableUntil = new Date(`${p.availableUntil}T23:59:59`);
  if (p.quantityAvailable !== undefined) {
    doc.quantityAvailable = p.quantityAvailable;
    if (p.quantityAvailable > doc.quantityKg) doc.quantityKg = p.quantityAvailable;
    if (p.quantityAvailable === 0) doc.status = 'sold_out';
    else if (doc.status === 'sold_out') doc.status = 'active';
  }
  if (p.status) doc.status = p.status;
  await doc.save();
  const [view] = await present([doc], req.user);
  res.json({ listing: view });
});

module.exports = router;
