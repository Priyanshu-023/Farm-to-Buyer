const express = require('express');
const { z } = require('zod');
const env = require('../config/env');
const { User } = require('../models');
const { sendOtp, verifyOtp } = require('../services/otp');
const { signToken, signRegisterToken, verifyToken, requireAuth } = require('../middleware/auth');
const { parse, point, HttpError } = require('../utils/http');

const router = express.Router();
const phone = z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number');

router.post('/otp/request', async (req, res) => {
  const body = parse(z.object({ phone }), req.body);
  res.json(await sendOtp(body.phone));
});

router.post('/otp/verify', async (req, res) => {
  const body = parse(z.object({ phone, code: z.string().regex(/^\d{4,6}$/, 'Enter the OTP') }), req.body);
  await verifyOtp(body.phone, body.code);
  let user = await User.findOne({ phone: body.phone });

  // Numbers listed in ADMIN_PHONES become admins on first login.
  if (!user && env.adminPhones.includes(body.phone)) {
    user = await User.create({ phone: body.phone, name: 'Platform Admin', role: 'admin', status: 'verified', verifiedAt: new Date() });
  }
  if (!user) return res.json({ isNew: true, registrationToken: signRegisterToken(body.phone) });
  if (user.status === 'blocked') throw new HttpError(403, 'This account is blocked. Contact the admin.');
  user.lastLoginAt = new Date();
  await user.save();
  res.json({ isNew: false, token: signToken(user), user: user.toSelf() });
});

const registerSchema = z.object({
  registrationToken: z.string(),
  name: z.string().trim().min(2).max(60),
  role: z.enum(['farmer', 'buyer']),
  businessName: z.string().trim().max(80).optional().default(''),
  village: z.string().trim().max(60).optional().default(''),
  district: z.string().trim().max(60).optional().default(''),
  address: z.string().trim().max(200).optional().default(''),
  lng: z.coerce.number().min(68).max(98),
  lat: z.coerce.number().min(6).max(37),
  language: z.enum(['en', 'hi']).optional().default('en'),
});

router.post('/register', async (req, res) => {
  const d = parse(registerSchema, req.body);
  const payload = verifyToken(d.registrationToken);
  if (payload.purpose !== 'register') throw new HttpError(400, 'Invalid registration token');
  if (await User.exists({ phone: payload.phone })) throw new HttpError(409, 'Account already exists, please log in');
  const user = await User.create({
    phone: payload.phone, name: d.name, role: d.role, status: 'pending', businessName: d.businessName,
    village: d.village, district: d.district, address: d.address, location: point(d.lng, d.lat), language: d.language,
    lastLoginAt: new Date(),
  });
  res.status(201).json({ token: signToken(user), user: user.toSelf() });
});

router.get('/me', requireAuth(), (req, res) => res.json({ user: req.user.toSelf() }));

const updateSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  businessName: z.string().trim().max(80).optional(),
  village: z.string().trim().max(60).optional(),
  district: z.string().trim().max(60).optional(),
  address: z.string().trim().max(200).optional(),
  language: z.enum(['en', 'hi']).optional(),
  lng: z.coerce.number().min(68).max(98).optional(),
  lat: z.coerce.number().min(6).max(37).optional(),
});

router.patch('/me', requireAuth(), async (req, res) => {
  const { lng, lat, ...rest } = parse(updateSchema, req.body);
  Object.assign(req.user, rest);
  if (lng !== undefined && lat !== undefined) req.user.location = point(lng, lat);
  await req.user.save();
  res.json({ user: req.user.toSelf() });
});

module.exports = router;
