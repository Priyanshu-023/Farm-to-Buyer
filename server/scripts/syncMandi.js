// npm run sync:mandi -> pull today's Agmarknet prices from data.gov.in into MongoDB.
const { connectDB, mongoose } = require('../src/config/db');
const { syncMandiPrices } = require('../src/services/mandi');
const { getRedis } = require('../src/config/redis');

connectDB()
  .then(() => syncMandiPrices())
  .catch((e) => { console.error(e.message); process.exitCode = 1; })
  .finally(async () => { await mongoose.disconnect(); getRedis().disconnect(); });
