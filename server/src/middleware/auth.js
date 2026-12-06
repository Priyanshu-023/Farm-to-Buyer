const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { User } = require('../models');
const { HttpError } = require('../utils/http');

const signToken = (user) => jwt.sign({ sub: String(user._id), role: user.role }, env.JWT_SECRET, { expiresIn: '7d' });
const signRegisterToken = (phone) => jwt.sign({ phone, purpose: 'register' }, env.JWT_SECRET, { expiresIn: '30m' });

function verifyToken(token) {
  try {
    return jwt.verify(token, env.JWT_SECRET);
  } catch {
    throw new HttpError(401, 'Session expired, please log in again');
  }
}

async function loadUser(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) return null;
  const payload = verifyToken(h.slice(7));
  if (!payload.sub) return null;
  const user = await User.findById(payload.sub);
  if (!user || user.status === 'blocked') throw new HttpError(401, 'Account not available');
  return user;
}

// Public pages still work with an expired or invalid token: the visitor is treated as logged out.
const optionalAuth = async (req, _res, next) => {
  try {
    req.user = await loadUser(req);
  } catch {
    req.user = null;
  }
  next();
};

const requireAuth = (...roles) => async (req, _res, next) => {
  req.user = await loadUser(req);
  if (!req.user) throw new HttpError(401, 'Please log in');
  if (roles.length && !roles.includes(req.user.role)) throw new HttpError(403, 'Not allowed for your role');
  next();
};

// Trading needs an admin-verified profile (FR2).
function requireVerified(req) {
  if (req.user.role !== 'admin' && req.user.status !== 'verified') throw new HttpError(403, 'Your profile is waiting for admin verification');
}

module.exports = { signToken, signRegisterToken, verifyToken, optionalAuth, requireAuth, requireVerified };
