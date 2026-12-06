const express = require('express');
const multer = require('multer');
const mongoose = require('mongoose');
const env = require('../config/env');
const { CROPS } = require('../config/constants');
const { Notification, User, Rating, MandiPrice } = require('../models');
const { requireAuth } = require('../middleware/auth');
const { HttpError } = require('../utils/http');
const { latestReference, history } = require('../services/mandi');
const { uploadBuffer } = require('../services/media');
const { getRedis } = require('../config/redis');

const router = express.Router();

router.get('/meta', (_req, res) => {
  res.json({ crops: CROPS.map(({ agmark, ...c }) => c), stripe: true, otpProvider: env.OTP_PROVIDER });
});

router.get('/health', async (_req, res) => {
  let redis = 'down';
  try {
    redis = (await getRedis().ping()) === 'PONG' ? 'up' : 'down';
  } catch { /* reported below */ }
  const db = mongoose.connection.readyState === 1 ? 'up' : 'down';
  res.status(db === 'up' && redis === 'up' ? 200 : 503).json({ ok: db === 'up' && redis === 'up', db, redis, time: new Date().toISOString() });
});

// FR8: latest mandi reference per crop, or one crop's 30-day trend.
router.get('/mandi', async (req, res) => {
  if (req.query.crop) {
    const crop = String(req.query.crop);
    if (!CROPS.some((c) => c.key === crop)) throw new HttpError(400, 'Unknown crop');
    return res.json({ reference: await latestReference(crop), history: await history(crop, 30) });
  }
  const refs = await Promise.all(CROPS.map((c) => latestReference(c.key)));
  const last = await MandiPrice.findOne().sort({ updatedAt: -1 }).select('updatedAt').lean();
  res.json({ prices: refs.filter(Boolean).map(({ markets, ...r }) => r), lastSyncedAt: last?.updatedAt || null });
});

// Photo upload to Cloudinary (FR3). Max 3 MB, images only.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, /^image\/(jpeg|png|webp)$/.test(file.mimetype)),
});
router.post('/uploads/image', requireAuth('farmer'), upload.single('image'), async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Choose a JPG, PNG or WEBP image under 3 MB');
  res.status(201).json(await uploadBuffer(req.file.buffer));
});

router.get('/notifications', requireAuth(), async (req, res) => {
  const items = await Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(50).lean();
  res.json({ notifications: items, unread: await Notification.countDocuments({ user: req.user._id, read: false }) });
});

router.post('/notifications/read-all', requireAuth(), async (req, res) => {
  await Notification.updateMany({ user: req.user._id, read: false }, { read: true });
  res.json({ ok: true });
});

router.get('/users/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'User not found');
  const u = await User.findById(req.params.id);
  if (!u) throw new HttpError(404, 'User not found');
  const ratings = await Rating.find({ ratee: u._id }).sort({ createdAt: -1 }).limit(20).lean();
  res.json({ user: u.toPublic(), ratings });
});

module.exports = router;
