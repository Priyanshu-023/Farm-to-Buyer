const http = require('http');
const { Server } = require('socket.io');
const cron = require('node-cron');
const env = require('./config/env');
const { connectDB, mongoose } = require('./config/db');
const { getRedis } = require('./config/redis');
const app = require('./app');
const { setIo } = require('./services/notifier');
const { verifyToken } = require('./middleware/auth');
const { syncMandiPrices } = require('./services/mandi');
const { MandiPrice } = require('./models');

async function main() {
  await connectDB();
  await getRedis().ping();

  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: env.CLIENT_URL.split(',').map((s) => s.trim()) } });
  io.use((socket, next) => {
    try {
      socket.userId = verifyToken(socket.handshake.auth?.token).sub;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });
  io.on('connection', (socket) => socket.join(`user:${socket.userId}`));
  setIo(io);

  server.listen(env.PORT, () => {
    console.log(`\n  Farm-to-Buyer API on http://localhost:${env.PORT}  (OTP via ${env.OTP_PROVIDER})\n`);
  });

  // Mandi prices: sync at start-up if today's data is missing, then every day at 19:30 IST.
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  if (env.DATA_GOV_IN_API_KEY && !(await MandiPrice.exists({ date: { $gte: new Date(today.getTime() - 86400000) } }))) {
    syncMandiPrices().catch((e) => console.error('[mandi] sync failed:', e.message));
  }
  cron.schedule('30 19 * * *', () => syncMandiPrices().catch((e) => console.error('[mandi] sync failed:', e.message)), { timezone: 'Asia/Kolkata' });

  const shutdown = async () => {
    server.close();
    await mongoose.disconnect();
    getRedis().disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((e) => {
  console.error('\n  Could not start the server:', e.message, '\n');
  process.exit(1);
});
