// Loads and validates environment variables once at startup.
// A missing required key stops the server with a clear message instead of failing later.
const path = require('path');
const { z } = require('zod');

const isTest = process.env.NODE_ENV === 'test';

// Tests never read server/.env, so they can't reach real services (SMS, payments) with real keys.
if (!isTest) require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env'), quiet: true });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(5050),
  CLIENT_URL: z.string().url().default('http://localhost:5173'),

  MONGODB_URI: z.string().min(1, 'MongoDB Atlas connection string'),
  REDIS_URL: z.string().min(1, 'Redis URL (Upstash: rediss://...)'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),

  // OTP delivery: verifynow sends a real SMS via Message Central; console prints the code in the server terminal (local development only).
  OTP_PROVIDER: z.enum(['verifynow', 'console']).default('verifynow'),
  MC_CUSTOMER_ID: z.string().optional().default(''),
  MC_AUTH_TOKEN: z.string().optional().default(''),
  MC_PASSWORD: z.string().optional().default(''),
  MC_EMAIL: z.string().optional().default(''),

  CLOUDINARY_CLOUD_NAME: z.string().min(1, 'Cloudinary cloud name'),
  CLOUDINARY_API_KEY: z.string().min(1, 'Cloudinary API key'),
  CLOUDINARY_API_SECRET: z.string().min(1, 'Cloudinary API secret'),

  STRIPE_SECRET_KEY: z.string().startsWith('sk_', 'Stripe secret key starts with sk_'),
  STRIPE_WEBHOOK_SECRET: z.string().optional().default(''),

  DATA_GOV_IN_API_KEY: z.string().optional().default(''),
  MANDI_STATE: z.string().default('Uttar Pradesh'),
  MANDI_DISTRICTS: z.string().default('Gautam Buddh Nagar,Ghaziabad,Bulandshahar,Meerut,Hapur'),

  ADMIN_PHONES: z.string().default(''),
});

const testDefaults = {
  MONGODB_URI: 'mongodb://set-by-tests',
  REDIS_URL: 'redis://mock',
  JWT_SECRET: 'test-secret-test-secret',
  OTP_PROVIDER: 'console',
  CLOUDINARY_CLOUD_NAME: 'test',
  CLOUDINARY_API_KEY: 'test',
  CLOUDINARY_API_SECRET: 'test',
  STRIPE_SECRET_KEY: 'sk_test_dummy',
};

const parsed = schema.safeParse(isTest ? { ...testDefaults, ...process.env } : process.env);

if (!parsed.success) {
  console.error('\n  Missing or invalid settings in server/.env:\n');
  parsed.error.issues.forEach((i) => console.error(`   - ${i.path.join('.')}: ${i.message}`));
  console.error('\n  Copy server/.env.example to server/.env and fill in your keys (see README).\n');
  process.exit(1);
}

const env = parsed.data;

if (env.OTP_PROVIDER === 'verifynow' && (!env.MC_CUSTOMER_ID || (!env.MC_AUTH_TOKEN && !env.MC_PASSWORD))) {
  console.error('\n  OTP_PROVIDER=verifynow needs MC_CUSTOMER_ID and either MC_AUTH_TOKEN or MC_PASSWORD in server/.env\n');
  process.exit(1);
}
if (env.OTP_PROVIDER === 'console' && env.NODE_ENV === 'production') {
  console.error('\n  OTP_PROVIDER=console is for local development only. Use verifynow in production.\n');
  process.exit(1);
}

env.adminPhones = env.ADMIN_PHONES.split(',').map((s) => s.trim()).filter(Boolean);
env.mandiDistricts = env.MANDI_DISTRICTS.split(',').map((s) => s.trim()).filter(Boolean);
env.isTest = isTest;
env.isProd = env.NODE_ENV === 'production';

module.exports = env;
