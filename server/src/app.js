const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const { rateLimit } = require('express-rate-limit');
const multer = require('multer');
const env = require('./config/env');
const { HttpError } = require('./utils/http');
const payments = require('./routes/payments');

const app = express();
app.set('trust proxy', 1);

const origins = env.CLIENT_URL.split(',').map((s) => s.trim());
app.use(helmet());
app.use(cors({ origin: origins, credentials: true }));
app.use(compression());
if (!env.isTest) app.use(morgan(env.isProd ? 'combined' : 'dev'));

// Stripe needs the raw body to check the webhook signature, so this route comes before express.json().
app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), payments.webhook);

app.use(express.json({ limit: '200kb' }));

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: 'draft-7', legacyHeaders: false });
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 40, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many login attempts, try again later' } });
if (!env.isTest) {
  app.use('/api', limiter);
  app.use('/api/auth/otp', authLimiter);
}

app.use('/api/auth', require('./routes/auth'));
app.use('/api/listings', require('./routes/listings'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/demands', require('./routes/demands'));
app.use('/api/payments', payments);
app.use('/api/admin', require('./routes/admin'));
app.use('/api', require('./routes/misc'));

app.get('/', (_req, res) => res.json({ name: 'Farm-to-Buyer API', health: '/api/health' }));
app.use((_req, _res, next) => next(new HttpError(404, 'Route not found')));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  let status = err.status || 500;
  let message = err.message;
  if (err instanceof multer.MulterError) { status = 400; message = err.code === 'LIMIT_FILE_SIZE' ? 'Image must be under 3 MB' : err.message; }
  if (err.name === 'ValidationError') { status = 400; message = Object.values(err.errors).map((e) => e.message).join('; '); }
  if (err.name === 'CastError') { status = 404; message = 'Not found'; }
  if (err.type === 'StripeInvalidRequestError') { status = 400; }
  if (status >= 500) {
    console.error(err);
    if (!err.status) message = 'Something went wrong, please try again';
  }
  res.status(status).json({ error: message });
});

module.exports = app;
