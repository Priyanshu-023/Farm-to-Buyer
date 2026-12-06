// npm run check:env -> tests every key in .env against the real service and prints what works.
const env = require('../src/config/env');
const { mongoose } = require('../src/config/db');

const results = [];
const check = async (name, fn) => {
  try {
    const info = await fn();
    results.push(`  ✅ ${name}${info ? ` — ${info}` : ''}`);
  } catch (e) {
    results.push(`  ❌ ${name} — ${e.message}`);
  }
};

(async () => {
  await check('MongoDB Atlas', async () => {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
    const r = await mongoose.connection.db.admin().ping();
    return r.ok ? `connected to "${mongoose.connection.name}"` : 'ping failed';
  });
  await check('Redis', async () => {
    const Redis = require('ioredis');
    const r = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1, lazyConnect: true });
    await r.connect();
    const pong = await r.ping();
    r.disconnect();
    return pong;
  });
  await check('Cloudinary', async () => {
    const { cloudinary } = require('../src/services/media');
    const r = await cloudinary.api.ping();
    return r.status;
  });
  await check('Stripe', async () => {
    const { stripe } = require('../src/services/payments');
    const acct = await stripe.balance.retrieve();
    return `${env.STRIPE_SECRET_KEY.startsWith('sk_test_') ? 'test mode' : 'LIVE MODE (use sk_test_ for the project!)'}, ${acct.available.length} balance currencies`;
  });
  await check(`OTP (${env.OTP_PROVIDER})`, async () => {
    if (env.OTP_PROVIDER === 'console') return 'codes print in the server terminal';
    if (env.MC_AUTH_TOKEN) return 'auth token set (send a test OTP from the login page)';
    const url = new URL('https://cpaas.messagecentral.com/auth/v1/authentication/token');
    url.searchParams.set('customerId', env.MC_CUSTOMER_ID);
    url.searchParams.set('key', Buffer.from(env.MC_PASSWORD).toString('base64'));
    url.searchParams.set('scope', 'NEW');
    url.searchParams.set('country', '91');
    if (env.MC_EMAIL) url.searchParams.set('email', env.MC_EMAIL);
    const r = await fetch(url);
    const j = await r.json();
    if (!j.token) throw new Error(`token not returned (${JSON.stringify(j).slice(0, 120)})`);
    return 'token generated';
  });
  await check('data.gov.in mandi prices', async () => {
    if (!env.DATA_GOV_IN_API_KEY) throw new Error('DATA_GOV_IN_API_KEY not set');
    const url = `https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070?api-key=${env.DATA_GOV_IN_API_KEY}&format=json&limit=1&filters[state.keyword]=${encodeURIComponent(env.MANDI_STATE)}`;
    const r = await fetch(url);
    const j = await r.json();
    if (!r.ok) throw new Error(j.message || `HTTP ${r.status}`);
    return `${j.total ?? '?'} price rows available for ${env.MANDI_STATE} today`;
  });
  console.log('\nFarm-to-Buyer service check\n');
  console.log(results.join('\n'));
  console.log('');
  await mongoose.disconnect().catch(() => {});
  process.exit(results.some((r) => r.includes('❌')) ? 1 : 0);
})();
