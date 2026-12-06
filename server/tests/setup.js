// Test helpers: an in-memory MongoDB replica set (transactions need one), mocked Redis, and mocked
// Stripe / Cloudinary so tests never call paid services. OTP runs in console mode.
process.env.NODE_ENV = 'test';
process.env.ADMIN_PHONES = '9999999999';
process.env.OTP_PROVIDER = 'console';

const { MongoMemoryReplSet } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const request = require('supertest');

jest.mock('../src/services/payments', () => ({
  createCheckout: jest.fn(async (order) => ({ id: 'cs_test_123', url: `https://checkout.stripe.com/c/pay/cs_test_123#${order._id}` })),
  retrieveSession: jest.fn(),
  constructEvent: jest.fn(),
  stripe: {},
}));
jest.mock('../src/services/media', () => ({
  uploadBuffer: jest.fn(async () => ({ url: 'https://res.cloudinary.com/test/image/upload/v1/farm-to-buyer/listings/x.jpg', publicId: 'farm-to-buyer/listings/x' })),
  deleteImage: jest.fn(),
  cloudinary: {},
}));

let replset;

async function startDb() {
  replset = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(replset.getUri(), { dbName: 'ftb_test' });
  const models = require('../src/models');
  await Promise.all(Object.values(models).map((m) => m.syncIndexes()));
}

async function stopDb() {
  await mongoose.disconnect();
  await replset?.stop();
}

async function resetDb() {
  const { collections } = mongoose.connection;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
  await require('../src/config/redis').getRedis().flushall();
}

async function login(app, phone) {
  const r1 = await request(app).post('/api/auth/otp/request').send({ phone });
  const r2 = await request(app).post('/api/auth/otp/verify').send({ phone, code: r1.body._testCode });
  return r2.body.token;
}

module.exports = { startDb, stopDb, resetDb, login };
