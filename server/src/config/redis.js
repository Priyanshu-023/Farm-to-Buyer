// Redis (Upstash or local). Used for OTP storage, OTP rate limits and caching mandi prices.
const Redis = require('ioredis');
const env = require('./env');

let client = null;

function getRedis() {
  if (client) return client;
  if (env.isTest) {
    const RedisMock = require('ioredis-mock');
    client = new RedisMock();
    return client;
  }
  client = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    // Upstash uses TLS (rediss://); ioredis enables TLS automatically for rediss URLs.
  });
  client.on('ready', () => console.log('[redis] connected'));
  client.on('error', (e) => console.error('[redis] error:', e.message));
  return client;
}

module.exports = { getRedis };
