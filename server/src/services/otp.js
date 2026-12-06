// Phone OTP login (FR1, NFR4).
// verifynow: Message Central VerifyNow generates, sends and checks the SMS code.
// console:   the server generates the code and prints it in its own terminal (local development only).
// Redis keeps the pending verification and enforces rate limits for both providers.
const crypto = require('crypto');
const env = require('../config/env');
const { getRedis } = require('../config/redis');
const { HttpError } = require('../utils/http');

const BASE = 'https://cpaas.messagecentral.com';
const TTL_SEC = 300; // a code is valid for 5 minutes
const MAX_SENDS = 5; // per phone per 10 minutes
const SEND_WINDOW_SEC = 600;
const MAX_ATTEMPTS = 5;

const key = (phone) => `otp:${phone}`;
const sendsKey = (phone) => `otp:sends:${phone}`;
const hash = (phone, code) => crypto.createHmac('sha256', env.JWT_SECRET).update(`${phone}:${code}`).digest('hex');

async function mcToken(force = false) {
  if (env.MC_AUTH_TOKEN && !force) return env.MC_AUTH_TOKEN;
  const redis = getRedis();
  if (!force) {
    const cached = await redis.get('mc:token');
    if (cached) return cached;
  }
  if (!env.MC_PASSWORD) return env.MC_AUTH_TOKEN;
  const url = new URL(`${BASE}/auth/v1/authentication/token`);
  url.searchParams.set('customerId', env.MC_CUSTOMER_ID);
  url.searchParams.set('key', Buffer.from(env.MC_PASSWORD).toString('base64'));
  url.searchParams.set('scope', 'NEW');
  url.searchParams.set('country', '91');
  if (env.MC_EMAIL) url.searchParams.set('email', env.MC_EMAIL);
  const r = await fetch(url, { headers: { accept: '*/*' }, signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => ({}));
  if (!j.token) throw new HttpError(502, 'SMS service login failed. Check MC_CUSTOMER_ID / MC_PASSWORD.');
  await redis.set('mc:token', j.token, 'EX', 6 * 3600);
  return j.token;
}

async function mcCall(path, params, retried = false) {
  const url = new URL(`${BASE}${path}`);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  const method = path.endsWith('/send') ? 'POST' : 'GET';
  const r = await fetch(url, { method, headers: { authToken: await mcToken(retried) }, signal: AbortSignal.timeout(10000) });
  if (r.status === 401 && !retried && env.MC_PASSWORD) return mcCall(path, params, true);
  const j = await r.json().catch(() => ({}));
  return { httpStatus: r.status, ...j };
}

async function checkSendLimit(phone) {
  const redis = getRedis();
  const n = await redis.incr(sendsKey(phone));
  if (n === 1) await redis.expire(sendsKey(phone), SEND_WINDOW_SEC);
  if (n > MAX_SENDS) throw new HttpError(429, 'Too many OTP requests. Please try again in 10 minutes.');
}

async function sendOtp(phone) {
  await checkSendLimit(phone);
  const redis = getRedis();

  if (env.OTP_PROVIDER === 'console') {
    const code = String(crypto.randomInt(100000, 1000000));
    await redis.set(key(phone), JSON.stringify({ provider: 'console', codeHash: hash(phone, code), attempts: 0 }), 'EX', TTL_SEC);
    if (!env.isTest) console.log(`\n  [otp] Code for ${phone}: ${code}  (OTP_PROVIDER=console, local development only)\n`);
    return { sent: true, ...(env.isTest ? { _testCode: code } : {}) };
  }

  const res = await mcCall('/verification/v3/send', {
    countryCode: '91', customerId: env.MC_CUSTOMER_ID, flowType: 'SMS', mobileNumber: phone, otpLength: '6',
  });
  const verificationId = res?.data?.verificationId;
  if (!verificationId) {
    // 506 = a code was already sent recently and is still valid
    if (String(res.responseCode) === '506') throw new HttpError(429, 'An OTP was just sent. Please wait a minute before asking again.');
    console.error('[otp] VerifyNow send failed:', res.responseCode, res.message);
    throw new HttpError(502, 'Could not send the OTP right now. Please try again.');
  }
  await redis.set(key(phone), JSON.stringify({ provider: 'verifynow', verificationId: String(verificationId), attempts: 0 }), 'EX', TTL_SEC);
  return { sent: true };
}

async function verifyOtp(phone, code) {
  const redis = getRedis();
  const raw = await redis.get(key(phone));
  if (!raw) throw new HttpError(400, 'OTP expired. Please request a new one.');
  const state = JSON.parse(raw);
  if (state.attempts >= MAX_ATTEMPTS) throw new HttpError(429, 'Too many wrong attempts. Please request a new OTP.');

  let ok = false;
  if (state.provider === 'console') {
    ok = state.codeHash === hash(phone, code);
  } else {
    const res = await mcCall('/verification/v3/validateOtp', {
      countryCode: '91', mobileNumber: phone, verificationId: state.verificationId, customerId: env.MC_CUSTOMER_ID, code,
    });
    ok = String(res.responseCode) === '200' && res?.data?.verificationStatus === 'VERIFICATION_COMPLETED';
    if (!ok && ['705', '800'].includes(String(res.responseCode))) {
      await redis.del(key(phone));
      throw new HttpError(400, 'OTP expired. Please request a new one.');
    }
  }

  if (!ok) {
    state.attempts += 1;
    const ttl = await redis.ttl(key(phone));
    await redis.set(key(phone), JSON.stringify(state), 'EX', Math.max(ttl, 1));
    throw new HttpError(400, 'Wrong OTP');
  }
  await redis.del(key(phone));
  return true;
}

module.exports = { sendOtp, verifyOtp };
